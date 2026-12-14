// Simulator, auto-layout, plain-language summary, mock analytics and Glific JSON export.
import dagre from '@dagrejs/dagre';
import { t } from 'i18next';
import type { Flow, FlowNode } from './FlowModel';
import { DEFS, isRouter, listSections, OPERATORS, replyInfo, replyMode, type Rule } from './StepRegistry';
import type { Assets, SampleContact } from '../api/types';
import { parseSavedInfo, pathLabel } from './SavedInfo';

/* ---------------- shared helpers ---------------- */
/** Translations whose default-language text has changed since they were written. */
export function staleKeys(flow: Flow, lang: string, nodeId?: string): string[] {
  const tr = flow.i18n[lang] || {};
  const was = flow.i18nSrc?.[lang] || {};
  const out: string[] = [];
  for (const n of flow.nodes) if (!nodeId || n.id === nodeId) for (const t of translatables(n)) if (tr[t.key] && was[t.key] !== undefined && was[t.key] !== t.source) out.push(t.key);
  return out;
}
/** Buttons, headers and list rows of an interactive message are translated with the interactive message in Glific, not in the flow file, so they are not counted as the flow's own translations. */
export const inFlowFile = (key: string) => !/\.(btn|header|footer|listTitle|sec|row|rowd)(\.|$)/.test(key);
/** How far one language is behind the draft: texts with no translation yet, and translations made from a default text that has since changed. `total` is how many texts there are. */
export function behindOf(flow: Flow, lang: string, nodeId?: string): { missing: number; stale: number; total: number } {
  const tr = flow.i18n[lang] || {};
  const keys = flow.nodes.filter((n) => !nodeId || n.id === nodeId).flatMap((n) => translatables(n).map((t) => t.key)).filter(inFlowFile);
  return { missing: keys.filter((k) => !tr[k]).length, stale: staleKeys(flow, lang, nodeId).filter(inFlowFile).length, total: keys.length };
}
/** The languages this flow has been translated into at all. A language nobody has started is not "behind". */
export const langsStarted = (flow: Flow) => Object.keys(flow.i18n).filter((l) => Object.keys(flow.i18n[l] || {}).length > 0);
const LANG_CODES: Record<string, string> = { English: 'EN', Hindi: 'HI', Marathi: 'MR', Punjabi: 'PA', Bengali: 'BN', Telugu: 'TE', Kannada: 'KN', Tamil: 'TA', Gujarati: 'GU', Urdu: 'UR' };
/** Two letters for a language, for places too small for its name. */
export const langCode = (lang: string) => LANG_CODES[lang] || lang.slice(0, 2).toUpperCase();
export const staleLangs = (flow: Flow, nodeId?: string) => Object.keys(flow.i18n).filter((l) => staleKeys(flow, l, nodeId).length);
export function resultNames(flow: Flow): string[] {
  const out = new Set<string>();
  for (const n of flow.nodes) {
    if (n.config.resultName) out.add(n.config.resultName);
    if (n.type === 'set_run_result' && n.config.name) out.add(n.config.name);
    if (n.type === 'set_run_results') for (const r of n.config.rows || []) if (r.name) out.add(r.name);
  }
  return [...out];
}

export function translatables(n: FlowNode): { key: string; label: string; source: string }[] {
  const d = DEFS[n.type];
  const out: { key: string; label: string; source: string }[] = [];
  for (const f of d.fields) if (f.i18n && n.config[f.key]) out.push({ key: `${n.id}.${f.key}`, label: f.label || t('Text'), source: n.config[f.key] });
  if ((n.type === 'send_msg' || n.type === 'send_interactive_msg') && !n.config.useTemplate && !n.config.useSaved) {
    const c = n.config;
    const m = replyMode(c);
    if (m === 'quick' || m === 'list') for (const k of ['header', 'footer'] as const) if (c[k]) out.push({ key: `${n.id}.${k}`, label: k === 'header' ? t('Header') : t('Footer'), source: c[k] });
    if (m === 'quick') (c.buttons || []).forEach((b: string, i: number) => b && out.push({ key: `${n.id}.btn.${i}`, label: t('Button {{n}}', { n: i + 1 }), source: b }));
    if (m === 'list') {
      if (c.listTitle) out.push({ key: `${n.id}.listTitle`, label: t('List button'), source: c.listTitle });
      listSections(c).forEach((sec, si) => {
        if (sec.title) out.push({ key: `${n.id}.sec.${si}`, label: t('Section {{n}} title', { n: si + 1 }), source: sec.title });
        sec.rows.forEach((r, ri) => { if (r.title) out.push({ key: `${n.id}.row.${si}.${ri}`, label: t('List option'), source: r.title }); if (r.desc) out.push({ key: `${n.id}.rowd.${si}.${ri}`, label: t('Option description'), source: r.desc }); });
      });
    }
    if (m === 'location' && c.locLabel) out.push({ key: `${n.id}.loc`, label: t('Location button'), source: c.locLabel });
  }
  for (const r of (n.config.rules || []) as Rule[]) if (r.value && OPERATORS.find((o) => o.id === r.op)?.args) out.push({ key: `${n.id}.arg.${r.id}`, label: t('Reply words for “{{category}}”', { category: r.category }), source: r.value });
  if (d.fields.some((f) => f.kind === 'rules')) for (const e of n.exits) if (e.name !== 'Other' && e.name !== 'No Response') out.push({ key: `${n.id}.cat.${e.name}`, label: t('Path name'), source: e.name });
  return out;
}

/* ---------------- simulator ---------------- */
export type Bubble = { from: 'bot' | 'user' | 'sys'; text: string; buttons?: string[]; nodeId?: string; warn?: boolean; /** A warning about this contact's data, not about the flow. */ soft?: boolean; /** Explains why the flow took the path it did; shown under the conversation. */ route?: boolean };
export type Sim = {
  at: string | null; // node waiting for input
  bubbles: Bubble[];
  results: Record<string, { value: string; category: string }>;
  contact: Record<string, string>;
  groups: string[];
  visited: string[];
  ended: boolean;
  input: string;
  /** Where this run stopped: step id and the path taken out of it. Used to count the paths that were tried. */
  endKey?: string;
  /** How webhook steps answer in this run. 'real' behaves as the step is set up. */
  webhook?: 'real' | 'ok' | 'fail';
  /** Run straight through timed waits instead of stopping at them (scenario runs). */
  skipWaits?: boolean;
};

/** A fresh run, as the given sample contact when there is one. */
export const newSim = (as?: SampleContact): Sim => ({ at: null, bubbles: [], results: {}, contact: as ? { name: as.name, phone: as.phone, language: as.language, ...as.fields } : { name: 'Simulator', phone: '+91 98765 43210', language: 'English' }, groups: [], visited: [], ended: false, input: '' });

/** The value a piece of saved info has in this run, or undefined when it has none. */
function valueInRun(path: string, matched: boolean, sim: Sim, flow: Flow): string | undefined {
  const p = path.split('.');
  if (p[0] === 'contact') return sim.contact[p[1] === 'fields' ? p[2] : p[1]] ?? sim.contact[String(p[2] ?? p[1]).toLowerCase()];
  if (p[0] === 'results') { const r = sim.results[p[1]]; return !r ? undefined : matched ? r.category : p[2] ? `(sample ${p.slice(2).join(' ')})` : r.value; }
  if (path === 'input.text') return sim.input;
  if (path === 'flow.name') return flow.name;
  if (path === 'calendar.current_date') return new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return undefined;
}

/**
 * Fill a text for this run. Saved info with no value uses its fallback; with no fallback either it is listed in `empty`
 * and shown as `marker` (nothing by default, so an empty value never ends up saved as a word).
 */
export function fillText(s: string, sim: Sim, flow: Flow, marker = ''): { text: string; empty: string[] } {
  const empty: string[] = [];
  const text = parseSavedInfo(String(s ?? '')).map((part) => {
    if (typeof part === 'string') return legacyExpr(part, sim, flow);
    const value = valueInRun(part.path, part.mode === 'matched', sim, flow) || part.fallback;
    if (!value) empty.push(pathLabel(part.path));
    return value || marker;
  }).join('');
  return { text, empty: [...new Set(empty)] };
}
export const evalExpr = (s: string, sim: Sim, flow: Flow): string => fillText(s, sim, flow).text;

/** Forms the picker does not produce but old flows may contain, such as `@(contact.name)` and `@webhook.x`. */
function legacyExpr(s: string, sim: Sim, flow: Flow): string {
  return String(s ?? '').replace(/@(\(?[\w.]+\)?)/g, (m, path: string) => {
    const p = path.replace(/[()]/g, '').split('.');
    if (p[0] === 'contact') return p[1] === 'fields' ? sim.contact[p[2]] ?? m : sim.contact[p[1]] ?? (p.length === 1 ? sim.contact.name : m);
    if (p[0] === 'results') {
      const r = sim.results[p[1]];
      if (!r) return m;
      return p[2] === 'category' ? r.category : p[2] ? `(sample ${p[2]})` : r.value;
    }
    if (p[0] === 'input') return sim.input;
    if (p[0] === 'flow') return flow.name;
    if (p[0] === 'webhook') return p[1] ? `sample ${p[1]}` : '{…}';
    return m;
  });
}

export function matchRule(r: Rule, raw: string): boolean {
  const t = raw.trim().toLowerCase();
  const v = (r.value || '').trim().toLowerCase();
  const words = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const vals = v.split(/[\s,]+/).filter(Boolean);
  const num = parseFloat((t.match(/-?\d+(\.\d+)?/) || [''])[0]);
  switch (r.op) {
    case 'has_any_word': return vals.some((x) => words.includes(x));
    case 'has_multiple': return vals.length > 0 && words.every((w) => vals.includes(w)) && words.length > 0;
    case 'has_all_words': return vals.length > 0 && vals.every((x) => words.includes(x));
    case 'has_phrase': return !!v && t.includes(v);
    case 'has_only_phrase': return t === v;
    case 'has_beginning': return !!v && t.startsWith(v);
    case 'has_number': return !isNaN(num);
    case 'has_number_between': return !isNaN(num) && num >= +r.value && num <= +(r.value2 ?? r.value);
    case 'has_number_eq': return !isNaN(num) && num === +r.value;
    case 'has_phone': return /\+?\d[\d\s-]{8,}/.test(t);
    case 'has_email': return /\S+@\S+\.\S+/.test(t);
    case 'has_pattern': try { return new RegExp(r.value, 'i').test(raw); } catch { return false; }
    case 'has_media': return /^\[(image|audio|video|file)\]/.test(t);
    case 'has_audio': return t.startsWith('[audio]');
    case 'has_image': return t.startsWith('[image]');
    case 'has_video': return t.startsWith('[video]');
    case 'has_file': return t.startsWith('[file]');
    case 'has_location': return t.startsWith('[location]');
  }
  return false;
}

export const waitMinutes = (c: Record<string, any>) => (+c.days || 0) * 1440 + (+c.hours || 0) * 60 + (+c.minutes || 0);
/** "2 days", "1 hour 30 minutes". */
export function waitLength(c: Record<string, any>): string {
  const part = (n: number, one: string, many: string) => (n ? [n === 1 ? one : many] : []);
  const d = +c.days || 0, h = +c.hours || 0, m = +c.minutes || 0;
  return [...part(d, t('1 day'), t('{{n}} days', { n: d })), ...part(h, t('1 hour'), t('{{n}} hours', { n: h })), ...part(m, t('1 minute'), t('{{n}} minutes', { n: m }))].join(' ') || t('0 minutes');
}

/** One sentence on why a reply took the path it did, naming the reply and the rule that decided it. */
export function routeLine(n: FlowNode, reply: string, cat: string): string {
  const names = [...new Set(((n.config.rules || []) as Rule[]).map((r) => r.category).filter(Boolean))];
  if (!names.length) return t("Carried on with '{{reply}}': this step accepts any reply.", { reply });
  const list = names.length > 1 ? t('{{first}} or {{last}}', { first: names.slice(0, -1).join(', '), last: names[names.length - 1] }) : names[0];
  if (cat === 'Other') return t("Went to Other because '{{reply}}' did not match {{list}}.", { reply, list });
  const rule = ((n.config.rules || []) as Rule[]).find((r) => r.category === cat && matchRule(r, reply));
  const how = OPERATORS.find((o) => o.id === rule?.op)?.label?.toLowerCase() || t('the rule');
  return t("Went to {{cat}} because '{{reply}}' matched the rule '{{how}}{{value}}'.", { cat, reply, how, value: rule?.value ? ` ${rule.value}` : '' });
}

const byId = (f: Flow, id: string | null) => f.nodes.find((n) => n.id === id && n.ai?.kind !== 'removed');
const exitTo = (n: FlowNode, name: string) => (n.exits.find((e) => e.name === name) || n.exits[0])?.to ?? null;

function route(n: FlowNode, value: string, sim: Sim): string {
  const cat = ((n.config.rules || []) as Rule[]).find((r) => matchRule(r, value))?.category || 'Other';
  if (n.config.resultName) sim.results[n.config.resultName] = { value, category: cat };
  if (n.config.saveToContact && n.config.contactField) sim.contact[String(n.config.contactField).toLowerCase()] = value;
  return cat;
}

/** Run until the flow needs a reply or ends. Pass `reply` to answer the waiting step ('' + timeout=true for no response). */
export function stepSim(flow: Flow, prev: Sim, assets: Assets, reply?: string, timeout?: boolean): Sim {
  const sim: Sim = structuredClone(prev);
  let cur: string | null;
  if (sim.at) {
    const w = byId(flow, sim.at)!;
    if (w.type === 'wait_for_time') {
      sim.bubbles.push({ from: 'sys', text: t('Jumped ahead {{duration}}.', { duration: waitLength(w.config) }), nodeId: w.id, route: true });
      cur = exitTo(w, 'Completed');
      if (!cur) sim.endKey = `${w.id}:Completed`;
    } else if (timeout) {
      sim.bubbles.push({ from: 'sys', text: t('Went to “No Response” because there was no reply for {{timeout}}.', { timeout: w.config.timeout }), nodeId: w.id, route: true });
      cur = exitTo(w, 'No Response');
      if (!cur) sim.endKey = `${w.id}:No Response`;
    } else {
      sim.input = reply || '';
      sim.bubbles.push({ from: 'user', text: reply || '' });
      const cat = route(w, reply || '', sim);
      sim.bubbles.push({ from: 'sys', text: routeLine(w, reply || '', cat), nodeId: w.id, route: true });
      cur = exitTo(w, cat);
      if (!cur) { sim.endKey = `${w.id}:${cat}`; sim.bubbles.push({ from: 'sys', text: t('“{{cat}}” is not connected to anything, so the flow stops here.', { cat }), nodeId: w.id, warn: true }); }
    }
    sim.at = null;
  } else {
    cur = flow.startId;
    sim.bubbles.push({ from: 'sys', text: t('Started “{{name}}”', { name: flow.name }) });
  }
  let guard = 0;
  while (cur && guard++ < 200) {
    const n = byId(flow, cur);
    if (!n) break;
    sim.visited.push(n.id);
    const c = n.config;
    const say = (text: string, extra: Partial<Bubble> = {}) => sim.bubbles.push({ from: 'bot', text, nodeId: n.id, ...extra });
    const sys = (text: string, warn = false) => sim.bubbles.push({ from: 'sys', text, nodeId: n.id, warn });
    let out = n.exits[0]?.name;
    switch (n.type) {
      case 'send_msg':
      case 'send_interactive_msg': {
        const tpl = c.useTemplate ? assets.templates.find((t) => t.name === c.template) : null;
        const im = c.useSaved ? assets.interactives.find((t) => t.name === c.interactive) : null;
        if (c.useSaved && !im) { sys(t('No interactive message selected'), true); break; }
        const filled = fillText(tpl ? tpl.body.replace(/\{\{(\d+)\}\}/g, (_m: string, i: string) => c.templateVars?.[+i - 1] || tpl.samples[+i - 1] || `{{${i}}}`) : c.text || '', sim, flow, t('(empty)'));
        const text = im ? im.body : filled.text;
        const info = replyInfo(c, assets);
        const btns = tpl ? tpl.buttons.map((b) => (b.kind === 'quick' ? b.text : `↗ ${b.text}`)) : info.mode === 'location' ? [`📍 ${c.locLabel || 'Send location'}`] : info.mode === 'sheet' ? ((c.sheetCols || []) as string[]).map((col) => t('{{col}} (from sheet)', { col })) : info.options;
        if (tpl && tpl.status !== 'Approved') sys(t('Template “{{name}}” is {{status}}, so WhatsApp would not deliver this message.', { name: tpl.name, status: tpl.status.toLowerCase() }), true);
        const media = (c.attachments || []).length && !im && !tpl ? `📎 ${c.attachments[0].type.replace(' URL', '')}` : '';
        if (!text && !media) sys(t('Empty message skipped'), true);
        else say([text, media].filter(Boolean).join('\n'), btns.length ? { buttons: btns } : {});
        if (!im) for (const label of filled.empty) sim.bubbles.push({ from: 'sys', text: t('{{label}} is empty for this contact and has no fallback, so nothing is sent in its place.', { label }), nodeId: n.id, warn: true, soft: true });
        break;
      }
      case 'send_broadcast': sys(t('Message sent to staff: {{names}}', { names: (c.contacts || []).join(', ') || t('nobody') })); break;
      case 'wait_for_response':
        sim.at = n.id;
        return sim;
      case 'wait_for_time':
        if (!waitMinutes(c)) break;
        if (sim.skipWaits) { sys(t('Jumped ahead {{duration}}.', { duration: waitLength(c) })); break; }
        sys(t('Waits {{duration}} here.', { duration: waitLength(c) }));
        sim.at = n.id;
        return sim;
      case 'wait_for_result': sys(t('Waits for an external result (skipped in preview)')); break;
      case 'add_contact_groups': sim.groups = [...new Set([...sim.groups, ...(c.collections || [])])]; sys(t('Added to {{names}}', { names: (c.collections || []).join(', ') })); break;
      case 'remove_contact_groups': sim.groups = c.all ? [] : sim.groups.filter((g) => !(c.collections || []).includes(g)); sys(c.all ? t('Removed from all collections') : t('Removed from {{names}}', { names: (c.collections || []).join(', ') })); break;
      case 'set_contact_field': { const v = evalExpr(c.value, sim, flow); sim.contact[String(c.field).toLowerCase()] = v; sys(t('Contact {{field}} set to “{{value}}”', { field: c.field, value: v })); break; }
      case 'set_contact_fields': for (const r of c.rows || []) if (r.field) sim.contact[r.field] = evalExpr(r.value || '', sim, flow); sys(t('Contact fields updated')); break;
      case 'set_contact_profile': sys(`${c.action}${c.name ? `: ${evalExpr(c.name, sim, flow)}` : ''}`); out = 'Success'; break;
      case 'set_wa_group_field': sys(t('WhatsApp group {{field}} updated', { field: c.field })); break;
      case 'set_run_result': sim.results[c.name] = { value: evalExpr(c.value, sim, flow), category: c.category || '' }; sys(t('Saved @results.{{name}}', { name: c.name })); break;
      case 'set_run_results': for (const r of c.rows || []) if (r.name) sim.results[r.name] = { value: evalExpr(r.value || '', sim, flow), category: r.category || '' }; sys(t('Saved results')); break;
      case 'call_webhook': {
        let okJson = true;
        try { JSON.parse(c.body || '{}'); } catch { okJson = false; }
        const good = sim.webhook === 'ok' ? true : sim.webhook === 'fail' ? false : !!c.url && okJson;
        if (c.resultName) sim.results[c.resultName] = { value: good ? '200' : '400', category: good ? 'Success' : 'Failure' };
        sys(sim.webhook === 'ok' ? t('Webhook: pretended it worked.') : sim.webhook === 'fail' ? t('Webhook: pretended it failed.') : good ? t('Webhook {{method}} {{url}} → 200 (sample response)', { method: c.method, url: c.url }) : !c.url ? t('Webhook failed: no URL or function set') : t('Webhook failed: request body is not valid JSON'), !good);
        out = good ? 'Success' : 'Failure';
        break;
      }
      case 'link_google_sheet': { const read = c.action === 'Read a row'; const good = !!c.sheet && (read ? !!c.row : !!c.tab); if (read && c.resultName) sim.results[c.resultName] = { value: 'row', category: good ? 'Success' : 'Failure' }; sys(good ? (read ? t('Read the row “{{row}}” from “{{sheet}}”', { row: evalExpr(c.row, sim, flow), sheet: c.sheet }) : t('Wrote a row to “{{sheet}}” / {{tab}}: {{cells}}', { sheet: c.sheet, tab: c.tab, cells: Object.values(c.cells || {}).filter(Boolean).map((v) => evalExpr(String(v), sim, flow)).join(' | ') })) : t('Sheet step failed: it is not fully set up'), !good); out = good ? 'Success' : 'Failure'; break; }
      case 'open_ticket': sys(c.topic ? t('Ticket opened ({{topic}})', { topic: c.topic }) : t('Ticket opened (no topic)')); out = 'Success'; break;
      case 'enter_flow': sys(t('Runs the flow “{{flow}}”, then returns', { flow: c.flow || '?' })); out = 'Complete'; break;
      case 'start_session': sys(t('Starts {{who}} in “{{flow}}”', { who: (c.recipients || []).join(', ') || t('nobody'), flow: c.flow || '?' })); break;
      case 'split_by_random': out = (c.buckets || [])[Math.floor(Math.random() * (c.buckets || []).length)]; sys(t('Random: {{out}}', { out })); break;
      case 'split_by_groups': out = (c.collections || []).find((g: string) => sim.groups.includes(g)) || 'Other'; sys(t('Collection check: {{out}}', { out })); break;
      default: {
        if (DEFS[n.type].fn) {
          const good = !(DEFS[n.type].check?.(c) || []).length;
          sim.results[c.resultName || 'result'] = { value: good ? 'sample answer' : '', category: good ? 'Success' : 'Failure' };
          sys(good ? t('{{title}} ran (sample answer in preview)', { title: DEFS[n.type].title }) : t('{{title}} failed: a required value is missing', { title: DEFS[n.type].title }), !good);
          out = good ? 'Success' : 'Failure';
          break;
        }
        // remaining routers: expression, contact field, flow result, intent
        const operand = n.type === 'split_by_contact_field' ? sim.contact[String(c.field).toLowerCase()] ?? '' : n.type === 'split_by_run_result' ? sim.results[c.result]?.value ?? '' : evalExpr(c.operand || c.input || '@input.text', sim, flow);
        out = route(n, operand, sim);
        sys(`${DEFS[n.type].title}: “${operand}” → ${out}`);
      }
    }
    const next = exitTo(n, out);
    if (!next) sim.endKey = `${n.id}:${out}`;
    if (!next && isRouter(n.type)) sys(t('“{{out}}” is not connected, so the flow stops here.', { out }), true);
    cur = next;
  }
  if (guard >= 200) sim.bubbles.push({ from: 'sys', text: t('Stopped: this flow loops without waiting for a reply.'), warn: true });
  sim.ended = true;
  sim.bubbles.push({ from: 'sys', text: t('Flow ended') });
  return sim;
}

/* ---------------- reachability ---------------- */
export function reachable(flow: Flow): Set<string> {
  const seen = new Set<string>();
  const stack = flow.startId ? [flow.startId] : [];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const e of flow.nodes.find((n) => n.id === id)?.exits || []) if (e.to) stack.push(e.to);
  }
  return seen;
}

/* ---------------- layout ---------------- */
export function layout(flow: Flow): Record<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'TB', nodesep: 60, ranksep: 70 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of flow.nodes) g.setNode(n.id, { width: 260, height: 110 + (n.exits.length > 1 ? 30 : 0) });
  for (const n of flow.nodes) for (const e of n.exits) if (e.to && g.hasNode(e.to)) g.setEdge(n.id, e.to);
  dagre.layout(g);
  const out: Record<string, { x: number; y: number }> = {};
  for (const n of flow.nodes) {
    const p = g.node(n.id);
    out[n.id] = { x: Math.round(p.x - 130), y: Math.round(p.y - 55) };
  }
  return out;
}

/* ---------------- plain-language summary (for handover) ---------------- */
export function explain(flow: Flow): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string | null, depth: number) => {
    const n = flow.nodes.find((x) => x.id === id);
    if (!n) return;
    const pad = '  '.repeat(depth);
    if (seen.has(n.id)) { lines.push(`${pad}${t('↩ back to “{{title}}: {{summary}}”', { title: DEFS[n.type].title, summary: DEFS[n.type].summary(n.config).slice(0, 40) })}`); return; }
    seen.add(n.id);
    lines.push(`${pad}• ${DEFS[n.type].title}: ${DEFS[n.type].summary(n.config)}`);
    if (n.exits.length === 1) walk(n.exits[0].to, depth);
    else for (const e of n.exits) { lines.push(`${pad}  ${e.to ? t('If {{name}}:', { name: e.name }) : t('If {{name}}: flow ends', { name: e.name })}`); walk(e.to, depth + 2); }
  };
  walk(flow.startId, 0);
  return lines;
}
