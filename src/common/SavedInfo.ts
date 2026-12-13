// "Saved info": everything a step can refer to (contact profile, answers in this flow, webhook results, system values).
//
// The stored value is always the Glific expression string (`@contact.fields.village`, `@results.consent.category`).
// This file is the presentation layer over those strings and has no React in it:
//   - parse:      text  -> plain text and references           (parseSavedInfo)
//   - write:      a reference -> the expression string         (toExpression)
//   - catalogue:  what exists in this flow, and whether it is available at a given step (buildCatalogue)
//   - resolve:    fill references with sample values for previews (resolveText)
//   - upkeep:     rename and delete handling, and the checks shown in the readiness panel
// The picker, the chips, the preview and a future "all data" side panel all read the same catalogue.
import { t } from 'i18next';
import type { Flow, FlowNode } from './FlowModel';
import { DEFS } from './StepRegistry';
import type { Assets, SampleContact } from '../api/types';

/* ---------------- references ---------------- */

/** Which part of an answer to use: the words the contact sent, or the rule they matched. */
export type ValueMode = 'typed' | 'matched';

/** One reference inside a text. `raw` is exactly what is stored, so an untouched text saves back unchanged. */
export interface SavedInfoReference {
  raw: string;
  /** The path without the leading `@` and without a `.category` / `.input` ending, e.g. `results.consent`. */
  path: string;
  mode: ValueMode;
  /** Text to send when the value does not exist. Empty means no fallback. */
  fallback: string;
}
export type Segment = string | SavedInfoReference;

const NAMESPACES = 'contact|results|input|flow|calendar';
const PATH = `(?:${NAMESPACES})(?:\\.\\w+)+`;
/**
 * A reference with a fallback, `<%= @path || "text" %>`; or any other `<%= … %>` block, which is code and is left alone
 * (group 3, so references inside it do not become chips); or a bare `@path`.
 */
const REFERENCE = new RegExp(`<%=\\s*@(${PATH})\\s*\\|\\|\\s*"((?:[^"\\\\]|\\\\.)*)"\\s*%>|(<%=[\\s\\S]*?%>)|@(${PATH})`, 'g');

const CONTACT_PROPS = ['name', 'phone', 'language'];
const SYSTEM_PATHS = ['calendar.current_date', 'flow.name', 'input.text'];

/** Only paths the editor knows how to describe become chips. Anything else stays as the text the user wrote. */
function isKnownShape(path: string): boolean {
  const p = path.split('.');
  if (p[0] === 'results') return p.length >= 2;
  if (p[0] === 'contact') return (p.length === 3 && p[1] === 'fields') || (p.length === 2 && CONTACT_PROPS.includes(p[1]));
  return SYSTEM_PATHS.includes(path);
}

function splitMode(path: string): { path: string; mode: ValueMode } {
  const p = path.split('.');
  if (p[0] === 'results' && p.length === 3 && (p[2] === 'category' || p[2] === 'input')) return { path: p.slice(0, 2).join('.'), mode: p[2] === 'category' ? 'matched' : 'typed' };
  return { path, mode: 'typed' };
}

const escapeFallback = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const unescapeFallback = (s: string) => s.replace(/\\(.)/g, '$1');

/**
 * The expression string for a reference.
 * A fallback is written as `<%= @path || "text" %>`, which Glific's expression engine already evaluates
 * (a missing value is nil, so `||` picks the text). See docs/specs/variable-picker.md, "Fallback storage".
 */
export function toExpression(ref: Pick<SavedInfoReference, 'path' | 'mode' | 'fallback'>): string {
  const bare = `@${ref.path}${ref.mode === 'matched' ? '.category' : ''}`;
  return ref.fallback ? `<%= ${bare} || "${escapeFallback(ref.fallback)}" %>` : bare;
}

export const makeReference = (path: string, mode: ValueMode = 'typed', fallback = ''): SavedInfoReference => ({ path, mode, fallback, raw: toExpression({ path, mode, fallback }) });

/** Split a text into plain text and references. Joining the result with `toText` gives the same text back. */
export function parseSavedInfo(text: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of String(text ?? '').matchAll(REFERENCE)) {
    const at = m.index;
    if (m[3]) continue;
    const full = m[1] ?? m[4];
    // "me@results.org" is an email address, not a reference
    if (!m[1] && at > 0 && /\w/.test(text[at - 1])) continue;
    if (!isKnownShape(full)) continue;
    if (at > last) out.push(text.slice(last, at));
    out.push({ raw: m[0], ...splitMode(full), fallback: m[1] ? unescapeFallback(m[2]) : '' });
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export const toText = (segments: Segment[]): string => segments.map((s) => (typeof s === 'string' ? s : s.raw)).join('');
export const referencesIn = (text: string): SavedInfoReference[] => parseSavedInfo(text).filter((s): s is SavedInfoReference => typeof s !== 'string');

/* ---------------- catalogue ---------------- */

export type SavedInfoKind = 'contact' | 'answers' | 'webhook' | 'whatsappForm' | 'system';
export type AvailabilityState = 'available' | 'maybeEmpty' | 'unavailable';
export interface Availability { state: AvailabilityState; reason?: string }

export interface SavedInfoItem {
  path: string;
  /** Full human name, shown on the chip: "Village", "Mentor → Name". */
  label: string;
  /** Name inside its group, shown in the picker: "Name" under "Mentor". */
  shortLabel: string;
  kind: SavedInfoKind;
  groupId: string;
  /** Rows that only hold other rows ("Mentor") cannot be inserted. */
  selectable: boolean;
  depth: number;
  modes: ValueMode[];
  sample: string;
  matchedSample: string;
  /** Where the value comes from, in words: "Wait for Response #a1b2". */
  source: string;
  sourceNodeIds: string[];
  lifetime: 'contact' | 'conversation' | 'system';
  availability: Availability;
}
export interface SavedInfoGroup {
  id: string;
  kind: SavedInfoKind;
  label: string;
  items: SavedInfoItem[];
  /** The step that produces this group, and the name it saves under, for webhook-like groups. */
  sourceNodeId?: string;
  resultName?: string;
  /** True when nothing is known about what the step returns yet, so the picker offers a test run or typing the fields. */
  needsSample?: boolean;
}
export interface SavedInfoCatalogue {
  groups: SavedInfoGroup[];
  byPath: Map<string, SavedInfoItem>;
}
/** Sample values used for the right-hand column of the picker and for previews. */
export interface SavedInfoSamples {
  contact?: SampleContact;
  /** Answers from the last preview run, by result name. */
  answers: Record<string, { value: string; category: string }>;
  /** The latest known response of each webhook, by result name. */
  webhooks: Record<string, unknown>;
}
export const noSamples = (): SavedInfoSamples => ({ answers: {}, webhooks: {} });

/** A readable name for a path when nothing better is known: `results.hook.mentor.name` -> "Hook → Mentor → Name". */
export const pathLabel = (path: string) => path.split('.').slice(path.startsWith('contact.fields.') ? 2 : 1).map((x) => humanise(x)).join(' → ');
export const humanise = (slug: string) => { const s = slug.replace(/_+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1) : slug; };
const stepName = (n: FlowNode) => `${DEFS[n.type].title} #${n.id}`;
const live = (flow: Flow) => flow.nodes.filter((n) => n.ai?.kind !== 'removed');

/** The result names each step saves, read from the step registry so new step types need no change here. */
export function resultsOf(node: Pick<FlowNode, 'type' | 'config'>, assets: Assets): { name: string; fields: string[]; matched: boolean; base: boolean }[] {
  const byName = new Map<string, { name: string; fields: string[]; matched: boolean; base: boolean }>();
  for (const [expr] of DEFS[node.type].output?.(node.config, assets)?.vars || []) {
    const p = expr.replace(/^@/, '').split('.');
    if (p[0] !== 'results' || !p[1] || p[1].includes('<')) continue;
    const r = byName.get(p[1]) || { name: p[1], fields: [], matched: false, base: false };
    if (p.length === 2) r.base = true;
    else if (p.length === 3 && p[2] === 'category') r.matched = true;
    else if (!expr.includes('<')) r.fields.push(p.slice(2).join('.'));
    byName.set(p[1], r);
  }
  return [...byName.values()];
}

/* -- which steps run before a given step -- */
const nextOf = (n: FlowNode) => n.exits.map((e) => e.to).filter((x): x is string => !!x);

function upstreamOf(flow: Flow, id: string): Set<string> {
  const into = new Map<string, string[]>();
  for (const n of live(flow)) for (const to of nextOf(n)) into.set(to, [...(into.get(to) || []), n.id]);
  const seen = new Set<string>();
  const stack = [...(into.get(id) || [])];
  while (stack.length) { const x = stack.pop()!; if (seen.has(x) || x === id) continue; seen.add(x); stack.push(...(into.get(x) || [])); }
  return seen;
}
function downstreamOf(flow: Flow, from: string, avoid = new Set<string>()): Set<string> {
  const byId = new Map(live(flow).map((n) => [n.id, n]));
  const seen = new Set<string>();
  const stack = avoid.has(from) ? [] : [from];
  while (stack.length) { const x = stack.pop()!; if (seen.has(x) || avoid.has(x)) continue; seen.add(x); stack.push(...(byId.get(x) ? nextOf(byId.get(x)!) : [])); }
  return seen;
}

/**
 * Whether a value saved by `producers` exists when the flow reaches `atId`.
 * Available: a producer runs before this step on at least one path. May be empty: some path reaches this step without one.
 * A step that is not connected to anything yet is given the benefit of the doubt.
 */
function availabilityAt(flow: Flow, atId: string | undefined, producers: string[]): Availability {
  const ok: Availability = { state: 'available' };
  if (!atId) return ok;
  const up = upstreamOf(flow, atId);
  if (!up.size && flow.startId !== atId) return ok;
  const before = producers.filter((p) => up.has(p));
  if (!before.length) {
    const later = downstreamOf(flow, atId);
    return { state: 'unavailable', reason: producers.some((p) => later.has(p)) ? t('Asked later in this flow') : t('Asked on a different path') };
  }
  if (flow.startId && downstreamOf(flow, flow.startId, new Set(before)).has(atId)) return { state: 'maybeEmpty', reason: t('Some paths reach this step without it') };
  return ok;
}

const sampleOf = (v: unknown): string => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** A believable example for an answer nobody has given yet, from the rules of the step that asks for it. */
function exampleAnswer(node: FlowNode): { value: string; category: string } {
  const rule = (node.config.rules || [])[0];
  if (!rule) return { value: '', category: '' };
  const numeric = String(rule.op).startsWith('has_number');
  return { value: numeric ? String(rule.value || '3') : String(rule.value || '').split(/[\s,]+/)[0] || '', category: rule.category || '' };
}

/** Rows for a webhook response: nested objects become indented rows, never dotted paths. */
function rowsFromSample(base: Omit<SavedInfoItem, 'path' | 'label' | 'shortLabel' | 'selectable' | 'depth' | 'sample'>, root: string, value: unknown, trail: string[] = []): SavedInfoItem[] {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) {
    return [{ ...base, path: [root, ...trail].join('.'), label: trail.map(humanise).join(' → '), shortLabel: humanise(trail[trail.length - 1]), selectable: true, depth: trail.length - 1, sample: sampleOf(value) }];
  }
  const head: SavedInfoItem[] = trail.length ? [{ ...base, path: [root, ...trail].join('.'), label: trail.map(humanise).join(' → '), shortLabel: humanise(trail[trail.length - 1]), selectable: false, depth: trail.length - 1, sample: '' }] : [];
  return [...head, ...Object.entries(value).flatMap(([k, v]) => rowsFromSample(base, root, v, [...trail, k]))];
}
/** Turn field names typed by hand ("mentor.name") into the same nested shape a real response would have. */
export function sampleFromFields(fields: string[]): Record<string, unknown> {
  const out: Record<string, any> = {};
  for (const f of fields) {
    const p = f.split('.').map((x) => x.trim()).filter(Boolean);
    let at = out;
    p.forEach((k, i) => { if (i === p.length - 1) at[k] ??= ''; else at = at[k] = typeof at[k] === 'object' && at[k] ? at[k] : {}; });
  }
  return out;
}

/**
 * Everything a step can refer to, grouped the way the picker shows it.
 * Pass `atNodeId` to work out what is available at that step; leave it out for a flow-wide list.
 */
export function buildCatalogue(flow: Flow, assets: Assets, samples: SavedInfoSamples = noSamples(), atNodeId?: string): SavedInfoCatalogue {
  const groups: SavedInfoGroup[] = [];
  const always: Availability = { state: 'available' };
  const contact = samples.contact;

  /* Contact profile */
  const profile = (path: string, label: string, sample: string): SavedInfoItem => ({ path, label, shortLabel: label, kind: 'contact', groupId: 'contact', selectable: true, depth: 0, modes: ['typed'], sample, matchedSample: '', source: t('The contact’s profile'), sourceNodeIds: [], lifetime: 'contact', availability: always });
  groups.push({
    id: 'contact', kind: 'contact', label: t('Contact profile'),
    items: [
      profile('contact.name', t('Name'), contact?.name ?? ''),
      profile('contact.phone', t('Phone number'), contact?.phone ?? ''),
      profile('contact.language', t('Language'), contact?.language ?? ''),
      ...assets.contactFields.map((f) => profile(`contact.fields.${f}`, humanise(f), contact?.fields[f] ?? '')),
    ],
  });

  /* Answers in this flow, and one group per webhook-like step */
  const answers = new Map<string, SavedInfoItem>();
  const hooks: SavedInfoGroup[] = [];
  for (const node of live(flow)) {
    const def = DEFS[node.type];
    const hookLike = node.type === 'call_webhook' || !!def.fn || node.type === 'link_google_sheet';
    for (const r of resultsOf(node, assets)) {
      const path = `results.${r.name}`;
      if (!hookLike) {
        const seen = answers.get(path);
        if (seen) { seen.sourceNodeIds.push(node.id); if (r.matched && !seen.modes.includes('matched')) seen.modes.push('matched'); continue; }
        const run = samples.answers[r.name] || exampleAnswer(node);
        answers.set(path, { path, label: humanise(r.name), shortLabel: humanise(r.name), kind: 'answers', groupId: 'answers', selectable: true, depth: 0, modes: !r.base ? ['matched'] : r.matched ? ['typed', 'matched'] : ['typed'], sample: run.value, matchedSample: run.category, source: stepName(node), sourceNodeIds: [node.id], lifetime: 'conversation', availability: always });
        continue;
      }
      const groupId = `hook:${node.id}:${r.name}`;
      const base = { kind: 'webhook' as const, groupId, modes: ['typed' as ValueMode], matchedSample: '', source: stepName(node), sourceNodeIds: [node.id], lifetime: 'conversation' as const, availability: availabilityAt(flow, atNodeId, [node.id]) };
      const known: unknown = samples.webhooks[r.name] ?? (node.config.expectedFields?.length ? sampleFromFields(node.config.expectedFields) : r.fields.length ? sampleFromFields(r.fields) : undefined);
      const title = node.type === 'call_webhook' ? t('From webhook: {{name}}', { name: humanise(r.name) }) : t('From {{step}}: {{name}}', { step: def.title, name: humanise(r.name) });
      hooks.push({ id: groupId, kind: 'webhook', label: title, sourceNodeId: node.id, resultName: r.name, needsSample: known === undefined, items: known === undefined ? [] : rowsFromSample(base, path, known) });
    }
  }
  for (const item of answers.values()) item.availability = availabilityAt(flow, atNodeId, item.sourceNodeIds);
  groups.push({ id: 'answers', kind: 'answers', label: t('Answers in this flow'), items: [...answers.values()] });
  groups.push(...hooks);
  // "From WhatsApp form: {form name}" groups go here once the editor has a WhatsApp form step: same shape as a webhook group, kind 'whatsappForm'.

  /* System */
  const system = (path: string, label: string, sample: string): SavedInfoItem => ({ path, label, shortLabel: label, kind: 'system', groupId: 'system', selectable: true, depth: 0, modes: ['typed'], sample, matchedSample: '', source: t('Glific fills this in'), sourceNodeIds: [], lifetime: 'system', availability: always });
  groups.push({
    id: 'system', kind: 'system', label: t('System'),
    items: [
      system('calendar.current_date', t('Today’s date'), new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })),
      system('input.text', t('Their last reply'), ''),
      system('flow.name', t('This flow’s name'), flow.name),
    ],
  });

  const byPath = new Map<string, SavedInfoItem>();
  for (const g of groups) for (const i of g.items) byPath.set(i.path, i);
  return { groups, byPath };
}

/** How a reference stands at the step it is used in. */
export type ReferenceStatus = 'ok' | 'broken' | 'maybeEmpty' | 'unavailable';
export interface ResolvedReference { status: ReferenceStatus; label: string; item?: SavedInfoItem; reason?: string }

/** Look a reference up in the catalogue. A reference to something that no longer exists is "broken". */
export function resolveReference(ref: Pick<SavedInfoReference, 'path'>, catalogue: SavedInfoCatalogue): ResolvedReference {
  const p = ref.path.split('.');
  let item = catalogue.byPath.get(ref.path);
  if (!item && p[0] === 'results' && p.length > 2) {
    // a deeper part of a result the editor has no sample for: trust it, and name it from its path
    const known = catalogue.byPath.has(`results.${p[1]}`) || catalogue.groups.some((g) => g.resultName === p[1]);
    if (known) return { status: 'ok', label: p.slice(1).map(humanise).join(' → ') };
  }
  if (!item) {
    const missing = p[0] === 'contact' ? p[p.length - 1] : p[1];
    return { status: 'broken', label: humanise(missing), reason: p[0] === 'contact' ? t('The contact field “{{name}}” no longer exists.', { name: missing }) : t('Nothing in this flow saves “{{name}}” any more.', { name: missing }) };
  }
  item = item!;
  const state = item.availability.state;
  return { status: state === 'available' ? 'ok' : state, label: item.label, item, reason: item.availability.reason };
}

/* ---------------- previews ---------------- */

export interface ResolvedPart { text: string; reference?: SavedInfoReference; label?: string; empty?: boolean }

/**
 * Fill every reference in a text with a value. `lookup` returns undefined or '' when there is none,
 * in which case the fallback is used, and the part is marked empty when there is no fallback either.
 */
export function resolveText(text: string, catalogue: SavedInfoCatalogue, lookup: (path: string, mode: ValueMode) => string | undefined): ResolvedPart[] {
  return parseSavedInfo(text).map((s) => {
    if (typeof s === 'string') return { text: s };
    const value = lookup(s.path, s.mode) || s.fallback;
    return { text: value, reference: s, label: resolveReference(s, catalogue).label, empty: !value };
  });
}

/** Sample values for a preview: the chosen sample contact, then the catalogue's examples. */
export const sampleLookup = (catalogue: SavedInfoCatalogue) => (path: string, mode: ValueMode): string | undefined => {
  const item = catalogue.byPath.get(path);
  return item ? (mode === 'matched' ? item.matchedSample : item.sample) : undefined;
};

/* ---------------- upkeep: every text in a step ---------------- */

/** Visit every string in a step's settings. Return a new string from `fn` to replace it. */
function eachText(value: any, fn: (s: string) => string | void): any {
  if (typeof value === 'string') return fn(value) ?? value;
  if (Array.isArray(value)) return value.map((v) => eachText(v, fn));
  if (value && typeof value === 'object') { for (const k of Object.keys(value)) value[k] = eachText(value[k], fn); return value; }
  return value;
}
export function referencesInNode(node: Pick<FlowNode, 'config'>): SavedInfoReference[] {
  const out: SavedInfoReference[] = [];
  eachText(structuredClone(node.config), (s) => void (s.includes('@') && out.push(...referencesIn(s))));
  return out;
}

/** Result names only this step saves, so renaming or deleting the step affects them. */
export function ownResults(flow: Flow, node: FlowNode, assets: Assets): string[] {
  const elsewhere = new Set(live(flow).filter((n) => n.id !== node.id).flatMap((n) => resultsOf(n, assets).map((r) => r.name)));
  return resultsOf(node, assets).map((r) => r.name).filter((n) => !elsewhere.has(n));
}

/** The steps that use an answer saved by `nodeId`. Shown before deleting it. */
export function usersOf(flow: Flow, nodeId: string, assets: Assets): { node: FlowNode; names: string[] }[] {
  const node = flow.nodes.find((n) => n.id === nodeId);
  if (!node) return [];
  const mine = new Set(ownResults(flow, node, assets));
  if (!mine.size) return [];
  const out: { node: FlowNode; names: string[] }[] = [];
  for (const n of live(flow)) {
    if (n.id === nodeId) continue;
    const used = new Set(referencesInNode(n).map((r) => r.path.split('.')).filter((p) => p[0] === 'results' && mine.has(p[1])).map((p) => p[1]));
    if (typeof n.config.result === 'string' && mine.has(n.config.result)) used.add(n.config.result);
    if (used.size) out.push({ node: n, names: [...used] });
  }
  return out;
}

/** Point every reference to the answer `from` at `to`, in every step and every translation. Returns how many texts changed. */
export function renameResult(flow: Flow, from: string, to: string): number {
  if (!from || !to || from === to) return 0;
  const pattern = new RegExp(`@results\\.${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w])`, 'g');
  let changed = 0;
  const fix = (s: string) => { if (!s.includes('@results.')) return; const next = s.replace(pattern, `@results.${to}`); if (next !== s) { changed++; return next; } };
  for (const n of flow.nodes) {
    eachText(n.config, fix);
    if (n.config.result === from) { n.config.result = to; changed++; }
  }
  for (const texts of Object.values(flow.i18n)) for (const k of Object.keys(texts)) texts[k] = fix(texts[k]) ?? texts[k];
  return changed;
}

/* ---------------- checks ---------------- */

export interface SavedInfoProblem { nodeId: string; level: 'error' | 'warning'; text: string }

/** Problems with the saved info one step uses: broken references block publishing, possibly empty ones only warn. */
export function checkNode(flow: Flow, assets: Assets, node: Pick<FlowNode, 'id' | 'type' | 'config'>): SavedInfoProblem[] {
  const refs = referencesInNode(node);
  if (!refs.length) return [];
  const catalogue = buildCatalogue(flow, assets, noSamples(), node.id);
  const title = DEFS[node.type].title;
  const out: SavedInfoProblem[] = [];
  const told = new Set<string>();
  for (const ref of refs) {
    const r = resolveReference(ref, catalogue);
    const key = `${r.status}:${ref.path}`;
    if (r.status === 'ok' || told.has(key)) continue;
    if (r.status === 'broken') { told.add(key); out.push({ nodeId: node.id, level: 'error', text: `${title}: ${r.reason} ${t('Click the red chip and choose something else, or remove it.')}` }); }
    else if (!ref.fallback) { told.add(key); out.push({ nodeId: node.id, level: 'warning', text: r.status === 'unavailable' ? t('{{title}}: “{{label}}” has not been asked yet when the flow gets here, so it will be empty. Add a fallback or move the step.', { title, label: r.label }) : t('{{title}}: “{{label}}” can be empty here, because some paths skip the step that asks for it. Click the chip to add a fallback.', { title, label: r.label }) }); }
  }
  return out;
}
export const checkSavedInfo = (flow: Flow, assets: Assets): SavedInfoProblem[] => live(flow).flatMap((n) => checkNode(flow, assets, n));
