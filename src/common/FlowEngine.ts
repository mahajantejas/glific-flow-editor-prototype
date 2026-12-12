// Simulator, validation, auto-layout, plain-language summary, mock analytics and Glific JSON export.
import dagre from '@dagrejs/dagre';
import { t } from 'i18next';
import type { Flow, FlowNode } from './FlowModel';
import { DEFS, FUNCTIONS, isRouter, listSections, OPERATORS, replyInfo, replyMode, type Rule } from './StepRegistry';
import type { Assets } from '../api/types';

/* ---------------- shared helpers ---------------- */
/** Translations whose default-language text has changed since they were written. */
export function staleKeys(flow: Flow, lang: string, nodeId?: string): string[] {
  const tr = flow.i18n[lang] || {};
  const was = flow.i18nSrc?.[lang] || {};
  const out: string[] = [];
  for (const n of flow.nodes) if (!nodeId || n.id === nodeId) for (const t of translatables(n)) if (tr[t.key] && was[t.key] !== undefined && was[t.key] !== t.source) out.push(t.key);
  return out;
}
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
export type Bubble = { from: 'bot' | 'user' | 'sys'; text: string; buttons?: string[]; nodeId?: string; warn?: boolean };
export type Sim = {
  at: string | null; // node waiting for input
  bubbles: Bubble[];
  results: Record<string, { value: string; category: string }>;
  contact: Record<string, string>;
  groups: string[];
  visited: string[];
  ended: boolean;
  input: string;
};

export const newSim = (): Sim => ({ at: null, bubbles: [], results: {}, contact: { name: 'Simulator', phone: '+91 98765 43210', language: 'English' }, groups: [], visited: [], ended: false, input: '' });

export function evalExpr(s: string, sim: Sim, flow: Flow): string {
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

const byId = (f: Flow, id: string | null) => f.nodes.find((n) => n.id === id && n.ai?.kind !== 'removed');
const exitTo = (n: FlowNode, name: string) => (n.exits.find((e) => e.name === name) || n.exits[0])?.to ?? null;

function route(n: FlowNode, value: string, sim: Sim): string {
  const hit = ((n.config.rules || []) as Rule[]).find((r) => matchRule(r, value));
  const cat = hit?.category || 'Other';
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
    if (timeout) {
      sim.bubbles.push({ from: 'sys', text: t('No reply for {{timeout}}. Taking “No Response”.', { timeout: w.config.timeout }) });
      cur = exitTo(w, 'No Response');
    } else {
      sim.input = reply || '';
      sim.bubbles.push({ from: 'user', text: reply || '' });
      const cat = route(w, reply || '', sim);
      sim.bubbles.push({ from: 'sys', text: w.config.resultName ? t('Matched “{{cat}}” · saved @results.{{name}}', { cat, name: w.config.resultName }) : t('Matched “{{cat}}”', { cat }), nodeId: w.id });
      cur = exitTo(w, cat);
      if (!cur) sim.bubbles.push({ from: 'sys', text: t('“{{cat}}” is not connected to anything, so the flow stops here.', { cat }), nodeId: w.id, warn: true });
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
        const text = im ? im.body : evalExpr(tpl ? tpl.body.replace(/\{\{(\d+)\}\}/g, (_m: string, i: string) => c.templateVars?.[+i - 1] || tpl.samples[+i - 1] || `{{${i}}}`) : c.text || '', sim, flow);
        const info = replyInfo(c, assets);
        const btns = tpl ? tpl.buttons.map((b) => (b.kind === 'quick' ? b.text : `↗ ${b.text}`)) : info.mode === 'location' ? [`📍 ${c.locLabel || 'Send location'}`] : info.mode === 'sheet' ? ((c.sheetCols || []) as string[]).map((col) => t('{{col}} (from sheet)', { col })) : info.options;
        if (tpl && tpl.status !== 'Approved') sys(t('Template “{{name}}” is {{status}}, so WhatsApp would not deliver this message.', { name: tpl.name, status: tpl.status.toLowerCase() }), true);
        const media = (c.attachments || []).length && !im && !tpl ? `📎 ${c.attachments[0].type.replace(' URL', '')}` : '';
        if (!text && !media) sys(t('Empty message skipped'), true);
        else say([text, media].filter(Boolean).join('\n'), btns.length ? { buttons: btns } : {});
        if (/@(contact|results)\.[\w.]+/.test(text)) sys(t('A variable in this message had no value, so the contact would see it raw.'), true);
        break;
      }
      case 'send_broadcast': sys(t('Message sent to staff: {{names}}', { names: (c.contacts || []).join(', ') || t('nobody') })); break;
      case 'wait_for_response':
        sim.at = n.id;
        return sim;
      case 'wait_for_time': sys(t('Waits {{days}}d {{hours}}h {{minutes}}m (skipped in preview)', { days: c.days || 0, hours: c.hours || 0, minutes: c.minutes || 0 })); break;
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
        const good = !!c.url && okJson;
        if (c.resultName) sim.results[c.resultName] = { value: good ? '200' : '400', category: good ? 'Success' : 'Failure' };
        sys(good ? t('Webhook {{method}} {{url}} → 200 (sample response)', { method: c.method, url: c.url }) : !c.url ? t('Webhook failed: no URL or function set') : t('Webhook failed: request body is not valid JSON'), !good);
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
    if (!next && isRouter(n.type)) sys(t('“{{out}}” is not connected, so the flow stops here.', { out }), true);
    cur = next;
  }
  if (guard >= 200) sim.bubbles.push({ from: 'sys', text: t('Stopped: this flow loops without waiting for a reply.'), warn: true });
  sim.ended = true;
  sim.bubbles.push({ from: 'sys', text: t('Flow ended') });
  return sim;
}

/* ---------------- validation ---------------- */
export type Issue = { id: string; level: 'error' | 'warning'; nodeId?: string; text: string; fix?: string };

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

export function validate(flow: Flow, lang: string): Issue[] {
  const out: Issue[] = [];
  const add = (level: Issue['level'], nodeId: string | undefined, text: string, fix?: string) => out.push({ id: `${nodeId}-${out.length}`, level, nodeId, text, fix });
  if (!flow.nodes.length) add('error', undefined, t('This flow has no steps yet.'));
  const first = flow.nodes.find((n) => n.id === flow.startId);
  if (first && !['send_msg', 'send_interactive_msg'].includes(first.type)) add('warning', first.id, t('The flow does not start by sending a message. Contacts get nothing right after they join.'));
  const seen = reachable(flow);
  for (const n of flow.nodes) {
    const d = DEFS[n.type];
    for (const p of d.check?.(n.config) || []) add('error', n.id, `${d.title}: ${p}`);
    if (!seen.has(n.id)) add('warning', n.id, t('{{title}} is not connected to the flow, so nobody will reach it.', { title: d.title }));
    if (isRouter(n.type)) {
      for (const e of n.exits) if (!e.to) add(e.name === 'Other' ? 'warning' : 'error', n.id, t('{{title}}: the “{{name}}” path leads nowhere.', { title: d.title, name: e.name }), e.name === 'Other' ? 'other' : undefined);
      const rules = (n.config.rules || []) as Rule[];
      for (const r of rules) {
        const v = (r.value || '').trim().toLowerCase();
        if (r.op === 'has_any_word' && ['yes', 'no'].includes(v)) add('warning', n.id, t('{{title}}: only “{{v}}” is accepted. Replies such as “{{short}}” or “{{alt}}” will fall into Other.', { title: d.title, v, short: v[0], alt: v === 'yes' ? 'haan' : 'nahi' }), 'synonyms');
        if (OPERATORS.find((o) => o.id === r.op)?.args && !v) add('error', n.id, t('{{title}}: a rule has no value.', { title: d.title }));
      }
    }
  }
  if (lang !== 'base') {
    const tr = flow.i18n[lang] || {};
    for (const n of flow.nodes) {
      const missing = translatables(n).filter((t) => !tr[t.key]).length;
      if (missing) add('warning', n.id, missing > 1 ? t('{{title}}: {{n}} items not translated to {{language}}.', { title: DEFS[n.type].title, n: missing, language: lang }) : t('{{title}}: {{n}} item not translated to {{language}}.', { title: DEFS[n.type].title, n: missing, language: lang }), 'translate');
    }
  }
  return out;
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

/* ---------------- export to Glific / RapidPro flow JSON ---------------- */
const uuid = () => crypto.randomUUID();
const secs = (t: string) => { const [n, u] = (t || '5 minutes').split(' '); return +n * ({ minute: 60, hour: 3600, day: 86400, week: 604800 } as any)[(u || 'minute').replace(/s$/, '')] || 300; };

export function toGlific(flow: Flow, assets: Assets) {
  const ids: Record<string, string> = Object.fromEntries(flow.nodes.map((n) => [n.id, uuid()]));
  const ui: Record<string, any> = {};
  const localization: Record<string, any> = {};
  const nodes = flow.nodes.filter((n) => n.ai?.kind !== 'removed').map((n) => {
    const c = n.config;
    const d = DEFS[n.type];
    const actionId = uuid();
    const exits = n.exits.map((e) => ({ uuid: uuid(), destination_uuid: e.to ? ids[e.to] : null, _name: e.name }));
    const categories = exits.map((e) => ({ uuid: uuid(), name: e._name, exit_uuid: e.uuid }));
    const cat = (name: string) => categories.find((x) => x.name === name)?.uuid;
    const cases = ((c.rules || []) as Rule[]).map((r) => ({ uuid: uuid(), type: r.op, arguments: [r.value, r.value2].filter((x) => x !== undefined && x !== ''), category_uuid: cat(r.category), _id: r.id }));
    const sw = (operand: string, extra: any = {}, cs: any[] = cases) => ({ type: 'switch', operand, cases: cs.map(({ _id, ...k }) => k), categories, default_category_uuid: cat('Other') || categories[categories.length - 1]?.uuid, ...(c.resultName ? { result_name: c.resultName } : {}), ...extra });
    const okCase = (type: string, args: string[]) => [{ uuid: uuid(), type, arguments: args, category_uuid: categories[0]?.uuid }];
    const names = (a: string[]) => (a || []).map((name) => ({ uuid: uuid(), name }));
    let actions: any[] = [];
    let router: any;
    let uiType = 'execute_actions';
    const A = (o: any) => (actions = [{ uuid: actionId, type: d.glific, ...o }]);
    switch (n.type) {
      case 'send_msg':
      case 'send_interactive_msg': {
        const t = c.useTemplate ? assets.templates.find((x) => x.name === c.template) : null;
        const im = c.useSaved ? assets.interactives.find((x) => x.name === c.interactive) : null;
        const m = t || c.useSaved ? 'none' : replyMode(c);
        const inline = (body: any, extra: any = {}) => (actions = [{ uuid: actionId, type: 'send_interactive_msg', name: `inline_${n.id}`, text: JSON.stringify(body), labels: [], attachment_url: c.attachments?.[0]?.url || '', attachment_type: '', ...extra }]);
        const opt = (title: string, description?: string) => ({ type: 'text', title, ...(description ? { description } : {}) });
        if (c.useSaved) actions = [{ uuid: actionId, type: 'send_interactive_msg', id: assets.interactives.indexOf(im!) + 1, name: c.interactive, text: JSON.stringify(im ? { type: im.kind === 'List' ? 'list' : 'quick_reply', content: { type: 'text', text: im.body }, options: im.options.map((title) => opt(title)) } : {}), labels: [], attachment_url: '', attachment_type: '' }];
        else if (m === 'location') inline({ type: 'location_request_message', body: { type: 'text', text: c.text }, action: { name: 'send_location', label: c.locLabel || 'Send location' } });
        else if (m === 'list') inline({ type: 'list', title: c.header || c.listTitle, body: c.text, ...(c.footer ? { footer: c.footer } : {}), globalButtons: [{ type: 'text', title: c.listTitle }], items: listSections(c).map((sec) => ({ title: sec.title || c.listTitle, options: sec.rows.filter((r) => r.title).map((r) => opt(r.title, r.desc)) })) });
        else if (m === 'quick') inline({ type: 'quick_reply', content: { type: 'text', ...(c.header ? { header: c.header } : {}), text: c.text, ...(c.footer ? { caption: c.footer } : {}) }, options: ((c.buttons || []) as string[]).filter(Boolean).map((title) => opt(title)) });
        else if (m === 'sheet') {
          const cols: string[] = c.sheetCols || [];
          const v = (col: string) => `@results.${c.sheetResult || 'options'}.${col}`;
          inline(c.sheetShow === 'list' ? { type: 'list', title: c.listTitle, body: c.text, globalButtons: [{ type: 'text', title: c.listTitle }], items: [{ title: c.listTitle, options: cols.map((col) => opt(v(col))) }] } : { type: 'quick_reply', content: { type: 'text', text: c.text }, options: cols.map((col) => opt(v(col))) },
            { isChecked: true, paramsCount: String(cols.length), params: cols.map(v), sheet: { name: c.sheet, tab: c.sheetTab, row: c.sheetRow, result_name: c.sheetResult || 'options' } });
        } else actions = [{ uuid: actionId, type: 'send_msg', text: c.text || '', attachments: (c.attachments || []).map((a: any) => `${a.type.split(' ')[0].toLowerCase()}:${a.url}`), quick_replies: [], labels: [], ...(t ? { templating: { uuid: uuid(), template: { uuid: uuid(), name: t.name }, variables: c.templateVars || [] } } : {}) }];
        break;
      }
      case 'send_broadcast': A({ text: c.text || '', contacts: names(c.contacts), groups: [], attachments: [], ...(c.template ? { templating: { uuid: uuid(), template: { uuid: uuid(), name: c.template }, variables: [] } } : {}) }); break;
      case 'add_contact_groups': A({ groups: names(c.collections) }); break;
      case 'remove_contact_groups': A({ groups: names(c.collections), all_groups: !!c.all }); break;
      case 'set_contact_field':
        if (c.field === 'Name') actions = [{ uuid: actionId, type: 'set_contact_name', name: c.value }];
        else if (c.field === 'Language') actions = [{ uuid: actionId, type: 'set_contact_language', language: c.value }];
        else if (c.field === 'Channel') actions = [{ uuid: actionId, type: 'set_contact_channel', channel: { uuid: uuid(), name: c.value } }];
        else A({ field: { key: c.field, name: c.field }, value: c.value });
        break;
      case 'set_contact_fields': A({ fields: (c.rows || []).filter((r: any) => r.field).map((r: any) => ({ field: { key: r.field, name: r.field }, value: r.value || '' })) }); break;
      case 'set_wa_group_field': A({ field: { key: c.field, name: c.field }, value: c.value }); break;
      case 'set_run_result': A({ name: c.name, value: c.value, category: c.category }); break;
      case 'set_run_results': A({ results: (c.rows || []).filter((r: any) => r.name) }); break;
      case 'start_session': A({ flow: { uuid: uuid(), name: c.flow }, contacts: [], groups: names(c.recipients), create_contact: false, exclusions: { in_a_flow: !!c.skip } }); break;
      case 'wait_for_response': uiType = n.type; router = sw('@input.text', { wait: { type: 'msg', ...(c.timeoutOn ? { timeout: { seconds: secs(c.timeout), category_uuid: cat('No Response') } } : {}) } }); break;
      case 'wait_for_time': case 'wait_for_result': uiType = n.type; A({ delay: String((+c.days || 0) * 86400 + (+c.hours || 0) * 3600 + (+c.minutes || 0) * 60) }); router = sw('@input.text', {}, []); break;
      case 'set_contact_profile': uiType = n.type; A({ profile_type: c.action, value: c.action === 'Create Profile' ? { name: c.name, type: c.ptype } : c.name, result_name: 'profile' }); router = sw('@results.profile', {}, okCase('has_category', ['Success'])); break;
      case 'call_webhook': uiType = 'split_by_webhook'; A({ method: c.method, url: c.url, headers: Object.fromEntries((c.headers || []).map((h: any) => [h.k, h.v])), body: c.body, result_name: c.resultName }); router = sw('@webhook.status', {}, okCase('has_number_between', ['200', '299'])); break;
      case 'link_google_sheet': { uiType = n.type; const sh = assets.sheets.find((x) => x.name === c.sheet); const cols = sh?.tabs.find((t) => t.name === c.tab)?.columns || []; A({ action_type: c.action === 'Read a row' ? 'READ' : 'WRITE', name: c.sheet, url: sh?.url || '', sheet_id: sh ? assets.sheets.indexOf(sh) + 1 : 0, ...(c.action === 'Read a row' ? { row: c.row } : { row_data: cols.map((k) => c.cells?.[k] || ''), range: `${c.tab}!${c.mode === 'Overwrite starting at a cell' ? c.cell || 'A1' : 'A:A'}` }), result_name: c.resultName || 'sheet' }); router = sw(`@results.${c.resultName || 'sheet'}`, {}, okCase('has_category', ['Success'])); break; }
      case 'open_ticket': uiType = 'split_by_ticket'; A({ topic: { uuid: uuid(), name: c.topic }, body: c.body, assignee: c.assignee ? { name: c.assignee } : null, result_name: 'ticket' }); router = sw('@results.ticket', {}, okCase('has_category', ['Success'])); break;
      case 'enter_flow': uiType = 'split_by_subflow'; A({ flow: { uuid: uuid(), name: c.flow } }); router = sw('@child.run.status', {}, [{ uuid: uuid(), type: 'has_only_text', arguments: ['completed'], category_uuid: cat('Complete') }, { uuid: uuid(), type: 'has_only_text', arguments: ['expired'], category_uuid: cat('Expired') }]); break;
      case 'split_by_intent': uiType = n.type; actions = [{ uuid: actionId, type: 'call_classifier', classifier: { uuid: uuid(), name: c.classifier }, input: c.input, result_name: '_intent' }]; router = sw('@results._intent', {}, cases.map((k) => ({ ...k, type: 'has_top_intent' }))); break;
      case 'split_by_expression': uiType = n.type; router = sw(c.operand); break;
      case 'split_by_contact_field': uiType = n.type; router = sw(`@contact.${['Name', 'Channel', 'Language'].includes(c.field) ? c.field.toLowerCase() : `fields.${c.field}`}`); break;
      case 'split_by_run_result': uiType = n.type; router = sw(`@results.${c.result}`); break;
      case 'split_by_random': uiType = n.type; router = { type: 'random', categories, ...(c.resultName ? { result_name: c.resultName } : {}) }; break;
      default:
        if (d.fn) { uiType = 'split_by_webhook'; const f = FUNCTIONS.find((x) => x.fn === d.fn)!; A({ method: 'FUNCTION', url: d.fn, headers: { Accept: 'application/json' }, body: JSON.stringify(Object.fromEntries(f.params.map((p) => [p.key, c[`p_${p.key}`]]))), result_name: c.resultName }); router = sw('@webhook.status', {}, okCase('has_number_between', ['200', '299'])); }
        break;
      case 'split_by_groups': uiType = n.type; router = sw('@contact.groups', {}, (c.collections || []).map((g: string) => ({ uuid: uuid(), type: 'has_group', arguments: [g, g], category_uuid: cat(g) }))); break;
    }
    ui[ids[n.id]] = { type: uiType, position: { left: n.x, top: n.y } };
    for (const [lang, tr] of Object.entries(flow.i18n)) {
      const L = (localization[lang.slice(0, 2).toLowerCase()] ||= {});
      if (tr[`${n.id}.text`]) L[actionId] = { text: [tr[`${n.id}.text`]] };
      for (const k of cases) if (tr[`${n.id}.arg.${k._id}`]) L[k.uuid] = { arguments: [tr[`${n.id}.arg.${k._id}`]] };
      for (const k of categories) if (tr[`${n.id}.cat.${k.name}`]) L[k.uuid] = { name: [tr[`${n.id}.cat.${k.name}`]] };
    }
    return { uuid: ids[n.id], actions, ...(router ? { router } : {}), exits: exits.map(({ _name, ...e }) => e) };
  });
  // start node first, as the engine treats the first node as the entry point
  nodes.sort((a, b) => (a.uuid === ids[flow.startId || ''] ? -1 : b.uuid === ids[flow.startId || ''] ? 1 : 0));
  return {
    uuid: uuid(), name: flow.name, type: 'messaging', language: 'base', revision: 1, spec_version: '13.2.0', expire_after_minutes: 10080,
    nodes, localization,
    _ui: { nodes: ui, stickies: Object.fromEntries(flow.stickies.map((s) => [uuid(), { position: { left: s.x, top: s.y }, title: s.title, body: s.body, color: s.color }])) },
  };
}
