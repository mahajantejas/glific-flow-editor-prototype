import '../i18n/config';
import { describe, expect, it } from 'vitest';
import type { Assets } from '../api/types';
import { seedAssets } from '../fixtures/assets';
import { enrolmentFlow } from '../fixtures/enrolment';
import { fromGlific, toGlific } from '../services/GlificFlowJson';
import { clone, makeNode } from './FlowModel';
import { advisoriesOf, blockersOf, changeSummary, checkFlow, diffFlows, endings, findingSig, goBack, goLive, groupFindings, readinessOf, replyPaths, runScenario, settled, stageOf, wordingOnly, type FlowState, type Readiness, type ReadinessInput, type TryRecord } from './Publish';

const assets: Assets = seedAssets();
const otherKeywords = [{ keyword: 'tips', flow: 'Weekly nutrition tip' }];
const env = { assets, otherKeywords };
const input = (flow = enrolmentFlow('seed'), more: Partial<ReadinessInput> = {}): ReadinessInput => ({ flow, env, rev: 0, tried: [], aiReview: null, suggestions: [], setAside: {}, dismissed: {}, ...more });
const tried = (rev = 0): TryRecord => ({ id: 't1', kind: 'editor', who: 'Me', at: '', paths: 1, rev, pathKeys: ['en13:Next'] });
const state = (r: Readiness, flow = enrolmentFlow('seed'), more: Partial<FlowState> = {}): FlowState => ({ status: 'not_live', liveVersion: null, draft: { definition: flow, savedAt: '', readiness: r }, versions: [], settings: null, keywords: [], purpose: '', scenarios: [], activeContacts: 0, usedBy: { keywords: 0, scheduledSends: 0, parentFlows: 0 }, ...more });

describe('checks on the seeded flow', () => {
  const r = readinessOf(input());
  it('finds exactly the three blockers', () => {
    expect(blockersOf(r).map((f) => f.code).sort()).toEqual(['keyword_clash', 'saved_info_missing', 'template_rejected']);
  });
  it('finds the two advisories, grouped', () => {
    const rows = groupFindings(advisoriesOf(r));
    expect(rows.map((x) => x.code).sort()).toEqual(['reply_no_exit', 'translation_missing']);
    const noExit = advisoriesOf(r).find((f) => f.code === 'reply_no_exit')!;
    expect(noExit.title).toBe('4 replies have nowhere to go');
    expect(noExit.stepIds).toHaveLength(3);
    expect(advisoriesOf(r).find((f) => f.code === 'translation_missing')!.title).toBe('Marathi is missing for 2 messages');
  });
  it('puts delivery problems above content problems', () => {
    expect(blockersOf(r)[0].code).toBe('template_rejected');
  });
  it('survives a save and reload as Glific flow JSON', () => {
    const back = fromGlific({ flows: [{ definition: toGlific(enrolmentFlow('seed'), assets), keywords: ['enrol', 'tips'] }] } as any, 0, assets).flow;
    expect(blockersOf(readinessOf(input(back)))).toHaveLength(3);
    expect(back.nodes.map((n) => n.id)).toEqual(enrolmentFlow('seed').nodes.map((n) => n.id));
  });
  it('has no blockers once the three are fixed', () => {
    expect(blockersOf(readinessOf(input(enrolmentFlow('ready'))))).toEqual([]);
    const pending = readinessOf(input(enrolmentFlow('pending')));
    expect(blockersOf(pending)).toEqual([]);
    expect(advisoriesOf(pending).some((f) => f.code === 'template_pending')).toBe(true);
  });
  it('says nothing about a step that is being filled in for the first time', () => {
    const flow = enrolmentFlow('ready');
    const n = makeNode('send_msg', 0, 0, {});
    flow.nodes.push(n);
    expect(checkFlow(flow, env).some((f) => f.code === 'required_field_empty')).toBe(true);
    expect(checkFlow(flow, { ...env, newStepId: n.id }).some((f) => f.stepIds.includes(n.id))).toBe(false);
  });
  it('blocks a plain message after a wait longer than a day', () => {
    const flow = enrolmentFlow('ready');
    Object.assign(flow.nodes.find((n) => n.id === 'en13')!.config, { useTemplate: false, text: 'Here is your tip.' });
    expect(checkFlow(flow, env).find((f) => f.code === 'outside_24h_no_template')?.stepIds).toEqual(['en13']);
  });
});

describe('proposals', () => {
  it('change nothing until they are accepted', () => {
    const flow = enrolmentFlow('ready');
    const before = checkFlow(flow, env).map((f) => f.title);
    const fix = makeNode('send_msg', 0, 0, { text: 'Please choose.' });
    fix.ai = { kind: 'added' };
    const consent = flow.nodes.find((n) => n.id === 'en02')!;
    consent.ai = { kind: 'changed', prev: { type: consent.type, config: clone(consent.config), exits: clone(consent.exits) } };
    consent.exits.find((e) => e.name === 'Other')!.to = fix.id;
    flow.nodes.push(fix);
    expect(checkFlow(flow, env).map((f) => f.title)).toEqual(before);
    expect(settled(flow).nodes).toHaveLength(13);
    delete fix.ai; delete consent.ai;
    expect(checkFlow(flow, env).find((f) => f.code === 'reply_no_exit')!.title).toBe('3 replies have nowhere to go');
  });
});

describe('the pill and the main button', () => {
  it('asks for fixes first, and advisories never add to the count', () => {
    const s = stageOf(state(readinessOf(input())), 0);
    expect([s.pill, s.button, s.action]).toEqual(['Not live yet · 3 to fix', 'Fix 3 things', 'panel']);
  });
  it('goes from Try it to Go live once the draft was tried, and back after an edit', () => {
    const flow = enrolmentFlow('ready');
    expect(stageOf(state(readinessOf(input(flow)), flow), 0).button).toBe('Try it');
    const r = readinessOf(input(flow, { tried: [tried(0)] }));
    expect(stageOf(state(r, flow), 0).button).toBe('Go live');
    expect(stageOf(state(readinessOf(input(flow, { tried: [tried(0)], rev: 1 })), flow), 1).button).toBe('Try it');
  });
  it('covers waiting, live, live with a draft, and off', () => {
    const flow = enrolmentFlow('ready');
    const r = readinessOf(input(flow));
    const live = { number: 1, author: 'Me', at: '', note: '', definition: flow, evidence: r };
    expect(stageOf(state(r, flow, { status: 'waiting' }), 0).button).toBe("See what's pending");
    expect(stageOf(state(r, flow, { status: 'live', liveVersion: live, draft: null }), 0)).toMatchObject({ pill: 'Live', button: 'Share' });
    expect(stageOf(state(r, flow, { status: 'live', liveVersion: live }), 0)).toMatchObject({ pill: 'Live · changes not live yet', button: 'Review and update' });
    expect(stageOf(state(readinessOf(input()), enrolmentFlow('seed'), { status: 'live', liveVersion: live }), 0)).toMatchObject({ pill: 'Live · changes not live yet · 3 to fix', button: 'Fix 3 things' });
    expect(stageOf(state(r, flow, { status: 'off', liveVersion: live, draft: null }), 0)).toMatchObject({ pill: 'Turned off', button: 'Turn on' });
  });
  it('offers nothing to launch on a blank flow', () => {
    const blank = { ...enrolmentFlow('ready'), nodes: [], startId: null };
    expect(stageOf(state(readinessOf(input(blank)), blank), 0).action).toBe('add_step');
  });
});

describe('set aside', () => {
  it('moves an advisory out of the way until its step changes', () => {
    const flow = enrolmentFlow('ready');
    const f = advisoriesOf(readinessOf(input(flow))).find((x) => x.code === 'reply_no_exit')!;
    const setAside = { [f.key]: { note: 'Expecting mothers get a call', sig: findingSig(flow, f) } };
    expect(advisoriesOf(readinessOf(input(flow, { setAside }))).some((x) => x.code === 'reply_no_exit')).toBe(false);
    flow.nodes.find((n) => n.id === 'en02')!.config.resultName = 'agreed';
    expect(advisoriesOf(readinessOf(input(flow, { setAside }))).some((x) => x.code === 'reply_no_exit')).toBe(true);
  });
});

describe('paths and scenarios', () => {
  const flow = enrolmentFlow('ready');
  it('counts the ways the conversation can end', () => {
    expect(endings(flow)).toHaveLength(6);
  });
  it('fails a scenario at the reply that leads nowhere, and passes the happy path', () => {
    expect(runScenario(flow, assets, { replies: ['Yes', 'Other', '0 to 6 months', 'Morning'] })).toMatchObject({ result: 'pass' });
    expect(runScenario(flow, assets, { replies: ['Yes', 'Other', 'Expecting'] })).toMatchObject({ result: 'fail', failedStepId: 'en07' });
    expect(runScenario(flow, assets, { replies: ['Maybe'] })).toMatchObject({ result: 'fail', failedStepId: 'en02' });
  });
  it('finds paths that pass and paths that fail', () => {
    const results = replyPaths(flow, assets).map((p) => runScenario(flow, assets, p).result);
    expect(results).toContain('pass');
    expect(results).toContain('fail');
  });
  it('counts only current records, and each ending once', () => {
    const r = readinessOf(input(flow, { tried: [tried(0), { ...tried(0), id: 't2', kind: 'whatsapp' }, { ...tried(3), id: 't3', pathKeys: ['en03:Next'] }] }));
    expect([r.pathsTried, r.pathsTotal]).toEqual([1, 6]);
  });
});

describe('versions', () => {
  const v1def = enrolmentFlow('ready');
  const r = readinessOf(input(v1def));
  it('first go-live makes version 1, an update makes version 2, and going back keeps both', () => {
    const a = { ...state(r, v1def), ...goLive(state(r, v1def), { author: 'Me', at: 'now', note: 'First launch' }) };
    expect([a.status, a.liveVersion!.number, a.draft]).toEqual(['live', 1, null]);
    const draft = clone(v1def);
    draft.nodes[0].config.text = 'Namaste! Would you like to join?';
    const b = { ...a, ...goLive({ ...a, draft: { definition: draft, savedAt: '', readiness: r } }, { author: 'Me', at: 'later', note: 'Shorter welcome' }) };
    expect(b.versions.map((v) => v.number)).toEqual([2, 1]);
    expect(a.liveVersion!.definition.nodes[0].config.text).not.toBe('Namaste! Would you like to join?');
    const c = { ...b, ...goBack(b, 1, 'live', { author: 'Me', at: 'after' }) };
    expect(c.versions.map((v) => v.number)).toEqual([3, 2, 1]);
    expect(c.liveVersion!.definition.nodes[0].config.text).toBe(v1def.nodes[0].config.text);
    expect(goBack(b, 1, 'draft', { author: 'Me', at: 'after' }).draft!.definition.nodes[0].config.text).toBe(v1def.nodes[0].config.text);
  });
  it('lists what changed, ignoring where steps sit on the canvas', () => {
    const draft = clone(v1def);
    draft.nodes[0].x += 400;
    expect(diffFlows(v1def, draft)).toEqual([]);
    draft.nodes[0].config.text = 'Namaste! Would you like to join?';
    expect(wordingOnly(diffFlows(v1def, draft))).toBe(true);
    draft.nodes = draft.nodes.filter((n) => n.id !== 'en03');
    draft.keywords = 'enrol, join';
    const changes = diffFlows(v1def, draft);
    expect(changes.map((c) => c.kind).sort()).toEqual(['keywords', 'removed', 'reworded']);
    expect(wordingOnly(changes)).toBe(false);
    expect(changeSummary(changes)).toBe('1 step removed, 1 message reworded, keywords changed');
  });
});
