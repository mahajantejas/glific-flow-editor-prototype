// Reads a flow exported from Glific (RapidPro flow JSON) into the prototype's simpler model.
// The big difference: Glific lets one node hold several actions, the prototype has one action per step,
// so a stacked node becomes a short chain of steps.
import { makeNode, syncExits, type Flow, type FlowNode } from '../common/FlowModel';
import { ATTACHMENT_TYPES, DEFS, DURATIONS, FUNCTIONS, OPERATORS, type Rule } from '../common/StepRegistry';
import type { Assets, Interactive } from '../api/types';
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

const LANG: Record<string, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi', pa: 'Punjabi', bn: 'Bengali', te: 'Telugu', kn: 'Kannada' };
const OP_ALIAS: Record<string, string> = { has_only_text: 'has_only_phrase', has_category: 'has_only_phrase', has_text: 'has_pattern', has_intent: 'has_any_word', has_top_intent: 'has_any_word', has_group: 'has_only_phrase' };
const PAIRED = ['call_webhook', 'link_google_sheet', 'open_ticket', 'enter_flow', 'set_contact_profile', 'wait_for_time', 'wait_for_result', 'call_classifier'];

/** The flows inside an export file, whatever wrapper it uses. */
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

export function fromGlific(raw: any, index: number, base: Assets): Imported {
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
  const first: Record<string, string> = {}; // glific node uuid -> first step id
  const pending: { step: FlowNode; exits: any[]; router?: any }[] = [];
  const i18nSrc: { uuid: string; key: () => string; field: 'text' | 'arguments' | 'name' }[] = [];
  const steps: FlowNode[] = [];
  let splitNodes = 0;

  const mk = (type: string, config: Record<string, any>, x: number, y: number) => {
    const n = makeNode(type, x, y, config);
    n.id = id();
    steps.push(n);
    return n;
  };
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
      case 'add_input_labels': notes.add(t('“Add labels” steps were left out (labels are retired in this design).')); return null;
      default: notes.add(t('Action “{{type}}” has no equivalent step and was left out.', { type: a.type })); return null;
    }
  };

  for (const g of def.nodes as any[]) {
    const pos = ui[g.uuid]?.position || { left: 0, top: 0 };
    let x = Math.round(pos.left * 1.45);
    let y = Math.round(pos.top * 1.5);
    const chain: FlowNode[] = [];
    const actions: any[] = g.actions || [];
    const r = g.router;
    if (actions.length > 1) splitNodes++;
    let routerStep: FlowNode | null = null;
    actions.forEach((a, i) => {
      const paired = r && i === actions.length - 1 && PAIRED.includes(a.type);
      const s = actionStep(a, x, y);
      if (!s) return;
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
      chain.push(mk('set_run_result', { name: 'imported_placeholder', value: '', category: '' }, x, y));
    }
    chain.forEach((s) => syncExits(s));
    for (let i = 0; i < chain.length - 1; i++) chain[i].exits[0].to = chain[i + 1].id;
    first[g.uuid] = chain[0].id;
    pending.push({ step: chain[chain.length - 1], exits: g.exits || [], router: routerStep === chain[chain.length - 1] ? r : undefined });
    // category names can be translated too
    if (r && routerStep) for (const c of r.categories || []) i18nSrc.push({ uuid: c.uuid, key: ((sid: string) => () => `${sid}.cat.${String(c.name).trim()}`)((routerStep as FlowNode).id), field: 'name' });
  }

  // connect: Glific exits point at node uuids; here they point at the first step made from that node
  for (const { step, exits, router } of pending) {
    const dest = (exitUuid?: string) => { const d = exits.find((e) => e.uuid === exitUuid)?.destination_uuid; return d ? first[d] || null : null; };
    if (!router) { if (step.exits[0]) step.exits[0].to = exits[0]?.destination_uuid ? first[exits[0].destination_uuid] || null : null; continue; }
    const cats: any[] = router.categories || [];
    const def0 = cats.find((c) => c.uuid === router.default_category_uuid);
    const timeout = cats.find((c) => c.uuid === router.wait?.timeout?.category_uuid);
    step.exits.forEach((e, i) => {
      const c = cats.find((k) => String(k.name).trim() === e.name) || (e.name === 'Other' ? def0 : e.name === 'No Response' ? timeout : undefined)
        || (['Failure', 'Expired'].includes(e.name) ? def0 : undefined) || (step.exits.length === cats.length || step.exits.length === 1 ? cats[i] : undefined);
      e.to = c ? dest(c.exit_uuid) : null;
    });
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
    id: 'f-' + id(), name, keywords: (keywords || []).join(', '), description: '', channel: 'WhatsApp',
    settings: { active: true, pinned: false, ignoreKeywords: false, background: false, skipValidation: false },
    startId: steps.length ? first[def.nodes[0]?.uuid] || steps[0].id : null, nodes: steps,
    stickies: Object.entries<any>(def._ui?.stickies || {}).map(([k, s]) => ({ id: 'st' + k.slice(0, 6), x: Math.round((s.position?.left || 0) * 1.45), y: Math.round((s.position?.top || 0) * 1.5), title: s.title || '', body: s.body || '', color: s.color || 'yellow' })),
    i18n,
  };
  return { flow, assets: add, report: { name, glificNodes: def.nodes.length, steps: steps.length, splitNodes, byType, languages: Object.keys(i18n), skippedLanguages: skipped, notes: [...notes] } };
}
