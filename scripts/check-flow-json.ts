// Checks the converter in src/services/GlificFlowJson.ts, and (with --write) regenerates the sample flow files.
//   npm run check:flow-json
// 1. A flow saved and loaded again is the same flow, and saving it again gives the same file.
// 2. A Glific file that this editor did not write keeps its node, action, exit, category and case ids.
import { mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import '../src/i18n/config';
import { emptyAssets } from '../src/api/types';
import type { Flow } from '../src/common/FlowModel';
import { seedAssets } from '../src/fixtures/assets';
import { fromGlific, toGlific } from '../src/services/GlificFlowJson';

const assets = seedAssets();
let failed = 0;
const ok = (name: string, pass: boolean, detail = '') => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!pass) failed++; };
const file = (flow: Flow) => ({ flows: [{ definition: toGlific(flow, assets), keywords: flow.keywords.split(',').map((k) => k.trim()).filter(Boolean) }] });
/** A flow with everything that is random per load (editor ids) rewritten, so two loads can be compared. */
const shape = (f: Flow) => {
  const order = new Map(f.nodes.map((n, i) => [n.id, i]));
  return JSON.stringify({ name: f.name, keywords: f.keywords, description: f.description, settings: f.settings, start: order.get(f.startId || ''), i18n: f.i18n,
    nodes: f.nodes.map((n) => ({ type: n.type, config: n.config, x: n.x, y: n.y, exits: n.exits.map((e) => [e.name, e.to === null ? null : order.get(e.to)]) })),
    stickies: f.stickies.map((s) => [s.x, s.y, s.title, s.body, s.color]) });
};

const dir = 'src/fixtures/flows';
for (const name of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : []) {
  const raw = JSON.parse(readFileSync(`${dir}/${name}`, 'utf8'));
  const a = fromGlific(raw, 0, emptyAssets()).flow;
  const out1 = file(a);
  const b = fromGlific(out1, 0, emptyAssets()).flow;
  ok(`${name}: load, save, load gives the same flow`, shape(a) === shape(b));
  ok(`${name}: saving twice gives the same file`, JSON.stringify(out1) === JSON.stringify(file(b)));
  ok(`${name}: saved file equals the file on disk`, JSON.stringify(out1) === JSON.stringify(raw));
  ok(`${name}: same ids and step keys after reload`, a.nodes.map((n) => n.id).join() === b.nodes.map((n) => n.id).join());
}

// A file this editor did not write: no `_ui.editor`. Ids must survive a load and save.
const foreignDir = process.argv.find((a) => a.startsWith('--glific='))?.slice(9);
if (foreignDir && existsSync(foreignDir)) {
  for (const name of readdirSync(foreignDir).filter((f) => f.endsWith('.json'))) {
    let raw: any;
    try { raw = JSON.parse(readFileSync(`${foreignDir}/${name}`, 'utf8')); } catch { continue; }
    const def = raw?.flows?.[0]?.definition || (Array.isArray(raw?.nodes) ? raw : null);
    if (!def?.nodes?.length) continue;
    try {
      const { flow, report } = fromGlific(raw, 0, emptyAssets());
      const out = toGlific(flow, assets);
      const idsIn = new Set<string>(); const idsOut = new Set<string>();
      const collect = (d: any, into: Set<string>) => { for (const n of d.nodes) { into.add(n.uuid); for (const x of n.actions || []) into.add(x.uuid); for (const x of n.exits || []) into.add(x.uuid); for (const x of n.router?.cases || []) into.add(x.uuid); for (const x of n.router?.categories || []) into.add(x.uuid); } };
      collect(def, idsIn); collect(out, idsOut);
      const lost = [...idsIn].filter((u) => u && !idsOut.has(u));
      const single = def.nodes.every((n: any) => (n.actions || []).length <= 1);
      const again = toGlific(fromGlific({ flows: [{ definition: out, keywords: [] }] }, 0, emptyAssets()).flow, assets);
      const kind = (u: string) => { for (const n of def.nodes) { if (n.uuid === u) return 'node'; if ((n.actions || []).some((x: any) => x.uuid === u)) return 'action:' + n.actions.find((x: any) => x.uuid === u).type; if ((n.exits || []).some((x: any) => x.uuid === u)) return 'exit'; if ((n.router?.cases || []).some((x: any) => x.uuid === u)) return 'case:' + n.router.cases.find((x: any) => x.uuid === u).type + '/' + (def._ui?.nodes?.[n.uuid]?.type); if ((n.router?.categories || []).some((x: any) => x.uuid === u)) return 'category:' + n.router.categories.find((x: any) => x.uuid === u).name + '/' + (def._ui?.nodes?.[n.uuid]?.type); } return '?'; };
      ok(`${name}: ids kept (${idsIn.size}; ${def.nodes.length} nodes → ${report.steps} steps)`, lost.length === 0, lost.length ? `${lost.length} lost${single ? '' : ' (file has multi-action nodes)'}: ${[...new Set(lost.map(kind))].join(', ')}` : '');
      ok(`${name}: flow uuid and node count stable on second save`, out.uuid === def.uuid && again.nodes.length === out.nodes.length && JSON.stringify(again.nodes.map((n) => n.uuid)) === JSON.stringify(out.nodes.map((n) => n.uuid)));
    } catch (e: any) { ok(`${name}: converts without error`, false, String(e?.message || e)); }
  }
}

if (process.argv.includes('--write')) {
  const { sampleFlow, bigFlow } = await import('../src/fixtures/build-sample-flows');
  mkdirSync(dir, { recursive: true });
  for (const [name, flow] of [['registration', sampleFlow()], ['large-survey', bigFlow()]] as const) writeFileSync(`${dir}/${name}.json`, JSON.stringify(file(flow), null, 2) + '\n');
  console.log('wrote sample flow files');
}
process.exit(failed ? 1 : 0);
