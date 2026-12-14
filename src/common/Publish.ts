// The publish journey: a flow is a Draft, and may also have a Test version and a Live version.
// Pure functions over FlowState, no React and no store, so check, publish as test version, publish as live version and
// go back can later be offered to the backend or to an agent as they are.
// Spec: docs/specs/publish-journey.md.
import { t } from 'i18next';
import type { Assets, SampleContact } from '../api/types';
import { newSim, reachable, stepSim, translatables, waitMinutes, type Sim } from './FlowEngine';
import { clone, type Flow, type FlowNode } from './FlowModel';
import { buildCatalogue, noSamples, referencesInNode, resolveReference } from './SavedInfo';
import { DEFS, isRouter, OPERATORS, type Rule } from './StepRegistry';

/* ---------------- data model ---------------- */
/** The steps, paths, keywords and translations of one flow: the editor's working model, saved as Glific flow JSON. */
export type FlowDefinition = Flow;
export type Level = 'must_fix' | 'worth_a_look';

export interface Finding {
  /** Stable name of the check, e.g. 'saved_info_missing'. */
  code: string;
  level: Level;
  /** One finding may cover several steps (a grouped row). Empty when it is about the flow itself, such as a keyword. */
  stepIds: string[];
  /** What is wrong. */
  title: string;
  /** What the recipient would experience. */
  why: string;
  /** "Worth a look" only: the user chose "ignore this". It comes back if the step changes. */
  ignored?: boolean;
  /** Identifies this finding across re-checks: the code plus what it is about. */
  key: string;
  /** One line per step, shown when the row is expanded. */
  lines?: { stepId: string; text: string }[];
  /** Where the row leads when the finding is not about a step. */
  target?: 'settings';
}
export interface FlowSettings { onOtherKeyword: 'switch' | 'ignore'; runInBackground: boolean }
/** A numbered, frozen copy of the flow. The number is given when a draft is published as a test version, or straight to live. */
export interface Version {
  number: number;
  definition: FlowDefinition;
  createdBy: string;
  /** When it was published (as a test version, if it was one). */
  createdAt: string;
  madeLiveAt: string | null;
  liveUntil: string | null;
  note: string;
  wasTestVersion: boolean;
}
export interface FlowState {
  name: string;
  keywords: string[];
  channel: 'whatsapp' | 'web';
  /** The working copy. `baseVersion` is the numbered version it was last published as or opened from. */
  draft: { definition: FlowDefinition; savedAt: string; changesSinceBase: number; baseVersion: number | null };
  /** At most one. */
  testVersion: Version | null;
  liveVersion: Version | null;
  /** Every numbered version, newest first. */
  versions: Version[];
  testLinkEnabled: boolean;
  testKeyword: string | null;
  /** Asked once, at the first live publish. */
  settings: FlowSettings | null;
  /** Mock: people in the live flow now. */
  activeContacts: number;
}

export const keywordsOf = (flow: Pick<Flow, 'keywords'>) => flow.keywords.split(',').map((k) => k.trim()).filter(Boolean);

/* ---------------- proposals ---------------- */
/** The flow without the AI changes that are still waiting for Apply or Discard. Checks and versions use this: a proposal changes nothing until it is accepted. */
export function settled(flow: Flow): Flow {
  if (!flow.nodes.some((n) => n.ai)) return flow;
  const f = clone(flow);
  const added = new Set(f.nodes.filter((n) => n.ai?.kind === 'added').map((n) => n.id));
  f.nodes = f.nodes.filter((n) => !added.has(n.id));
  for (const n of f.nodes) {
    if (n.ai?.kind === 'changed' && n.ai.prev) Object.assign(n, n.ai.prev);
    delete n.ai;
    for (const e of n.exits) if (e.to && added.has(e.to)) e.to = null;
  }
  if (f.startId && added.has(f.startId)) f.startId = f.nodes[0]?.id ?? null;
  return f;
}
export const proposalCount = (flow: Flow) => flow.nodes.filter((n) => n.ai).length;

/* ---------------- checks ---------------- */
export type CheckEnv = {
  assets: Assets;
  /** Keywords that already start another live flow. */
  otherKeywords: { keyword: string; flow: string }[];
  /** A step being filled in for the first time: it produces no findings until its editor closes. */
  newStepId?: string | null;
  /** How many times the same steps may repeat for one contact. */
  repeatLimit?: number;
};

/** Must fix first; within a level, problems that stop delivery come before problems with content. */
const ORDER = ['template_rejected', 'outside_24h_no_template', 'form_not_published', 'target_deleted', 'sheet_no_access', 'keyword_clash', 'saved_info_missing', 'required_field_empty',
  'template_pending', 'template_category_changed', 'reply_no_exit', 'loop_limit', 'saved_info_may_be_empty', 'translation_missing', 'step_not_connected', 'reply_words_narrow'];
const LEVEL: Record<Level, number> = { must_fix: 0, worth_a_look: 1 };

const clip = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** How a step is named in a finding: its kind and, when it has one, the start of its text. */
export function stepLabel(n: Pick<FlowNode, 'type' | 'config'>): string {
  const text = String(n.config.text || n.config.resultName || n.config.template || '').replace(/\s+/g, ' ').trim();
  return text ? `${DEFS[n.type].title} “${clip(text)}”` : DEFS[n.type].title;
}

export function checkFlow(source: Flow, env: CheckEnv): Finding[] {
  const flow = settled(source);
  const { assets } = env;
  const out: Finding[] = [];
  const nodes = flow.nodes.filter((n) => n.id !== env.newStepId);
  const byKey = new Map<string, Finding>();
  /** Add a finding, or add a step to the one already there for the same thing. */
  const add = (f: Omit<Finding, 'stepIds'> & { stepId?: string; line?: string }) => {
    const { stepId, line, ...rest } = f;
    let hit = byKey.get(f.key);
    if (!hit) { hit = { ...rest, stepIds: [], lines: [] }; byKey.set(f.key, hit); out.push(hit); }
    if (stepId && !hit.stepIds.includes(stepId)) hit.stepIds.push(stepId);
    if (stepId && line) hit.lines!.push({ stepId, text: line });
  };

  for (const n of nodes) {
    const d = DEFS[n.type];
    const c = n.config;
    const name = stepLabel(n);

    // required_field_empty
    const missing = d.check?.(c) || [];
    if (missing.length) add({ code: 'required_field_empty', level: 'must_fix', key: `required_field_empty:${n.id}`, stepId: n.id, line: missing.join(' '), title: t('{{step}} is missing something', { step: name }), why: t('The flow would stop at this step, or send something unfinished.') });

    // saved info: missing blocks, possibly empty is worth a look
    const refs = referencesInNode(n);
    if (refs.length) {
      const catalogue = buildCatalogue(flow, assets, noSamples(), n.id);
      for (const ref of refs) {
        const r = resolveReference(ref, catalogue);
        const source = ref.path.startsWith('contact.') ? t('the contact profile') : t('this flow');
        if (r.status === 'broken') add({ code: 'saved_info_missing', level: 'must_fix', key: `saved_info_missing:${ref.path}`, stepId: n.id, line: name, title: t('{{label}} was deleted from {{source}}', { label: r.label, source }), why: t('People would see the raw code in the message instead of their own details.') });
        else if (r.status !== 'ok' && !ref.fallback) add({ code: 'saved_info_may_be_empty', level: 'worth_a_look', key: `saved_info_may_be_empty:${ref.path}:${n.id}`, stepId: n.id, line: name, title: t('{{label}} can be empty here', { label: r.label }), why: t('People would see a blank in the message.') });
      }
    }

    // templates
    const tplName = c.useTemplate || n.type === 'send_broadcast' ? c.template : '';
    if (tplName) {
      const tpl = assets.templates.find((x) => x.name === tplName);
      if (!tpl || tpl.status === 'Deleted') add({ code: 'target_deleted', level: 'must_fix', key: `target_deleted:template:${tplName}`, stepId: n.id, line: name, title: t('{{name}} no longer exists', { name: t('Template {{name}}', { name: tplName }) }), why: t('The message would not be sent.') });
      else if (tpl.status === 'Rejected' || tpl.status === 'Failed') add({ code: 'template_rejected', level: 'must_fix', key: `template_rejected:${tplName}`, stepId: n.id, line: name, title: t('Template {{name}} was rejected by WhatsApp', { name: tplName }), why: t('WhatsApp would refuse the message, so people would hear nothing.') });
      else if (tpl.status === 'Pending') add({ code: 'template_pending', level: 'worth_a_look', key: `template_pending:${tplName}`, stepId: n.id, line: name, title: t('Template {{name}} is waiting for WhatsApp', { name: tplName }), why: t('Until WhatsApp approves it, this message is not delivered.') });
      else if (tpl.categoryChange && !tpl.categoryChange.accepted) add({ code: 'template_category_changed', level: 'worth_a_look', key: `template_category_changed:${tplName}`, stepId: n.id, line: name, title: t('WhatsApp moved template {{name}} to {{category}}', { name: tplName, category: tpl.category }), why: t('The message is still delivered, but each one is charged at the {{category}} price instead of {{from}}.', { category: tpl.category, from: tpl.categoryChange.from }) });
    }

    // a template button that opens a WhatsApp form which is still a draft
    if (tplName) for (const b of assets.templates.find((x) => x.name === tplName)?.buttons || []) {
      if (b.kind === 'form' && b.value && assets.forms.find((f) => f.name === b.value)?.status === 'Draft') add({ code: 'form_not_published', level: 'must_fix', key: `form_not_published:${b.value}`, stepId: n.id, line: name, title: t('The WhatsApp form {{name}} is not published', { name: b.value }), why: t('The button that opens the form would do nothing.') });
    }

    // sheets, collections, staff and sub-flows that are gone
    const gone = (kind: string, value: string) => add({ code: 'target_deleted', level: 'must_fix', key: `target_deleted:${kind}:${value}`, stepId: n.id, line: name, title: t('{{name}} no longer exists', { name: value }), why: t('This step would fail for everyone who reaches it.') });
    if (n.type === 'link_google_sheet' && c.sheet) {
      const sheet = assets.sheets.find((s) => s.name === c.sheet);
      if (!sheet) gone('sheet', c.sheet);
      else if (sheet.noAccess) add({ code: 'sheet_no_access', level: 'must_fix', key: `sheet_no_access:${c.sheet}`, stepId: n.id, line: name, title: t("Glific can't open the sheet {{name}}", { name: c.sheet }), why: t('Nothing would be read from or written to the sheet.') });
    }
    if (['add_contact_groups', 'remove_contact_groups', 'split_by_groups'].includes(n.type)) for (const g of (c.collections || []) as string[]) if (!assets.collections.includes(g)) gone('collection', g);
    if (n.type === 'send_broadcast') for (const s of (c.contacts || []) as string[]) if (!assets.staff.includes(s)) gone('staff', s);
    if ((n.type === 'enter_flow' || n.type === 'start_session') && c.flow && !assets.flows.includes(c.flow)) gone('flow', c.flow);

    // replies that lead nowhere
    if (isRouter(n.type)) {
      const dead = n.exits.filter((e) => !e.to).map((e) => e.name);
      if (dead.length) add({ code: 'reply_no_exit', level: 'worth_a_look', key: 'reply_no_exit', stepId: n.id, line: t('{{step}}: {{names}}', { step: name, names: dead.map((x) => `“${x}”`).join(', ') }), title: '', why: t('People who reply this way would hear nothing more.') });
      for (const r of (c.rules || []) as Rule[]) {
        const v = (r.value || '').trim().toLowerCase();
        if (r.op === 'has_any_word' && ['yes', 'no'].includes(v)) add({ code: 'reply_words_narrow', level: 'worth_a_look', key: `reply_words_narrow:${n.id}`, stepId: n.id, line: name, title: t('{{step}} only accepts “{{v}}”', { step: name, v }), why: t('Replies such as “{{short}}” or “{{alt}}” would be treated as not understood.', { short: v[0], alt: v === 'yes' ? 'haan' : 'nahi' }) });
      }
    }
  }

  // reply_no_exit is one row however many steps it covers; its title counts replies, not steps
  const noExit = byKey.get('reply_no_exit');
  if (noExit) {
    const count = flow.nodes.filter((n) => noExit.stepIds.includes(n.id)).reduce((sum, n) => sum + n.exits.filter((e) => !e.to).length, 0);
    noExit.title = count === 1 ? t('1 reply has nowhere to go') : t('{{n}} replies have nowhere to go', { n: count });
  }

  // a plain message after a wait longer than 24 hours
  for (const w of nodes.filter((n) => n.type === 'wait_for_time' && waitMinutes(n.config) > 1440)) {
    const seen = new Set<string>();
    const stack = w.exits.map((e) => e.to);
    while (stack.length) {
      const next = stack.pop();
      const n = flow.nodes.find((x) => x.id === next);
      if (!n || seen.has(n.id)) continue;
      seen.add(n.id);
      if (n.type === 'wait_for_response') continue; // a reply opens the 24-hour window again
      if (n.type === 'send_msg' || n.type === 'send_interactive_msg') {
        if (!n.config.useTemplate) add({ code: 'outside_24h_no_template', level: 'must_fix', key: `outside_24h_no_template:${n.id}`, stepId: n.id, title: t('{{step}} would be refused by WhatsApp', { step: stepLabel(n) }), why: t('It comes more than 24 hours after the person last wrote, and only an approved template can be sent then.') });
        continue;
      }
      stack.push(...n.exits.map((e) => e.to));
    }
  }

  // keywords that already start another live flow
  for (const kw of keywordsOf(flow)) {
    const clash = env.otherKeywords.find((o) => o.keyword.toLowerCase() === kw.toLowerCase());
    if (clash) add({ code: 'keyword_clash', level: 'must_fix', key: `keyword_clash:${kw.toLowerCase()}`, target: 'settings', title: t("The word '{{kw}}' already starts {{flow}}", { kw, flow: clash.flow }), why: t('People who send this word would get the other flow, not this one.') });
  }

  // translations
  for (const lang of Object.keys(flow.i18n).filter((l) => Object.keys(flow.i18n[l] || {}).length)) {
    // Buttons, headers and list rows of an interactive message are translated with the interactive message in Glific, not in the flow file, so they are not counted here.
    const inFlow = (key: string) => !/\.(btn|header|footer|listTitle|sec|row|rowd)(\.|$)/.test(key);
    const lacking = nodes.filter((n) => translatables(n).some((x) => inFlow(x.key) && !flow.i18n[lang][x.key]));
    for (const n of lacking) add({ code: 'translation_missing', level: 'worth_a_look', key: `translation_missing:${lang}`, stepId: n.id, line: stepLabel(n), title: '', why: t('People who chose {{language}} would get this part in the default language.', { language: lang }) });
    const f = byKey.get(`translation_missing:${lang}`);
    if (f) f.title = f.stepIds.length === 1 ? t('{{language}} is missing for 1 message', { language: lang }) : t('{{language}} is missing for {{n}} messages', { language: lang, n: f.stepIds.length });
  }

  // steps that can repeat without ever waiting for the person
  const limit = env.repeatLimit ?? 5;
  const pauses = (n: FlowNode) => n.type.startsWith('wait_for');
  const looped = new Set<string>();
  for (const start of nodes.filter((n) => !pauses(n))) {
    if (looped.has(start.id)) continue;
    const seen = new Set<string>();
    const stack = start.exits.map((e) => e.to);
    while (stack.length) {
      const next = stack.pop();
      const n = flow.nodes.find((x) => x.id === next);
      if (!n || pauses(n) || seen.has(n.id)) continue;
      if (n.id === start.id) { [...seen, start.id].forEach((id) => looped.add(id)); add({ code: 'loop_limit', level: 'worth_a_look', key: `loop_limit:${start.id}`, stepId: start.id, title: t('{{step}} could repeat more than {{limit}} times', { step: stepLabel(start), limit }), why: t('The same messages could be sent again and again without the person doing anything.') }); break; }
      seen.add(n.id);
      stack.push(...n.exits.map((e) => e.to));
    }
  }

  // steps nobody can reach
  const seen = reachable(flow);
  const loose = nodes.filter((n) => !seen.has(n.id));
  for (const n of loose) add({ code: 'step_not_connected', level: 'worth_a_look', key: 'step_not_connected', stepId: n.id, line: stepLabel(n), title: loose.length === 1 ? t('1 step is not connected to the flow') : t('{{n}} steps are not connected to the flow', { n: loose.length }), why: t('Nobody will reach it.') });

  return out.sort((a, b) => LEVEL[a.level] - LEVEL[b.level] || ORDER.indexOf(a.code) - ORDER.indexOf(b.code));
}

/** What a finding is about, as it stands now. "ignore this" is remembered against this, and forgotten once a step changes. */
export const findingSig = (flow: Flow, f: Pick<Finding, 'stepIds'>) => JSON.stringify(f.stepIds.map((id) => { const n = flow.nodes.find((x) => x.id === id); return n ? [n.type, n.config, n.exits.map((e) => e.to)] : null; }));

/* ---------------- paths ---------------- */
/** Every way the conversation can end: a path out of a reachable step that leads to no further step. */
export function endings(source: Flow): string[] {
  const flow = settled(source);
  const seen = reachable(flow);
  return flow.nodes.filter((n) => seen.has(n.id)).flatMap((n) => n.exits.filter((e) => !e.to).map((e) => `${n.id}:${e.name}`));
}

/* ---------------- checks, as Review shows them ---------------- */
/** Run every check on the draft. `ignored` holds the "Worth a look" findings the user chose to ignore, with what each was about at the time. */
export function check(fs: FlowState, env: CheckEnv, ignored: Record<string, string> = {}): Finding[] {
  const flow = settled(fs.draft.definition);
  return checkFlow(flow, env).map((f) => (f.level === 'worth_a_look' && ignored[f.key] === findingSig(flow, f) ? { ...f, ignored: true } : f));
}
export const mustFixOf = (findings: Finding[]) => findings.filter((f) => f.level === 'must_fix');
export const worthALookOf = (findings: Finding[]) => findings.filter((f) => f.level === 'worth_a_look' && !f.ignored);
export const ignoredOf = (findings: Finding[]) => findings.filter((f) => f.ignored);

export type FindingRow = { code: string; level: Level; findings: Finding[]; stepIds: string[] };
/** Findings with the same code show as one row. */
export function groupFindings(findings: Finding[]): FindingRow[] {
  const rows: FindingRow[] = [];
  for (const f of findings) {
    const row = rows.find((r) => r.code === f.code);
    if (row) { row.findings.push(f); for (const id of f.stepIds) if (!row.stepIds.includes(id)) row.stepIds.push(id); }
    else rows.push({ code: f.code, level: f.level, findings: [f], stepIds: [...f.stepIds] });
  }
  return rows;
}

/* ---------------- the one-line summary ---------------- */
/** "Live v3 · Test v4 · Draft has 2 changes". Parts that do not exist are left out; a new flow reads "Draft · not live yet". */
export function summaryOf(s: { live: number | null; test: number | null; changes: number; numbered: boolean }): string {
  const parts: string[] = [];
  if (s.live != null) parts.push(t('Live v{{n}}', { n: s.live }));
  if (s.test != null) parts.push(t('Test v{{n}}', { n: s.test }));
  if (!s.numbered) parts.push(t('Draft'));
  else if (s.changes) parts.push(s.changes === 1 ? t('Draft has 1 change') : t('Draft has {{n}} changes', { n: s.changes }));
  if (s.live == null) parts.push(t('not live yet'));
  return parts.join(' · ');
}
export const summaryLine = (fs: FlowState) => summaryOf({ live: fs.liveVersion?.number ?? null, test: fs.testVersion?.number ?? null, changes: fs.draft.changesSinceBase, numbered: fs.draft.baseVersion != null });

/* ---------------- test keyword ---------------- */
/** "test_" + the flow's first keyword; a flow with no keyword uses its name in lower case with spaces as underscores. One per flow. */
export function testKeywordOf(flow: Pick<Flow, 'name' | 'keywords'>): string {
  return `test_${(keywordsOf(flow)[0] || flow.name.trim().replace(/\s+/g, '_')).toLowerCase()}`;
}

/* ---------------- publish as test version, publish as live version, go back ---------------- */
export type By = { by: string; at: string; note?: string };
/** Publishing was refused because "Must fix" items are open. Nothing else ever refuses it. */
export class MustFixOpen extends Error {
  count: number;
  constructor(count: number) { super(`${count} must-fix item${count === 1 ? '' : 's'} open`); this.count = count; }
}
export const nextNumber = (fs: FlowState) => Math.max(0, ...fs.versions.map((v) => v.number)) + 1;
const refuseIfMustFix = (def: Flow, env: CheckEnv) => { const n = mustFixOf(checkFlow(def, env)).length; if (n) throw new MustFixOpen(n); };

/** The draft is exactly this numbered version: nothing was edited since. */
const draftIs = (fs: FlowState, v: Version | null) => !!v && fs.draft.baseVersion === v.number && fs.draft.changesSinceBase === 0;

/** Freeze the draft as the flow's test version. It replaces the one there is, which stays in the history. */
export function publishAsTest(fs: FlowState, env: CheckEnv, by: By): FlowState {
  const definition = clone(settled(fs.draft.definition));
  refuseIfMustFix(definition, env);
  const v: Version = { number: nextNumber(fs), definition, createdBy: by.by, createdAt: by.at, madeLiveAt: null, liveUntil: null, note: by.note || '', wasTestVersion: true };
  return { ...fs, testVersion: v, versions: [v, ...fs.versions], testLinkEnabled: true, testKeyword: testKeywordOf(definition), draft: { ...fs.draft, changesSinceBase: 0, baseVersion: v.number } };
}
/** Nothing has changed since the test version, so publishing another would only repeat it. */
export const sameAsTest = (fs: FlowState) => draftIs(fs, fs.testVersion);

export type LivePlan = {
  /** test: the test version is promoted as it is. draft: the checked draft gets the next number. none: the draft is already what is live. */
  from: 'test' | 'draft' | 'none';
  number: number;
  /** A test version that stops being one because a newer draft goes live over it. */
  replacesTest: number | null;
};
/** What "Publish as live version" would publish. `source: 'test'` asks for the test version whatever the draft holds (the Version history row). */
export function livePlan(fs: FlowState, source?: 'test'): LivePlan {
  const tv = fs.testVersion;
  if (tv && (source === 'test' || draftIs(fs, tv))) return { from: 'test', number: tv.number, replacesTest: null };
  if (draftIs(fs, fs.liveVersion)) return { from: 'none', number: fs.liveVersion!.number, replacesTest: null };
  return { from: 'draft', number: nextNumber(fs), replacesTest: tv?.number ?? null };
}

/** Make a version the one end users are on: the test version if the draft has not moved on from it, otherwise the checked draft. A person calls this; nothing promotes by itself. */
export function publishAsLive(fs: FlowState, env: CheckEnv, by: By, opts: { settings?: FlowSettings; source?: 'test' } = {}): FlowState {
  const plan = livePlan(fs, opts.source);
  if (plan.from === 'none') throw new Error('The draft is the same as the live version.');
  const definition = plan.from === 'test' ? fs.testVersion!.definition : clone(settled(fs.draft.definition));
  refuseIfMustFix(definition, env);
  const retire = (v: Version): Version => (v.number === fs.liveVersion?.number ? { ...v, liveUntil: by.at } : v);
  const live: Version = plan.from === 'test'
    ? { ...fs.testVersion!, madeLiveAt: by.at, liveUntil: null, note: by.note || fs.testVersion!.note }
    : { number: plan.number, definition, createdBy: by.by, createdAt: by.at, madeLiveAt: by.at, liveUntil: null, note: by.note || '', wasTestVersion: false };
  const versions = plan.from === 'test' ? fs.versions.map((v) => (v.number === live.number ? live : retire(v))) : [live, ...fs.versions.map(retire)];
  // TODO(engineering): moving people mid-flow to the new version, and stopping the flow for those on a removed step.
  return {
    ...fs, liveVersion: live, versions, testVersion: null, testLinkEnabled: false, testKeyword: null, settings: opts.settings ?? fs.settings,
    draft: plan.from === 'draft' ? { ...fs.draft, changesSinceBase: 0, baseVersion: live.number } : fs.draft,
  };
}

/** Make an earlier version the live one again. The version it replaces stays in the history, so this can itself be undone. The draft is left alone. */
export function goBack(fs: FlowState, number: number, by: By): FlowState {
  const old = fs.versions.find((v) => v.number === number);
  if (!old) throw new Error(`There is no version ${number}.`);
  if (old.number === fs.liveVersion?.number) return fs;
  // TODO(engineering): confirm that an older version can be made live again under its own number in the current revision model.
  const live: Version = { ...old, madeLiveAt: by.at, liveUntil: null };
  const wasTest = fs.testVersion?.number === number;
  return {
    ...fs, liveVersion: live, versions: fs.versions.map((v) => (v.number === number ? live : v.number === fs.liveVersion?.number ? { ...v, liveUntil: by.at } : v)),
    ...(wasTest ? { testVersion: null, testLinkEnabled: false, testKeyword: null } : {}),
  };
}

/** Start the draft again from a numbered version. Nothing that is live or in testing changes. */
export function openAsDraft(fs: FlowState, number: number, at: string): FlowState {
  const old = fs.versions.find((v) => v.number === number);
  if (!old) throw new Error(`There is no version ${number}.`);
  return { ...fs, draft: { definition: clone(old.definition), savedAt: at, changesSinceBase: 0, baseVersion: number } };
}

/** Of the people in the flow now, how many are at a step the new version no longer has. The flow stops for them. */
export function strandedBy(next: Flow, peopleAt: Record<string, number>): number {
  const ids = new Set(next.nodes.map((n) => n.id));
  return Object.entries(peopleAt).reduce((sum, [stepId, n]) => (ids.has(stepId) ? sum : sum + n), 0);
}

/* ---------------- what changed ---------------- */
export type Change = { kind: 'added' | 'removed' | 'reworded' | 'changed' | 'rerouted' | 'keywords' | 'translations' | 'name'; stepId?: string; text: string; before: string; after: string };

const WORDING = ['text', 'header', 'footer', 'buttons', 'listTitle', 'sections', 'locLabel'];
const without = (c: Record<string, any>, keys: string[]) => Object.fromEntries(Object.entries(c).filter(([k]) => !keys.includes(k)));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The differences between a numbered version and the draft. Only counted ("Draft has 2 changes") and marked on the canvas; never listed. Moving a step on the canvas is not a change. */
export function diffFlows(liveDef: Flow, draftDef: Flow): Change[] {
  const live = settled(liveDef);
  const draft = settled(draftDef);
  const out: Change[] = [];
  const title = (f: Flow, id: string | null) => { const n = f.nodes.find((x) => x.id === id); return n ? stepLabel(n) : t('the end'); };
  const summary = (n: FlowNode) => DEFS[n.type].summary(n.config);
  for (const n of draft.nodes) {
    const was = live.nodes.find((x) => x.id === n.id);
    if (!was) { out.push({ kind: 'added', stepId: n.id, text: t('Added {{step}}', { step: stepLabel(n) }), before: t('(not there)'), after: summary(n) }); continue; }
    if (was.type !== n.type || !same(without(was.config, WORDING), without(n.config, WORDING))) out.push({ kind: 'changed', stepId: n.id, text: t('Changed how {{step}} is set up', { step: stepLabel(n) }), before: summary(was), after: summary(n) });
    else if (!same(was.config, n.config)) out.push({ kind: 'reworded', stepId: n.id, text: t('Reworded {{step}}', { step: stepLabel(was) }), before: summary(was), after: summary(n) });
    const routes = (f: Flow, x: FlowNode) => x.exits.map((e) => `${x.exits.length > 1 ? `${e.name}: ` : ''}${title(f, e.to)}`).join('\n');
    if (!same(was.exits.map((e) => [e.name, e.to]), n.exits.map((e) => [e.name, e.to]))) out.push({ kind: 'rerouted', stepId: n.id, text: t('Changed where {{step}} leads', { step: stepLabel(n) }), before: routes(live, was), after: routes(draft, n) });
  }
  for (const n of live.nodes) if (!draft.nodes.some((x) => x.id === n.id)) out.push({ kind: 'removed', stepId: n.id, text: t('Removed {{step}}', { step: stepLabel(n) }), before: summary(n), after: t('(removed)') });
  if (live.keywords !== draft.keywords) out.push({ kind: 'keywords', text: t('Changed the keywords'), before: live.keywords || t('none'), after: draft.keywords || t('none') });
  if (live.name !== draft.name) out.push({ kind: 'name', text: t('Renamed the flow'), before: live.name, after: draft.name });
  if (!same(live.i18n, draft.i18n)) {
    const count = (f: Flow) => Object.entries(f.i18n).map(([l, m]) => `${l}: ${Object.keys(m).length}`).join(', ') || t('none');
    out.push({ kind: 'translations', text: t('Changed translations'), before: count(live), after: count(draft) });
  }
  return out;
}
export const changedStepIds = (changes: Change[]) => new Set(changes.filter((c) => c.stepId && c.kind !== 'removed').map((c) => c.stepId!));

/* ---------------- scenarios (used by the AI test) ---------------- */
export interface Scenario { id: string; name: string; result: 'pass' | 'fail' | 'not_run'; failedStepId?: string; reason?: string; /** The reply path taken at each question, in order. */ replies: string[] }
/** Something a person could send to take this path out of a step. */
export function replyFor(n: FlowNode, path: string): string {
  const r = ((n.config.rules || []) as Rule[]).find((x) => x.category === path);
  if (!r) return t('something else');
  const first = (r.value || '').split(/[\s,]+/)[0] || '';
  switch (r.op) {
    case 'has_any_word': case 'has_multiple': return first;
    case 'has_number': return '5';
    case 'has_phone': return '+91 98765 43210';
    case 'has_email': return 'asha@example.org';
    case 'has_media': case 'has_image': return '[image]';
    case 'has_audio': return '[audio]';
    case 'has_video': return '[video]';
    case 'has_file': return '[file]';
    case 'has_location': return '[location]';
    default: return OPERATORS.find((o) => o.id === r.op)?.args ? r.value : first;
  }
}

export type ScenarioRun = { result: 'pass' | 'fail'; failedStepId?: string; reason?: string; sim: Sim; /** What was sent at each question, so the run can be replayed in the preview. */ sent: { text: string; timeout: boolean }[] };

/** Play one scenario through the draft. It fails where a reply no longer exists, leads nowhere, or a step cannot do its job. */
export function runScenario(source: Flow, assets: Assets, scenario: Pick<Scenario, 'replies'>, as?: SampleContact): ScenarioRun {
  const flow = settled(source);
  let sim = stepSim(flow, { ...newSim(as), skipWaits: true }, assets);
  const sent: ScenarioRun['sent'] = [];
  const fail = (failedStepId: string | undefined, reason: string): ScenarioRun => ({ result: 'fail', failedStepId, reason, sim, sent });
  for (let i = 0; sim.at && i < 60; i++) {
    const n = flow.nodes.find((x) => x.id === sim.at)!;
    const path = scenario.replies[i] ?? n.exits.find((e) => e.to)?.name ?? n.exits[0]?.name;
    if (!n.exits.some((e) => e.name === path)) return fail(n.id, t('“{{path}}” is no longer a reply here.', { path }));
    const timeout = path === 'No Response';
    const text = timeout ? '' : replyFor(n, path);
    sent.push({ text, timeout });
    sim = stepSim(flow, sim, assets, text, timeout);
  }
  const bad = sim.bubbles.find((b) => b.warn && !b.soft); // an empty value depends on who the contact is, not on the flow
  return bad ? fail(bad.nodeId, bad.text) : { result: 'pass', sim, sent };
}

/** Reply paths through the flow, one per way a conversation can go, found by playing them. `said` is each reply in plain words. */
export function replyPaths(source: Flow, assets: Assets, max = 24): { replies: string[]; said: string[] }[] {
  const flow = settled(source);
  const out: { replies: string[]; said: string[] }[] = [];
  const walk = (replies: string[], said: string[]) => {
    if (out.length >= max) return;
    let sim = stepSim(flow, { ...newSim(), skipWaits: true }, assets);
    for (const path of replies) { if (!sim.at) break; const n = flow.nodes.find((x) => x.id === sim.at)!; sim = stepSim(flow, sim, assets, path === 'No Response' ? '' : replyFor(n, path), path === 'No Response'); }
    const n = flow.nodes.find((x) => x.id === sim.at);
    if (!n || replies.length >= 8 || sim.visited.filter((id) => id === n.id).length > 1) { out.push({ replies, said }); return; }
    const open = !((n.config.rules || []) as Rule[]).length;
    for (const e of n.exits) walk([...replies, e.name], [...said, e.name === 'No Response' ? t('nothing') : e.name === 'Other' ? (open ? t('anything') : t('something unexpected')) : `“${e.name}”`]);
  };
  walk([], []);
  return out;
}

/** A scenario's name in plain words, from the replies it gives. */
export const scenarioName = (said: string[]): string => (said.length ? t('Someone who answers {{list}}', { list: said.join(t(', then ')) }) : t('Someone who starts the flow'));
