// Converts between Glific flow JSON (the format flows are stored and exchanged in) and the editor's working model.
// fromGlific reads a flow file; toGlific writes one. The big difference between the two: Glific lets one node
// hold several actions, the editor has one action per step, so a stacked node becomes a short chain of steps.
// Ids from the file are kept on each step (`glific`), so loading and saving a flow leaves its ids unchanged.
import { makeNode, syncExits, type Flow, type FlowNode } from '../common/FlowModel';
import { ATTACHMENT_TYPES, DEFS, DURATIONS, FUNCTIONS, listSections, OPERATORS, replyMode, type Rule } from '../common/StepRegistry';
import type { Assets, GlificDefinition, GlificFlowFile, GlificNode, Interactive } from '../api/types';
import { t } from 'i18next';

export type ImportReport = {
  name: string;
  glificNodes: number;
  steps: number;
  splitNodes: number; // Glific nodes that held more than one action
  byType: Record<string, number>;
  languages: string[];
  skippedLanguages: string[];
  notes: string[]; // things that were converted or could not be carried over
};
export type Imported = { flow: Flow; assets: Partial<Assets>; report: ImportReport };

/** The canvas is roomier than Glific's: positions are scaled up on the way in and back down on the way out. */
const SCALE_X = 1.45;
const SCALE_Y = 1.5;
const r2 = (v: number) => Math.round(v * 100) / 100;

function hash32(text: string, seed: number) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 2654435761) >>> 0;
  h ^= h >>> 15;
  return (Math.imul(h, 2246822507) >>> 0).toString(16).padStart(8, '0');
}
/** A uuid worked out from a name, so the same step always gets the same id without having to store it. */
export function stableUuid(name: string) {
  const x = hash32(name, 1) + hash32(name, 2) + hash32(name, 3) + hash32(name, 4);
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-8${x.slice(17, 20)}-${x.slice(20, 32)}`;
}
/** Fingerprint of what a node does, to tell whether it was changed outside this editor. */
const nodeHash = (g: { actions?: any[]; router?: any }) => hash32(JSON.stringify([g.actions || [], g.router ?? null]), 7);

const LANG: Record<string, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi', pa: 'Punjabi', bn: 'Bengali', te: 'Telugu', kn: 'Kannada' };
const OP_ALIAS: Record<string, string> = { has_only_text: 'has_only_phrase', has_category: 'has_only_phrase', has_text: 'has_pattern', has_intent: 'has_any_word', has_top_intent: 'has_any_word', has_group: 'has_only_phrase' };
const PAIRED = ['call_webhook', 'link_google_sheet', 'open_ticket', 'enter_flow', 'set_contact_profile', 'wait_for_time', 'wait_for_result', 'call_classifier'];

/** The flows inside an export file, whatever wrapper it uses. */
const languageCode = (name: string) => Object.entries(LANG).find(([, n]) => n === name)?.[0] || name.slice(0, 2).toLowerCase();

export function flowsIn(raw: any): { name: string; nodes: number; def: any; keywords: string[] }[] {
  const list: any[] = Array.isArray(raw?.flows) ? raw.flows : raw?.nodes || raw?.definition ? [raw] : [];
  return list.map((f) => ({ def: f.definition || f, keywords: f.keywords || [] })).filter((f) => Array.isArray(f.def?.nodes)).map((f) => ({ ...f, name: f.def.name || 'Imported flow', nodes: f.def.nodes.length }));
}

const duration = (seconds: number) => {
  const all = DURATIONS.filter((d) => d !== 'expression').map((d) => { const [n, u] = d.split(' '); return [d, +n * ({ minute: 60, hour: 3600, day: 86400, week: 604800 } as any)[u.replace(/s$/, '')]] as const; });
  return all.reduce((best, x) => (Math.abs(x[1] - seconds) < Math.abs(best[1] - seconds) ? x : best))[0];
};
const names = (a: any[]) => (a || []).map((x) => x?.name).filter(Boolean) as string[];
const parse = (s: any) => { try { return typeof s === 'string' ? JSON.parse(s) : s || {}; } catch { return null; } };

export function fromGlific(raw: GlificFlowFile | any, index: number, base: Assets): Imported {
  const { def, keywords, name } = flowsIn(raw)[index];
  const notes = new Set<string>();
  const used = new Set<string>();
  const id = () => { let s = ''; do s = Math.random().toString(16).slice(2, 8); while (used.has(s)); used.add(s); return s; };
  const add: Required<Pick<Assets, 'collections' | 'contactFields' | 'flows' | 'templates' | 'interactives' | 'sheets' | 'topics' | 'classifiers' | 'staff' | 'recipients' | 'waGroupFields'>> = {
    collections: [...base.collections], contactFields: [...base.contactFields], flows: [...base.flows], templates: [...base.templates], interactives: [...base.interactives],
    sheets: [...base.sheets], topics: [...base.topics], classifiers: [...base.classifiers], staff: [...base.staff], recipients: [...base.recipients], waGroupFields: [...base.waGroupFields],
  };
  const have = (list: string[], v?: string) => { if (v && !list.includes(v)) list.push(v); return v || ''; };
  const ui = def._ui?.nodes || {};
  const editor = def._ui?.editor?.v === 1 ? def._ui.editor : null;
  const stash: Record<string, any> = editor?.steps || {};
  const first: Record<string, string> = {}; // glific node uuid -> first step id
  const pending: { step: FlowNode; exits: any[]; router?: any; kept?: boolean }[] = [];
  const i18nSrc: { uuid: string; key: () => string; field: 'text' | 'arguments' | 'name' }[] = [];
  const steps: FlowNode[] = [];
  let splitNodes = 0;

  const mk = (type: string, config: Record<string, any>, x: number, y: number) => {
    const n = makeNode(type, x, y, config);
    n.id = id();
    steps.push(n);
    return n;
  };
  let caseIds: Record<string, string> = {};
  const rulesOf = (r: any, stepKey: () => string): Rule[] => (r?.cases || []).map((k: any) => {
    const cat = (r.categories || []).find((c: any) => c.uuid === k.category_uuid)?.name?.trim() || 'Other';
    let op = k.type;
    if (!OPERATORS.find((o) => o.id === op)) {
      const to = OP_ALIAS[op] || 'has_phrase';
      notes.add(t('Condition “{{op}}” is not in the prototype’s list, shown as “{{plain}}”.', { op, plain: OPERATORS.find((o) => o.id === to)!.plain }));
      op = to;
    }
    const rule: Rule = { id: id(), op, value: k.type === 'has_text' ? '.+' : String(k.arguments?.[0] ?? ''), category: cat };
    if (k.arguments?.[1] !== undefined && OPERATORS.find((o) => o.id === op)?.args === 2) rule.value2 = String(k.arguments[1]);
    i18nSrc.push({ uuid: k.uuid, key: () => `${stepKey()}.arg.${rule.id}`, field: 'arguments' });
    if (k.uuid) caseIds[rule.id] = k.uuid;
    return rule;
  });
  const interactive = (a: any): string => {
    const j = parse(a.text) || {};
    const kind: Interactive['kind'] = j.type === 'list' || j.items ? 'List' : 'Quick reply';
    const options: string[] = j.items ? j.items.flatMap((s: any) => (s.options || []).map((o: any) => o.title)) : (j.options || []).map((o: any) => o.title);
    const body = j.body?.text || (typeof j.body === 'string' ? j.body : '') || j.content?.text || j.content?.caption || '';
    const label = a.name || j.content?.header || j.title || `Interactive message ${add.interactives.length + 1}`;
    if (j.type === 'location_request_message') notes.add(t('A location-request interactive message was imported as a saved interactive message.'));
    if (kind === 'List' && options.length > 10) notes.add(t('List “{{label}}” has {{n}} rows; WhatsApp allows 10.', { label, n: options.length }));
    const hit = add.interactives.find((i) => i.name === label);
    if (hit) Object.assign(hit, { kind, body, options });
    else add.interactives.push({ name: label, kind, body, options });
    return label;
  };

  /** One Glific action -> one prototype step (or null when there is no equivalent). */
  const actionStep = (a: any, x: number, y: number): FlowNode | null => {
    const text = (n: FlowNode) => { i18nSrc.push({ uuid: a.uuid, key: () => `${n.id}.text`, field: 'text' }); return n; };
    switch (a.type) {
      case 'send_msg': {
        const tpl = a.templating?.template?.name;
        if (tpl && !add.templates.find((x) => x.name === tpl)) add.templates.push({ name: tpl, category: 'Utility', language: 'English', status: 'Approved', body: a.text || '(template text is not part of the flow export)', buttons: [], samples: [], langs: [] });
        const attachments = (a.attachments || []).map((s: string) => { const i = s.indexOf(':'); const kind = s.slice(0, i).toLowerCase(); return { type: ATTACHMENT_TYPES.find((T) => T.toLowerCase().startsWith(kind === 'document' || kind === 'application' ? 'pdf' : kind)) || 'Expression', url: s.slice(i + 1) }; });
        if ((a.quick_replies || []).length) notes.add(t('Legacy quick replies on a message were dropped (Glific uses interactive messages instead).'));
        return text(mk('send_msg', { text: a.text || '', attachments, useTemplate: !!tpl, template: tpl || '', templateVars: a.templating?.variables || [] }, x, y));
      }
      case 'send_interactive_msg': return mk('send_interactive_msg', { interactive: interactive(a), useSaved: true, imported: true }, x, y);
      case 'send_broadcast': return text(mk('send_broadcast', { text: a.text || '', contacts: names(a.contacts).map((n) => have(add.staff, n)), template: a.templating?.template?.name || '' }, x, y));
      case 'add_contact_groups': return mk('add_contact_groups', { collections: names(a.groups).map((g) => have(add.collections, g)) }, x, y);
      case 'remove_contact_groups': return mk('remove_contact_groups', { collections: names(a.groups).map((g) => have(add.collections, g)), all: !!a.all_groups }, x, y);
      case 'set_contact_name': return mk('set_contact_field', { field: 'Name', value: a.name || '' }, x, y);
      case 'set_contact_language': return mk('set_contact_field', { field: 'Language', value: a.language || '' }, x, y);
      case 'set_contact_channel': return mk('set_contact_field', { field: 'Channel', value: a.channel?.name || '' }, x, y);
      case 'set_contact_field': return mk('set_contact_field', { field: have(add.contactFields, a.field?.key || a.field?.name), value: a.value ?? '' }, x, y);
      case 'set_contact_fields': return mk('set_contact_fields', { rows: (a.fields || []).map((f: any) => ({ field: have(add.contactFields, f.field?.key || f.field?.name), value: f.value ?? '' })) }, x, y);
      case 'set_wa_group_field': return mk('set_wa_group_field', { field: have(add.waGroupFields, a.field?.key || a.field?.name), value: a.value ?? '' }, x, y);
      case 'set_run_result': return mk('set_run_result', { name: a.name || '', value: a.value ?? '', category: a.category || '' }, x, y);
      case 'set_run_results': return mk('set_run_results', { rows: a.results || [{}] }, x, y);
      case 'start_session': return mk('start_session', { flow: have(add.flows, a.flow?.name), recipients: [...names(a.groups), ...names(a.contacts)].map((g) => have(add.recipients, g)), skip: !!a.exclusions?.in_a_flow }, x, y);
      case 'enter_flow': return mk('enter_flow', { flow: have(add.flows, a.flow?.name) }, x, y);
      case 'call_webhook': {
        const fn = a.method === 'FUNCTION' ? FUNCTIONS.find((f) => f.fn === a.url) : null;
        if (fn) {
          const body = parse(a.body);
          if (!body) notes.add(t('The body of a “{{title}}” step is not valid JSON, so its fields could not be filled in.', { title: fn.title }));
          const extra = Object.keys(body || {}).filter((k) => !fn.params.find((p) => p.key === k));
          if (extra.length) notes.add(t('“{{title}}” has fields the prototype does not show: {{fields}}.', { title: fn.title, fields: extra.join(', ') }));
          return mk(`fn_${fn.fn}`, { ...Object.fromEntries(fn.params.filter((p) => body && body[p.key] !== undefined).map((p) => [`p_${p.key}`, String(body[p.key])])), resultName: a.result_name || 'webhook' }, x, y);
        }
        if (a.method === 'FUNCTION') notes.add(t('Function “{{url}}” has no dedicated step yet, imported as a generic webhook.', { url: a.url }));
        return mk('call_webhook', { method: a.method || 'POST', url: a.url || '', resultName: a.result_name || 'webhook', headers: Object.entries(a.headers || {}).map(([k, v]) => ({ k, v })), body: a.body || '' }, x, y);
      }
      case 'link_google_sheet': {
        const write = a.action_type === 'WRITE';
        const cols = (a.row_data || []).map((_: any, i: number) => `Column ${String.fromCharCode(65 + (i % 26))}`);
        const tab = String(a.range || '').split('!')[0] || 'Sheet1';
        const sheetName = a.name || 'Imported sheet';
        if (!add.sheets.find((s) => s.name === sheetName)) add.sheets.push({ name: sheetName, url: a.url || '', tabs: [{ name: tab, columns: cols }] });
        return mk('link_google_sheet', write ? { action: 'Write a row', sheet: sheetName, tab, mode: 'Overwrite starting at a cell', cell: (String(a.range || '').split('!')[1] || 'A2').split(':')[0], cells: Object.fromEntries(cols.map((c: string, i: number) => [c, a.row_data[i]])) } : { action: 'Read a row', sheet: sheetName, row: a.row || '', resultName: a.result_name || 'sheet' }, x, y);
      }
      case 'open_ticket': return mk('open_ticket', { topic: have(add.topics, a.topic?.name), assignee: a.assignee?.name || '', body: a.body || '' }, x, y);
      case 'set_contact_profile': return mk('set_contact_profile', { action: a.profile_type || 'Create Profile', name: typeof a.value === 'object' ? a.value?.name || '' : a.value || '', ptype: typeof a.value === 'object' ? a.value?.type || '' : '' }, x, y);
      case 'wait_for_time': case 'wait_for_result': { const s = +a.delay || 0; return mk(a.type, { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60) }, x, y); }
      case 'call_classifier': return mk('split_by_intent', { classifier: have(add.classifiers, a.classifier?.name), input: a.input || '@input.text' }, x, y);
      case 'add_input_labels': notes.add(t('“Add labels” steps are not shown (labels are retired in this design). They are kept in the flow file.')); return null;
      default: notes.add(t('Action “{{type}}” has no equivalent step and is not shown. It is kept in the flow file.', { type: a.type })); return null;
    }
  };

  for (const g of def.nodes as any[]) {
    const pos = ui[g.uuid]?.position || { left: 0, top: 0 };
    let x = Math.round(pos.left * SCALE_X);
    let y = Math.round(pos.top * SCALE_Y);
    const kept = stash[g.uuid];
    if (kept && DEFS[kept.type] && kept.hash === nodeHash(g)) {
      // saved by this editor and not changed since: reopen the step exactly as it was
      const n = makeNode(kept.type, x, y, structuredClone(kept.config));
      n.id = kept.id && !used.has(kept.id) ? kept.id : id();
      used.add(n.id);
      if (kept.glific) n.glific = structuredClone(kept.glific);
      steps.push(n);
      first[g.uuid] = n.id;
      pending.push({ step: n, exits: g.exits || [], router: g.router, kept: true });
      const act = (g.actions || []).find((a: any) => a.uuid === (kept.glific?.action || a.uuid) && a.text !== undefined) || (g.actions || [])[0];
      if (act) i18nSrc.push({ uuid: act.uuid, key: () => `${n.id}.text`, field: 'text' });
      for (const k of g.router?.cases || []) if (kept.cases?.[k.uuid]) i18nSrc.push({ uuid: k.uuid, key: () => `${n.id}.arg.${kept.cases[k.uuid]}`, field: 'arguments' });
      for (const c of g.router?.categories || []) i18nSrc.push({ uuid: c.uuid, key: () => `${n.id}.cat.${String(c.name).trim()}`, field: 'name' });
      continue;
    }
    caseIds = {};
    const pass: any[] = [];
    const chain: FlowNode[] = [];
    const actions: any[] = g.actions || [];
    const r = g.router;
    if (actions.length > 1) splitNodes++;
    let routerStep: FlowNode | null = null;
    actions.forEach((a, i) => {
      const paired = r && i === actions.length - 1 && PAIRED.includes(a.type);
      const s = actionStep(a, x, y);
      if (!s) { pass.push(a); return; }
      s.glific = { action: a.uuid, ...(a.labels?.length ? { labels: a.labels } : {}), ...(a.templating?.uuid ? { templating: a.templating.uuid } : {}), ...(pass.length ? { before: pass.splice(0) } : {}) };
      chain.push(s);
      if (paired) routerStep = s;
      else if (actions.length > 1 || r) y += 190;
    });
    if (r && !routerStep) {
      const t = ui[g.uuid]?.type;
      const operand: string = r.operand || '';
      let s: FlowNode;
      const holder: { n?: FlowNode } = {};
      const rules = rulesOf(r, () => holder.n!.id);
      if (r.type === 'random') s = mk('split_by_random', { buckets: (r.categories || []).map((c: any) => c.name), resultName: r.result_name || '' }, x, y);
      else if (r.wait || t === 'wait_for_response') s = mk('wait_for_response', { rules, resultName: r.result_name || 'result', timeoutOn: !!r.wait?.timeout, timeout: r.wait?.timeout ? duration(+r.wait.timeout.seconds || 300) : '5 minutes' }, x, y);
      else if (t === 'split_by_groups' || operand === '@contact.groups') s = mk('split_by_groups', { collections: [...new Set((r.cases || []).map((k: any) => have(add.collections, (r.categories || []).find((c: any) => c.uuid === k.category_uuid)?.name)))] }, x, y);
      else if (t === 'split_by_run_result' || /^@results\.[\w-]+(\.category)?$/.test(operand)) s = mk('split_by_run_result', { result: operand.replace(/^@results\./, '').replace(/\.category$/, ''), rules, resultName: r.result_name || '' }, x, y);
      else if (t === 'split_by_contact_field' || /^@contact\.(fields\.)?[\w-]+$/.test(operand)) { const f = operand.replace(/^@contact\.(fields\.)?/, ''); s = mk('split_by_contact_field', { field: ['name', 'channel', 'language'].includes(f) ? f[0].toUpperCase() + f.slice(1) : have(add.contactFields, f), rules, resultName: r.result_name || '' }, x, y); }
      else s = mk('split_by_expression', { operand, rules, resultName: r.result_name || '' }, x, y);
      holder.n = s;
      chain.push(s);
      routerStep = s;
    } else if (r && routerStep) {
      const s = routerStep as FlowNode;
      if (s.type === 'split_by_intent') { const holder = { n: s }; s.config.rules = rulesOf(r, () => holder.n.id); s.config.resultName = r.result_name || 'intent'; }
    }
    if (!chain.length) {
      // nothing usable in this node: keep the path alive with a pass-through note so connections are not lost
      notes.add(t('A node with no supported content was replaced by an empty “Save a flow result” step so its connections are kept.'));
      const holder = mk('set_run_result', { name: 'imported_placeholder', value: '', category: '' }, x, y);
      holder.glific = { before: pass.splice(0), placeholder: true };
      chain.push(holder);
    }
    if (pass.length) { const last = chain[chain.length - 1]; last.glific = { ...last.glific, after: pass.splice(0) }; }
    chain[0].glific = { ...chain[0].glific, node: g.uuid };
    if (r && routerStep) { const rs = routerStep as FlowNode; rs.glific = { ...rs.glific, cases: caseIds, ...(r.wait?.timeout?.seconds ? { timeoutSeconds: +r.wait.timeout.seconds } : {}) }; }
    chain.forEach((s) => syncExits(s));
    for (let i = 0; i < chain.length - 1; i++) chain[i].exits[0].to = chain[i + 1].id;
    first[g.uuid] = chain[0].id;
    pending.push({ step: chain[chain.length - 1], exits: g.exits || [], router: routerStep === chain[chain.length - 1] ? r : undefined });
    // category names can be translated too
    if (r && routerStep) for (const c of r.categories || []) i18nSrc.push({ uuid: c.uuid, key: ((sid: string) => () => `${sid}.cat.${String(c.name).trim()}`)((routerStep as FlowNode).id), field: 'name' });
  }

  // connect: Glific exits point at node uuids; here they point at the first step made from that node
  for (const { step, exits, router, kept } of pending) {
    const dest = (exitUuid?: string) => { const d = exits.find((e) => e.uuid === exitUuid)?.destination_uuid; return d ? first[d] || null : null; };
    if (!router) {
      if (step.exits[0]) {
        step.exits[0].to = exits[0]?.destination_uuid ? first[exits[0].destination_uuid] || null : null;
        if (exits[0]?.uuid && !kept) step.glific = { ...step.glific, exits: { [step.exits[0].name]: exits[0].uuid } };
      }
      continue;
    }
    const exitIds: Record<string, string> = {};
    const categoryIds: Record<string, string> = {};
    const cats: any[] = router.categories || [];
    const def0 = cats.find((c) => c.uuid === router.default_category_uuid);
    const timeout = cats.find((c) => c.uuid === router.wait?.timeout?.category_uuid);
    step.exits.forEach((e, i) => {
      const c = cats.find((k) => String(k.name).trim() === e.name) || (e.name === 'Other' ? def0 : e.name === 'No Response' ? timeout : undefined)
        || (['Failure', 'Expired'].includes(e.name) ? def0 : undefined) || (step.exits.length === cats.length || step.exits.length === 1 ? cats[i] : undefined);
      e.to = c ? dest(c.exit_uuid) : null;
      if (c?.exit_uuid) exitIds[e.name] = c.exit_uuid;
      if (c?.uuid) categoryIds[e.name] = c.uuid;
    });
    if (!kept) step.glific = { ...step.glific, exits: exitIds, categories: categoryIds, ...(router.cases?.length ? { caseList: router.cases.map((k: any) => k.uuid) } : {}) };
  }

  const i18n: Flow['i18n'] = {};
  const skipped: string[] = [];
  for (const [code, table] of Object.entries<any>(def.localization || {})) {
    const lang = LANG[code];
    if (!Object.keys(table || {}).length) continue;
    if (!lang) { skipped.push(code); continue; }
    for (const src of i18nSrc) { const v = table[src.uuid]?.[src.field]?.[0]; if (v) (i18n[lang] ||= {})[src.key()] = v; }
  }
  if (skipped.length) notes.add(t('Translations for {{codes}} were not loaded (the prototype’s language bar does not list them).', { codes: skipped.join(', ') }));
  if (splitNodes) notes.add(splitNodes > 1 ? t('{{n}} nodes held several actions and became a chain of steps (this design has one action per step).', { n: splitNodes }) : t('{{n}} node held several actions and became a chain of steps (this design has one action per step).', { n: splitNodes }));

  const byType: Record<string, number> = {};
  for (const s of steps) byType[DEFS[s.type].title] = (byType[DEFS[s.type].title] || 0) + 1;
  const flow: Flow = {
    id: 'f-' + id(), uuid: def.uuid, name, keywords: (keywords || []).join(', '), description: editor?.description || '', channel: editor?.channel || 'WhatsApp',
    settings: editor?.settings || { active: true, pinned: false, ignoreKeywords: false, background: false, skipValidation: false },
    startId: steps.length ? first[def.nodes[0]?.uuid] || steps[0].id : null, nodes: steps,
    stickies: Object.entries<any>(def._ui?.stickies || {}).map(([k, s]) => ({ id: k, x: Math.round((s.position?.left || 0) * SCALE_X), y: Math.round((s.position?.top || 0) * SCALE_Y), title: s.title || '', body: s.body || '', color: s.color || 'yellow' })),
    i18n,
    ...(editor?.i18nSrc ? { i18nSrc: editor.i18nSrc } : {}),
  };
  return { flow, assets: add, report: { name, glificNodes: def.nodes.length, steps: steps.length, splitNodes, byType, languages: Object.keys(i18n), skippedLanguages: skipped, notes: [...notes] } };
}

/* ---------------- export to Glific / RapidPro flow JSON ---------------- */
const secs = (t: string) => { const [n, u] = (t || '5 minutes').split(' '); return +n * ({ minute: 60, hour: 3600, day: 86400, week: 604800 } as any)[(u || 'minute').replace(/s$/, '')] || 300; };

const ATTACHMENT_PREFIX: Record<string, string> = { 'Image URL': 'image', 'Audio URL': 'audio', 'Video URL': 'video', 'Sticker URL': 'sticker', 'PDF Document URL': 'document' };
const UI_CONFIG: Record<string, (c: Record<string, any>) => any> = {
  wait_for_response: () => ({ cases: {} }), wait_for_result: () => ({ cases: {} }), split_by_expression: () => ({ cases: {} }), split_by_groups: () => ({ cases: {} }),
  split_by_run_result: (c) => ({ operand: { id: c.result, name: c.result, type: 'result' }, cases: {} }),
  split_by_contact_field: (c) => ({ operand: { id: String(c.field).toLowerCase(), name: c.field, type: ['Name', 'Channel', 'Language'].includes(c.field) ? 'property' : 'field' }, cases: {} }),
  split_by_webhook: () => ({}), split_by_subflow: () => ({}), split_by_intent: () => ({}), split_by_ticket: () => ({}), set_contact_profile: () => ({}),
};

/** The editor's flow as a Glific flow definition. Saving the same flow twice gives the same ids. */
export function toGlific(flow: Flow, assets: Assets): GlificDefinition {
  const flowUuid = flow.uuid || stableUuid(`flow|${flow.id}`);
  const U = (...parts: string[]) => stableUuid([flowUuid, ...parts].join('|'));
  const ids: Record<string, string> = Object.fromEntries(flow.nodes.map((n) => [n.id, n.glific?.node || U('node', n.id)]));
  const editorSteps: Record<string, any> = {};
  const ui: Record<string, any> = {};
  const localization: Record<string, any> = {};
  const nodes = flow.nodes.filter((n) => n.ai?.kind !== 'removed').map((n) => {
    const c = n.config;
    const d = DEFS[n.type];
    const g = n.glific || {};
    // every other id this step needs, numbered in the order it is asked for, so it is the same on every save
    let seq = 0;
    const uuid = () => U('part', n.id, String(seq++));
    const actionId = g.action || U('action', n.id);
    const exits = n.exits.map((e) => ({ uuid: g.exits?.[e.name] || U('exit', n.id, e.name), destination_uuid: e.to ? ids[e.to] ?? null : null, _name: e.name, _id: e.id }));
    const categories = exits.map((e) => ({ uuid: g.categories?.[e._name] || U('category', n.id, e._name), name: e._name, exit_uuid: e.uuid }));
    const cat = (name: string) => categories.find((x) => x.name === name)?.uuid;
    const cases = ((c.rules || []) as Rule[]).map((r) => ({ uuid: g.cases?.[r.id] || U('case', n.id, r.id), type: r.op, arguments: [r.value, r.value2].filter((x) => x !== undefined && x !== ''), category_uuid: cat(r.category), _id: r.id }));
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
        } else actions = [{ uuid: actionId, type: 'send_msg', text: c.text || '', attachments: (c.attachments || []).map((a: any) => `${ATTACHMENT_PREFIX[a.type] || a.type.split(' ')[0].toLowerCase()}:${a.url}`), quick_replies: [], labels: g.labels || [], ...(t ? { templating: { uuid: g.templating || uuid(), template: { uuid: uuid(), name: t.name }, variables: c.templateVars || [] } } : {}) }];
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
      case 'wait_for_response': uiType = n.type; router = sw('@input.text', { wait: { type: 'msg', ...(c.timeoutOn ? { timeout: { seconds: g.timeoutSeconds && duration(g.timeoutSeconds) === c.timeout ? g.timeoutSeconds : secs(c.timeout), category_uuid: cat('No Response') } } : {}) } }); break;
      case 'wait_for_time': case 'wait_for_result': uiType = n.type; A({ delay: String((+c.days || 0) * 86400 + (+c.hours || 0) * 3600 + (+c.minutes || 0) * 60) }); router = sw('@input.text', {}, []); break;
      case 'set_contact_profile': uiType = n.type; A({ profile_type: c.action, value: c.action === 'Create Profile' ? { name: c.name, type: c.ptype } : c.name, result_name: 'profile' }); router = sw('@results.profile.category', {}, okCase('has_only_text', ['Success'])); break;
      case 'call_webhook': uiType = 'split_by_webhook'; A({ method: c.method, url: c.url, headers: Object.fromEntries((c.headers || []).map((h: any) => [h.k, h.v])), body: c.body, result_name: c.resultName }); router = sw(`@results.${c.resultName || 'webhook'}.category`, {}, okCase('has_only_text', ['Success'])); break;
      case 'link_google_sheet': { uiType = n.type; const sh = assets.sheets.find((x) => x.name === c.sheet); const cols = sh?.tabs.find((t) => t.name === c.tab)?.columns || []; A({ action_type: c.action === 'Read a row' ? 'READ' : 'WRITE', name: c.sheet, url: sh?.url || '', sheet_id: sh ? assets.sheets.indexOf(sh) + 1 : 0, ...(c.action === 'Read a row' ? { row: c.row } : { row_data: cols.map((k) => c.cells?.[k] || ''), range: `${c.tab}!${c.mode === 'Overwrite starting at a cell' ? c.cell || 'A1' : 'A:A'}` }), result_name: c.resultName || 'sheet' }); router = sw(`@results.${c.resultName || 'sheet'}`, {}, okCase('has_category', ['Success'])); break; }
      case 'open_ticket': uiType = 'split_by_ticket'; A({ topic: { uuid: uuid(), name: c.topic }, body: c.body, assignee: c.assignee ? { name: c.assignee } : null, result_name: 'ticket' }); router = sw('@results.ticket', {}, okCase('has_category', ['Success'])); break;
      case 'enter_flow': uiType = 'split_by_subflow'; A({ flow: { uuid: uuid(), name: c.flow } }); router = sw('@child.run.status', {}, [{ uuid: uuid(), type: 'has_only_text', arguments: ['completed'], category_uuid: cat('Complete') }, { uuid: uuid(), type: 'has_only_text', arguments: ['expired'], category_uuid: cat('Expired') }]); break;
      case 'split_by_intent': uiType = n.type; actions = [{ uuid: actionId, type: 'call_classifier', classifier: { uuid: uuid(), name: c.classifier }, input: c.input, result_name: '_intent' }]; router = sw('@results._intent', {}, cases.map((k) => ({ ...k, type: 'has_top_intent' }))); break;
      case 'split_by_expression': uiType = n.type; router = sw(c.operand); break;
      case 'split_by_contact_field': uiType = n.type; router = sw(`@contact.${['Name', 'Channel', 'Language'].includes(c.field) ? c.field.toLowerCase() : `fields.${c.field}`}`); break;
      case 'split_by_run_result': uiType = n.type; router = sw(`@results.${c.result}`); break;
      case 'split_by_random': uiType = n.type; router = { type: 'random', categories, ...(c.resultName ? { result_name: c.resultName } : {}) }; break;
      default:
        if (d.fn) { uiType = 'split_by_webhook'; const f = FUNCTIONS.find((x) => x.fn === d.fn)!; A({ method: 'FUNCTION', url: d.fn, headers: { Accept: 'application/json' }, body: JSON.stringify(Object.fromEntries(f.params.map((p) => [p.key, c[`p_${p.key}`]]))), result_name: c.resultName }); router = sw(`@results.${c.resultName || 'webhook'}.category`, {}, okCase('has_only_text', ['Success'])); }
        break;
      case 'split_by_groups': uiType = n.type; router = sw('@contact.groups', {}, (c.collections || []).map((g: string) => ({ uuid: uuid(), type: 'has_group', arguments: [g, g], category_uuid: cat(g) }))); break;
    }
    // cases that are not the user's own rules (the Success test after a webhook, one per collection…) keep their ids by position
    if (router?.cases && g.caseList) router.cases.forEach((k: any, i: number) => { if (g.caseList![i] && !cases.some((x) => x.uuid === k.uuid)) k.uuid = g.caseList![i]; });
    actions = [...(g.before || []), ...(g.placeholder ? [] : actions), ...(g.after || [])];
    ui[ids[n.id]] = { type: uiType, position: { left: r2(n.x / SCALE_X), top: r2(n.y / SCALE_Y) }, ...(UI_CONFIG[uiType] ? { config: UI_CONFIG[uiType](c) } : {}) };
    for (const [lang, tr] of Object.entries(flow.i18n)) {
      const L = (localization[languageCode(lang)] ||= {});
      if (tr[`${n.id}.text`]) L[actionId] = { text: [tr[`${n.id}.text`]] };
      for (const k of cases) if (tr[`${n.id}.arg.${k._id}`]) L[k.uuid] = { arguments: [tr[`${n.id}.arg.${k._id}`]] };
      for (const k of categories) if (tr[`${n.id}.cat.${k.name}`]) L[k.uuid] = { name: [tr[`${n.id}.cat.${k.name}`]] };
    }
    const node: GlificNode = { uuid: ids[n.id], actions, ...(router ? { router } : {}), exits: exits.map(({ _name, _id, ...e }) => e) };
    // what the editor needs to reopen this step exactly as it was; ignored by Glific, and by the editor if the node was changed elsewhere
    const resolved = { ...g, node: node.uuid, action: actionId, exits: Object.fromEntries(exits.map((e) => [e._name, e.uuid])), categories: router ? Object.fromEntries(categories.map((k) => [k.name, k.uuid])) : {}, cases: Object.fromEntries(cases.map((k) => [k._id, k.uuid])) };
    editorSteps[node.uuid] = { id: n.id, type: n.type, config: n.config, glific: resolved, cases: Object.fromEntries(cases.map((k) => [k.uuid, k._id])), hash: nodeHash(node) };
    return node;
  });
  // start node first, as the engine treats the first node as the entry point
  nodes.sort((a, b) => (a.uuid === ids[flow.startId || ''] ? -1 : b.uuid === ids[flow.startId || ''] ? 1 : 0));
  return {
    uuid: flowUuid, name: flow.name, type: 'messaging', language: 'base', spec_version: '13.1.0', expire_after_minutes: 10080, vars: [flowUuid],
    nodes, localization,
    _ui: {
      nodes: ui,
      stickies: Object.fromEntries(flow.stickies.map((s) => [s.id.length > 30 ? s.id : U('sticky', s.id), { position: { left: r2(s.x / SCALE_X), top: r2(s.y / SCALE_Y) }, title: s.title, body: s.body, color: s.color }])),
      editor: { v: 1, description: flow.description, channel: flow.channel, settings: flow.settings, ...(flow.i18nSrc ? { i18nSrc: flow.i18nSrc } : {}), steps: editorSteps },
    },
  };
}
