// The journey from "finished building" to "live", and back again. Pure functions over FlowState, no React and no store,
// so the same checks and stage actions can later be offered to the backend or to an agent.
// Spec: docs/specs/publish-journey.md.
import { t } from 'i18next';
import type { Assets, SampleContact } from '../api/types';
import { newSim, reachable, stepSim, translatables, waitMinutes, type Sim } from './FlowEngine';
import { clone, type Flow, type FlowNode } from './FlowModel';
import { buildCatalogue, noSamples, referencesInNode, resolveReference } from './SavedInfo';
import { DEFS, isRouter, OPERATORS, type Rule } from './StepRegistry';

/* ---------------- data model ---------------- */
export type FlowStatus = 'not_live' | 'waiting' | 'live' | 'off';
/** The steps, paths, keywords and translations of one flow: the editor's working model, saved as Glific flow JSON. */
export type FlowDefinition = Flow;

export interface Finding {
  /** Stable name of the check, e.g. 'saved_info_missing'. */
  code: string;
  level: 'blocker' | 'advisory' | 'suggestion';
  /** One finding may cover many steps (a grouped row). Empty when it is about the flow itself, such as a keyword. */
  stepIds: string[];
  title: string;
  /** What the recipient would experience. */
  why: string;
  fixLabel: string;
  setAside?: { note: string };
  /** Suggestions only: which AI pass made it. */
  pass?: string;
  /** Identifies this finding across re-checks: the code plus what it is about. */
  key: string;
  /** One line per step, shown when the row is expanded. */
  lines?: { stepId: string; text: string }[];
  /** Where "Show me" goes when the finding is not about a step. */
  target?: 'settings';
  /** Suggestions only: the change the AI proposes for the step. */
  patch?: Record<string, any>;
}
export interface TryRecord {
  id: string;
  kind: 'editor' | 'whatsapp' | 'invite' | 'scenarios';
  who: string;
  at: string;
  language?: string;
  paths: number;
  notes?: { stepId: string; text: string; resolved?: boolean }[];
  /** The edit count of the draft this record was made on. A record made on an earlier edit is stale. */
  rev: number;
  /** Which endings were reached, so two records that tried the same path count once. */
  pathKeys: string[];
  /** Invitations sent, nobody has tried yet. */
  waiting?: boolean;
  /** Invitation links were ended. */
  stopped?: boolean;
}
export interface Scenario { id: string; name: string; result: 'pass' | 'fail' | 'not_run'; failedStepId?: string; /** The reply path taken at each question, in order. */ replies: string[] }
export interface FlowSettings { onOtherKeyword: 'switch' | 'ignore'; runInBackground: boolean }
export interface Readiness {
  findings: Finding[];
  tried: TryRecord[];
  aiReview: { ranAt: string; passes: string[]; applied: number; setAside: number } | null;
  pathsTotal: number;
  pathsTried: number;
}
export interface Version { number: number; author: string; at: string; note: string; definition: FlowDefinition; evidence: Readiness }
export interface Draft { definition: FlowDefinition; savedAt: string; readiness: Readiness }
export interface FlowState {
  status: FlowStatus;
  liveVersion: Version | null;
  draft: Draft | null;
  versions: Version[];
  settings: FlowSettings | null;
  keywords: string[];
  purpose: string;
  scenarios: Scenario[];
  activeContacts: number;
  usedBy: { keywords: number; scheduledSends: number; parentFlows: number };
}

export const keywordsOf = (flow: Flow) => flow.keywords.split(',').map((k) => k.trim()).filter(Boolean);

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

/** Blockers first; within a level, problems that stop delivery come before problems with content. */
const ORDER = ['template_rejected', 'outside_24h_no_template', 'target_deleted', 'sheet_no_access', 'form_not_published', 'keyword_clash', 'saved_info_missing', 'required_field_empty',
  'template_pending', 'template_category_changed', 'reply_no_exit', 'loop_limit', 'saved_info_may_be_empty', 'translation_missing', 'step_not_connected', 'reply_words_narrow'];
const LEVEL = { blocker: 0, advisory: 1, suggestion: 2 };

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
    if (missing.length) add({ code: 'required_field_empty', level: 'blocker', key: `required_field_empty:${n.id}`, stepId: n.id, line: missing.join(' '), title: t('{{step}} is missing something', { step: name }), why: t('The flow would stop at this step, or send something unfinished.'), fixLabel: t('Finish the step') });

    // saved info: missing blocks, possibly empty is worth a look
    const refs = referencesInNode(n);
    if (refs.length) {
      const catalogue = buildCatalogue(flow, assets, noSamples(), n.id);
      for (const ref of refs) {
        const r = resolveReference(ref, catalogue);
        const source = ref.path.startsWith('contact.') ? t('the contact profile') : t('this flow');
        if (r.status === 'broken') add({ code: 'saved_info_missing', level: 'blocker', key: `saved_info_missing:${ref.path}`, stepId: n.id, line: name, title: t('{{label}} was deleted from {{source}}', { label: r.label, source }), why: t('People would see the raw code in the message instead of their own details.'), fixLabel: t('Choose something else') });
        else if (r.status !== 'ok' && !ref.fallback) add({ code: 'saved_info_may_be_empty', level: 'advisory', key: `saved_info_may_be_empty:${ref.path}:${n.id}`, stepId: n.id, line: name, title: t('{{label}} can be empty here', { label: r.label }), why: t('People would see a blank in the message.'), fixLabel: t('Add a fallback') });
      }
    }

    // templates
    const tplName = c.useTemplate || n.type === 'send_broadcast' ? c.template : '';
    if (tplName) {
      const tpl = assets.templates.find((x) => x.name === tplName);
      if (!tpl || tpl.status === 'Deleted') add({ code: 'target_deleted', level: 'blocker', key: `target_deleted:template:${tplName}`, stepId: n.id, line: name, title: t('{{name}} no longer exists', { name: t('Template {{name}}', { name: tplName }) }), why: t('The message would not be sent.'), fixLabel: t('Choose another') });
      else if (tpl.status === 'Rejected' || tpl.status === 'Failed') add({ code: 'template_rejected', level: 'blocker', key: `template_rejected:${tplName}`, stepId: n.id, line: name, title: t('Template {{name}} was rejected by WhatsApp', { name: tplName }), why: t('WhatsApp would refuse the message, so people would hear nothing.'), fixLabel: t('Fix or replace the template') });
      else if (tpl.status === 'Pending') add({ code: 'template_pending', level: 'advisory', key: `template_pending:${tplName}`, stepId: n.id, line: name, title: t('Template {{name}} is waiting for WhatsApp', { name: tplName }), why: t('Until WhatsApp approves it, this message is not delivered.'), fixLabel: t('Open the step') });
      else if (tpl.categoryChange && !tpl.categoryChange.accepted) add({ code: 'template_category_changed', level: 'advisory', key: `template_category_changed:${tplName}`, stepId: n.id, line: name, title: t('WhatsApp moved template {{name}} to {{category}}', { name: tplName, category: tpl.category }), why: t('The message is still delivered, but each one is charged at the {{category}} price instead of {{from}}.', { category: tpl.category, from: tpl.categoryChange.from }), fixLabel: t('Open the step') });
    }

    // TODO(engineering): form_not_published. The prototype has no WhatsApp form step yet; when it does, a form in draft blocks here.

    // sheets, collections, staff and sub-flows that are gone
    const gone = (kind: string, value: string) => add({ code: 'target_deleted', level: 'blocker', key: `target_deleted:${kind}:${value}`, stepId: n.id, line: name, title: t('{{name}} no longer exists', { name: value }), why: t('This step would fail for everyone who reaches it.'), fixLabel: t('Choose another') });
    if (n.type === 'link_google_sheet' && c.sheet) {
      const sheet = assets.sheets.find((s) => s.name === c.sheet);
      if (!sheet) gone('sheet', c.sheet);
      else if (sheet.noAccess) add({ code: 'sheet_no_access', level: 'blocker', key: `sheet_no_access:${c.sheet}`, stepId: n.id, line: name, title: t("Glific can't open the sheet {{name}}", { name: c.sheet }), why: t('Nothing would be read from or written to the sheet.'), fixLabel: t('Open the step') });
    }
    if (['add_contact_groups', 'remove_contact_groups', 'split_by_groups'].includes(n.type)) for (const g of (c.collections || []) as string[]) if (!assets.collections.includes(g)) gone('collection', g);
    if (n.type === 'send_broadcast') for (const s of (c.contacts || []) as string[]) if (!assets.staff.includes(s)) gone('staff', s);
    if ((n.type === 'enter_flow' || n.type === 'start_session') && c.flow && !assets.flows.includes(c.flow)) gone('flow', c.flow);

    // replies that lead nowhere
    if (isRouter(n.type)) {
      const dead = n.exits.filter((e) => !e.to).map((e) => e.name);
      if (dead.length) add({ code: 'reply_no_exit', level: 'advisory', key: 'reply_no_exit', stepId: n.id, line: t('{{step}}: {{names}}', { step: name, names: dead.map((x) => `“${x}”`).join(', ') }), title: '', why: t('People who reply this way would hear nothing more.'), fixLabel: t('Connect the reply') });
      for (const r of (c.rules || []) as Rule[]) {
        const v = (r.value || '').trim().toLowerCase();
        if (r.op === 'has_any_word' && ['yes', 'no'].includes(v)) add({ code: 'reply_words_narrow', level: 'advisory', key: `reply_words_narrow:${n.id}`, stepId: n.id, line: name, title: t('{{step}} only accepts “{{v}}”', { step: name, v }), why: t('Replies such as “{{short}}” or “{{alt}}” would be treated as not understood.', { short: v[0], alt: v === 'yes' ? 'haan' : 'nahi' }), fixLabel: t('Suggest a fix') });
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
        if (!n.config.useTemplate) add({ code: 'outside_24h_no_template', level: 'blocker', key: `outside_24h_no_template:${n.id}`, stepId: n.id, title: t('{{step}} would be refused by WhatsApp', { step: stepLabel(n) }), why: t('It comes more than 24 hours after the person last wrote, and only an approved template can be sent then.'), fixLabel: t('Use a template') });
        continue;
      }
      stack.push(...n.exits.map((e) => e.to));
    }
  }

  // keywords that already start another live flow
  for (const kw of keywordsOf(flow)) {
    const clash = env.otherKeywords.find((o) => o.keyword.toLowerCase() === kw.toLowerCase());
    if (clash) add({ code: 'keyword_clash', level: 'blocker', key: `keyword_clash:${kw.toLowerCase()}`, target: 'settings', title: t("The word '{{kw}}' already starts {{flow}}", { kw, flow: clash.flow }), why: t('People who send this word would get the other flow, not this one.'), fixLabel: t('Change the keyword') });
  }

  // translations
  for (const lang of Object.keys(flow.i18n).filter((l) => Object.keys(flow.i18n[l] || {}).length)) {
    const lacking = nodes.filter((n) => translatables(n).some((x) => !flow.i18n[lang][x.key]));
    for (const n of lacking) add({ code: 'translation_missing', level: 'advisory', key: `translation_missing:${lang}`, stepId: n.id, line: stepLabel(n), title: '', why: t('People who chose {{language}} would get this part in the default language.', { language: lang }), fixLabel: t('Translate') });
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
      if (n.id === start.id) { [...seen, start.id].forEach((id) => looped.add(id)); add({ code: 'loop_limit', level: 'advisory', key: `loop_limit:${start.id}`, stepId: start.id, title: t('{{step}} could repeat more than {{limit}} times', { step: stepLabel(start), limit }), why: t('The same messages could be sent again and again without the person doing anything.'), fixLabel: t('Open the step') }); break; }
      seen.add(n.id);
      stack.push(...n.exits.map((e) => e.to));
    }
  }

  // steps nobody can reach
  const seen = reachable(flow);
  const loose = nodes.filter((n) => !seen.has(n.id));
  for (const n of loose) add({ code: 'step_not_connected', level: 'advisory', key: 'step_not_connected', stepId: n.id, line: stepLabel(n), title: loose.length === 1 ? t('1 step is not connected to the flow') : t('{{n}} steps are not connected to the flow', { n: loose.length }), why: t('Nobody will reach it.'), fixLabel: t('Connect it') });

  return out.sort((a, b) => LEVEL[a.level] - LEVEL[b.level] || ORDER.indexOf(a.code) - ORDER.indexOf(b.code));
}

/** What a finding is about, as it stands now. "This is intended" and "Not needed" are remembered against this, and forgotten once it changes. */
export const findingSig = (flow: Flow, f: Pick<Finding, 'stepIds'>) => JSON.stringify(f.stepIds.map((id) => { const n = flow.nodes.find((x) => x.id === id); return n ? [n.type, n.config, n.exits.map((e) => e.to)] : null; }));

/* ---------------- paths ---------------- */
/** Every way the conversation can end: a path out of a reachable step that leads to no further step. */
export function endings(source: Flow): string[] {
  const flow = settled(source);
  const seen = reachable(flow);
  return flow.nodes.filter((n) => seen.has(n.id)).flatMap((n) => n.exits.filter((e) => !e.to).map((e) => `${n.id}:${e.name}`));
}

/* ---------------- readiness ---------------- */
export type ReadinessInput = {
  flow: Flow;
  env: CheckEnv;
  /** How many edits the draft has had. */
  rev: number;
  tried: TryRecord[];
  aiReview: Readiness['aiReview'];
  suggestions: Finding[];
  setAside: Record<string, { note: string; sig: string }>;
  dismissed: Record<string, string>;
};
/** A record counts only for the draft it was made on. */
export const isCurrent = (r: TryRecord, rev: number) => r.rev === rev && !r.waiting;

/** The one readiness object: every check, test record and AI suggestion for this version of the flow. */
export function readinessOf(i: ReadinessInput): Readiness {
  const flow = settled(i.flow);
  const checks = checkFlow(flow, i.env).map((f) => {
    const aside = i.setAside[f.key];
    return f.level === 'advisory' && aside && aside.sig === findingSig(flow, f) ? { ...f, setAside: { note: aside.note } } : f;
  });
  const suggestions = i.suggestions.filter((s) => s.stepIds.every((id) => flow.nodes.some((n) => n.id === id)) && i.dismissed[s.key] !== findingSig(flow, s));
  const ends = new Set(endings(flow));
  const reached = new Set(i.tried.filter((r) => isCurrent(r, i.rev)).flatMap((r) => r.pathKeys).filter((k) => ends.has(k)));
  return { findings: [...checks, ...suggestions], tried: i.tried, aiReview: i.aiReview, pathsTotal: ends.size, pathsTried: reached.size };
}

export const blockersOf = (r: Readiness) => r.findings.filter((f) => f.level === 'blocker');
export const advisoriesOf = (r: Readiness) => r.findings.filter((f) => f.level === 'advisory' && !f.setAside);
export const setAsideOf = (r: Readiness) => r.findings.filter((f) => f.setAside);
export const suggestionsOf = (r: Readiness) => r.findings.filter((f) => f.level === 'suggestion');
export const currentTries = (r: Readiness, rev: number) => r.tried.filter((x) => isCurrent(x, rev));

/** Findings with the same code show as one row. */
export function groupFindings(findings: Finding[]): { code: string; level: Finding['level']; findings: Finding[]; stepIds: string[] }[] {
  const rows: { code: string; level: Finding['level']; findings: Finding[]; stepIds: string[] }[] = [];
  for (const f of findings) {
    const row = rows.find((r) => r.code === f.code);
    if (row) { row.findings.push(f); for (const id of f.stepIds) if (!row.stepIds.includes(id)) row.stepIds.push(id); }
    else rows.push({ code: f.code, level: f.level, findings: [f], stepIds: [...f.stepIds] });
  }
  return rows;
}

/* ---------------- status pill and main button ---------------- */
export type StageAction = 'add_step' | 'panel' | 'try' | 'go_live' | 'pending' | 'share' | 'update' | 'turn_on';
export type Stage = { id: string; pill: string; tone: 'red' | 'green' | 'amber' | 'solid' | 'grey'; button: string; action: StageAction };

const fixLabel = (n: number) => (n === 1 ? t('Fix 1 thing') : t('Fix {{n}} things', { n }));

/** The pill and the one main button, both derived from the flow's state. Nothing sets them by hand. */
export function stageOf(fs: FlowState, rev: number): Stage {
  const def = fs.draft?.definition ?? fs.liveVersion?.definition;
  const r = fs.draft?.readiness ?? fs.liveVersion?.evidence;
  const n = r ? blockersOf(r).length : 0;
  const tried = r ? currentTries(r, rev).length > 0 : false;
  if (fs.status === 'off') return { id: 'off', pill: t('Turned off'), tone: 'grey', button: t('Turn on'), action: 'turn_on' };
  if (fs.status === 'waiting') return { id: 'waiting', pill: t('Waiting for WhatsApp'), tone: 'amber', button: t("See what's pending"), action: 'pending' };
  if (fs.status === 'live') {
    if (!fs.draft) return n ? { id: 'live_problem', pill: n === 1 ? t('Live · 1 problem') : t('Live · {{n}} problems', { n }), tone: 'red', button: fixLabel(n), action: 'panel' } : { id: 'live', pill: t('Live'), tone: 'solid', button: t('Share'), action: 'share' };
    return n ? { id: 'live_draft_fix', pill: t('Live · changes not live yet · {{n}} to fix', { n }), tone: 'amber', button: fixLabel(n), action: 'panel' } : { id: 'live_draft', pill: t('Live · changes not live yet'), tone: 'amber', button: t('Review and update'), action: 'update' };
  }
  if (!def || !def.nodes.length) return { id: 'blank', pill: t('Not live yet'), tone: 'grey', button: t('Add your first step'), action: 'add_step' };
  if (n) return { id: 'fix', pill: t('Not live yet · {{n}} to fix', { n }), tone: 'red', button: fixLabel(n), action: 'panel' };
  if (!tried) return { id: 'try', pill: t('Not live yet · ready to try'), tone: 'green', button: t('Try it'), action: 'try' };
  return { id: 'ready', pill: t('Not live yet · ready'), tone: 'green', button: t('Go live'), action: 'go_live' };
}

export function panelTitle(fs: FlowState, rev: number): string {
  const r = fs.draft?.readiness ?? fs.liveVersion?.evidence;
  const n = r ? blockersOf(r).length : 0;
  if (fs.status === 'live' && !fs.draft) return n ? (n === 1 ? t('Live · 1 problem') : t('Live · {{n}} problems', { n })) : t('Live and healthy');
  if (fs.status === 'off' && !fs.draft) return t('Turned off');
  if (n) return t('{{n}} to fix before going live', { n });
  if (fs.status === 'waiting') return t('Waiting for WhatsApp');
  if (fs.status !== 'not_live') return t('Ready to review and update');
  return r && currentTries(r, rev).length ? t('Ready') : t('Ready to try');
}

/* ---------------- stage actions ---------------- */
// Each returns the changed parts of FlowState. Check and try are readinessOf() and the TryRecord list above.

/** First launch, or an update: the draft becomes the next version and the live one. */
export function goLive(fs: FlowState, by: { author: string; at: string; note: string }): Pick<FlowState, 'status' | 'liveVersion' | 'versions' | 'draft'> {
  if (!fs.draft) throw new Error('There is no draft to make live.');
  const version: Version = { number: (fs.versions[0]?.number ?? 0) + 1, ...by, definition: clone(settled(fs.draft.definition)), evidence: clone(fs.draft.readiness) };
  return { status: 'live', liveVersion: version, versions: [version, ...fs.versions], draft: null };
}

/** Go back to an earlier version, as the live flow or as a draft to work on. The version it replaces stays in the history, so this can itself be undone. */
export function goBack(fs: FlowState, number: number, as: 'live' | 'draft', by: { author: string; at: string }): Partial<FlowState> {
  const old = fs.versions.find((v) => v.number === number);
  if (!old) throw new Error(`There is no version ${number}.`);
  if (as === 'draft') return { draft: { definition: clone(old.definition), savedAt: by.at, readiness: clone(old.evidence) } };
  // TODO(engineering): confirm that making an older version live fits the current revision model. Here it becomes a new version with the old content.
  const version: Version = { number: (fs.versions[0]?.number ?? 0) + 1, ...by, note: t('Went back to version {{n}}', { n: number }), definition: clone(old.definition), evidence: clone(old.evidence) };
  return { status: 'live', liveVersion: version, versions: [version, ...fs.versions], draft: null };
}

/* ---------------- what changed ---------------- */
export type Change = { kind: 'added' | 'removed' | 'reworded' | 'changed' | 'rerouted' | 'keywords' | 'translations' | 'name'; stepId?: string; text: string; before: string; after: string };

const WORDING = ['text', 'header', 'footer', 'buttons', 'listTitle', 'sections', 'locLabel'];
const without = (c: Record<string, any>, keys: string[]) => Object.fromEntries(Object.entries(c).filter(([k]) => !keys.includes(k)));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The differences between the live version and the draft, in plain words. Moving a step on the canvas is not a change. */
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
/** Only wording changed: no step added, removed, rewired or set up differently. */
export const wordingOnly = (changes: Change[]) => changes.length > 0 && changes.every((c) => c.kind === 'reworded' || c.kind === 'translations');
export const removedKeywords = (liveDef: Flow, draftDef: Flow) => keywordsOf(liveDef).filter((k) => !keywordsOf(draftDef).some((d) => d.toLowerCase() === k.toLowerCase()));

/** One line for the "What is this update for?" box. */
export function changeSummary(changes: Change[]): string {
  const n = (kind: Change['kind']) => changes.filter((c) => c.kind === kind).length;
  const other = new Set(changes.filter((c) => c.kind === 'changed' || c.kind === 'rerouted').map((c) => c.stepId));
  const parts = [
    n('added') && (n('added') === 1 ? t('1 step added') : t('{{n}} steps added', { n: n('added') })),
    n('removed') && (n('removed') === 1 ? t('1 step removed') : t('{{n}} steps removed', { n: n('removed') })),
    n('reworded') && (n('reworded') === 1 ? t('1 message reworded') : t('{{n}} messages reworded', { n: n('reworded') })),
    other.size && (other.size === 1 ? t('1 step changed') : t('{{n}} steps changed', { n: other.size })),
    n('keywords') && t('keywords changed'),
    n('translations') && t('translations changed'),
  ].filter(Boolean) as string[];
  const s = parts.join(', ');
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}

/* ---------------- scenarios ---------------- */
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
