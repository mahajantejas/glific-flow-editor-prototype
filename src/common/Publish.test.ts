import '../i18n/config';
import { describe, expect, it } from 'vitest';
import type { Assets } from '../api/types';
import { seedAssets } from '../fixtures/assets';
import { enrolmentFlow } from '../fixtures/enrolment';
import { webClinicFlow } from '../fixtures/webClinic';
import { fromGlific, toGlific } from '../services/GlificFlowJson';
import { behindOf, langsStarted, staleKeys } from './FlowEngine';
import { clone, makeNode, type Flow } from './FlowModel';
import { check, checkFlow, diffFlows, endings, findingSig, goBack, groupFindings, ignoredOf, keywordsOf, livePlan, MustFixOpen, mustFixOf, openAsDraft, publishAsLive, publishAsTest, replyPaths, runScenario, sameAsTest, settled, strandedBy, summaryLine, testKeywordOf, worthALookOf, type FlowState } from './Publish';

const assets: Assets = seedAssets();
const env = { assets, otherKeywords: [{ keyword: 'tips', flow: 'Weekly nutrition tip' }] };
const state = (flow: Flow = enrolmentFlow('ready'), more: Partial<FlowState> = {}): FlowState => ({
  name: flow.name, keywords: keywordsOf(flow), channel: flow.channel === 'Web' ? 'web' : 'whatsapp', draft: { definition: flow, savedAt: '', changesSinceBase: 0, baseVersion: null },
  testVersion: null, liveVersion: null, versions: [], testLinkEnabled: false, testKeyword: null, settings: null, activeContacts: 0, ...more,
});
/** Edit the draft the way the store does: a new definition, and the change count worked out against the version it started from. */
const edit = (fs: FlowState, fn: (f: Flow) => void): FlowState => {
  const definition = clone(fs.draft.definition);
  fn(definition);
  const base = fs.versions.find((v) => v.number === fs.draft.baseVersion)?.definition;
  return { ...fs, draft: { ...fs.draft, definition, changesSinceBase: base ? diffFlows(base, definition).length : 0 } };
};
const reword = (id: string, text: string) => (f: Flow) => { f.nodes.find((n) => n.id === id)!.config.text = text; };
const by = (at: string, who = 'Lata') => ({ by: who, at, note: '' });

describe('checks on the seeded flow', () => {
  const findings = check(state(enrolmentFlow('seed')), env);
  it('finds exactly the two things that must be fixed', () => {
    expect(mustFixOf(findings).map((f) => f.code).sort()).toEqual(['saved_info_missing', 'template_rejected']);
  });
  it('finds the two things worth a look, grouped', () => {
    const rows = groupFindings(worthALookOf(findings));
    expect(rows.map((x) => x.code).sort()).toEqual(['reply_no_exit', 'translation_missing']);
    const noExit = findings.find((f) => f.code === 'reply_no_exit')!;
    expect(noExit.title).toBe('4 replies have nowhere to go');
    expect(noExit.stepIds).toHaveLength(3);
    expect(findings.find((f) => f.code === 'translation_missing')!.title).toBe('Marathi is missing for 2 messages');
  });
  it('puts delivery problems above content problems', () => {
    expect(mustFixOf(findings)[0].code).toBe('template_rejected');
  });
  it('survives a save and reload as Glific flow JSON', () => {
    const back = fromGlific({ flows: [{ definition: toGlific(enrolmentFlow('seed'), assets), keywords: ['enrol', 'dakhila'] }] } as any, 0, assets).flow;
    expect(mustFixOf(checkFlow(back, env))).toHaveLength(2);
    expect(back.nodes.map((n) => n.id)).toEqual(enrolmentFlow('seed').nodes.map((n) => n.id));
  });
  it('has nothing to fix once the two are fixed', () => {
    expect(mustFixOf(checkFlow(enrolmentFlow('ready'), env))).toEqual([]);
  });
  it('says nothing about a step that is being filled in for the first time', () => {
    const flow = enrolmentFlow('ready');
    const n = makeNode('send_msg', 0, 0, {});
    flow.nodes.push(n);
    expect(checkFlow(flow, env).some((f) => f.code === 'required_field_empty')).toBe(true);
    expect(checkFlow(flow, { ...env, newStepId: n.id }).some((f) => f.stepIds.includes(n.id))).toBe(false);
  });
  it('must fix: a plain message after a wait longer than a day', () => {
    const flow = enrolmentFlow('ready');
    Object.assign(flow.nodes.find((n) => n.id === 'en13')!.config, { useTemplate: false, text: 'Here is your tip.' });
    expect(checkFlow(flow, env).find((f) => f.code === 'outside_24h_no_template')?.stepIds).toEqual(['en13']);
  });
  it('must fix: a keyword that already starts another live flow', () => {
    const flow = enrolmentFlow('ready');
    flow.keywords = 'enrol, Tips';
    expect(mustFixOf(checkFlow(flow, env)).map((f) => f.code)).toEqual(['keyword_clash']);
  });
  it('must fix: a template button that opens a WhatsApp form still in draft', () => {
    const a = clone(assets);
    a.templates.find((x) => x.name === 'weekly_reminder')!.buttons = [{ kind: 'form', text: 'Fill in', value: 'intake' }];
    a.forms = [{ name: 'intake', status: 'Draft', about: '' }];
    expect(mustFixOf(checkFlow(enrolmentFlow('ready'), { ...env, assets: a })).map((f) => f.code)).toEqual(['form_not_published']);
    a.forms[0].status = 'Published';
    expect(mustFixOf(checkFlow(enrolmentFlow('ready'), { ...env, assets: a }))).toEqual([]);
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

describe('ignore this', () => {
  it('hides a "Worth a look" finding until its step changes', () => {
    const fs = state();
    const noExit = check(fs, env).find((f) => f.code === 'reply_no_exit')!;
    const ignored = { [noExit.key]: findingSig(fs.draft.definition, noExit) };
    expect(ignoredOf(check(fs, env, ignored)).map((f) => f.code)).toEqual(['reply_no_exit']);
    expect(worthALookOf(check(fs, env, ignored)).some((f) => f.code === 'reply_no_exit')).toBe(false);
    const changed = edit(fs, (f) => { f.nodes.find((n) => n.id === 'en07')!.config.resultName = 'age_of_baby'; });
    expect(ignoredOf(check(changed, env, ignored))).toEqual([]);
    expect(worthALookOf(check(changed, env, ignored)).some((f) => f.code === 'reply_no_exit')).toBe(true);
  });
  it('never applies to "Must fix"', () => {
    const fs = state(enrolmentFlow('seed'));
    const all = Object.fromEntries(check(fs, env).map((f) => [f.key, findingSig(fs.draft.definition, f)]));
    expect(mustFixOf(check(fs, env, all))).toHaveLength(2);
  });
});

describe('the one-line summary', () => {
  it('leaves out the parts that do not exist', () => {
    let fs = state();
    expect(summaryLine(fs)).toBe('Draft · not live yet');
    fs = publishAsTest(fs, env, by('t1'));
    expect(summaryLine(fs)).toBe('Test v1 · not live yet');
    fs = publishAsLive(fs, env, by('t2'));
    expect(summaryLine(fs)).toBe('Live v1');
    fs = edit(fs, reword('en03', 'Goodbye.'));
    expect(summaryLine(fs)).toBe('Live v1 · Draft has 1 change');
    fs = publishAsTest(fs, env, by('t3'));
    fs = edit(edit(fs, reword('en03', 'Bye for now.')), reword('en11', 'Thanks!'));
    expect(summaryLine(fs)).toBe('Live v1 · Test v2 · Draft has 2 changes');
  });
});

describe('test keyword', () => {
  it('is test_ plus the first keyword', () => {
    expect(testKeywordOf(enrolmentFlow('ready'))).toBe('test_enrol');
    expect(publishAsTest(state(), env, by('t')).testKeyword).toBe('test_enrol');
  });
  it('uses the flow name when there is no keyword', () => {
    expect(testKeywordOf({ name: 'Clinic finder (web)', keywords: '' })).toBe('test_clinic_finder_(web)');
    expect(testKeywordOf({ name: 'Weekly Tips', keywords: ' ' })).toBe('test_weekly_tips');
  });
  it('exists only while there is a test version', () => {
    const tested = publishAsTest(state(webClinicFlow()), env, by('t'));
    expect(tested.testKeyword).toBe('test_clinic');
    expect(tested.testLinkEnabled).toBe(true);
    expect(publishAsLive(tested, env, by('t2')).testKeyword).toBeNull();
  });
});

describe('publish as test version', () => {
  it('is refused while anything must be fixed, and only then', () => {
    expect(() => publishAsTest(state(enrolmentFlow('seed')), env, by('t'))).toThrow(MustFixOpen);
    expect(() => publishAsLive(state(enrolmentFlow('seed')), env, by('t'))).toThrow(MustFixOpen);
    // "Worth a look" items are open on the ready flow, and nothing has run an AI test
    expect(worthALookOf(check(state(), env)).length).toBeGreaterThan(0);
    expect(publishAsTest(state(), env, by('t')).testVersion?.number).toBe(1);
  });
  it('freezes the draft: later edits do not reach the test version', () => {
    const tested = publishAsTest(state(), env, by('t'));
    const edited = edit(tested, reword('en03', 'Changed later.'));
    expect(edited.testVersion!.definition.nodes.find((n) => n.id === 'en03')!.config.text).not.toBe('Changed later.');
    expect(sameAsTest(tested)).toBe(true);
    expect(sameAsTest(edited)).toBe(false);
  });
  it('a second one replaces the first, which stays in the history as never live', () => {
    let fs = publishAsTest(state(), env, by('t1'));
    fs = publishAsTest(edit(fs, reword('en03', 'Second try.')), env, by('t2'));
    expect(fs.testVersion!.number).toBe(2);
    expect(fs.versions.map((v) => v.number)).toEqual([2, 1]);
    expect(fs.versions[1]).toMatchObject({ wasTestVersion: true, madeLiveAt: null });
  });
});

describe('publish as live version', () => {
  it('works from a checked draft with no test version', () => {
    const fs = publishAsLive(state(), env, by('t1'), { settings: { onOtherKeyword: 'ignore', runInBackground: false } });
    expect(fs.liveVersion).toMatchObject({ number: 1, madeLiveAt: 't1', wasTestVersion: false });
    expect(fs.settings).toEqual({ onOtherKeyword: 'ignore', runInBackground: false });
    expect(livePlan(fs).from).toBe('none');
  });
  it('promotes the test version when the draft has not moved on from it', () => {
    const tested = publishAsTest(state(), env, by('t1'));
    expect(livePlan(tested)).toEqual({ from: 'test', number: 1, replacesTest: null });
    const fs = publishAsLive(tested, env, by('t2'));
    expect(fs.liveVersion).toMatchObject({ number: 1, createdAt: 't1', madeLiveAt: 't2', wasTestVersion: true });
    expect(fs.testVersion).toBeNull();
    expect(fs.versions).toHaveLength(1);
  });
  it('publishes the changed draft under the next number, and the test version it passes over was never live', () => {
    const edited = edit(publishAsTest(state(), env, by('t1')), reword('en03', 'Changed since the test version.'));
    expect(livePlan(edited)).toEqual({ from: 'draft', number: 2, replacesTest: 1 });
    const fs = publishAsLive(edited, env, by('t2'));
    expect(fs.liveVersion!.number).toBe(2);
    expect(fs.testVersion).toBeNull();
    expect(fs.versions.find((v) => v.number === 1)).toMatchObject({ wasTestVersion: true, madeLiveAt: null });
    // from the Version history row, the test version itself can still be chosen
    expect(publishAsLive(edited, env, by('t2'), { source: 'test' }).liveVersion!.number).toBe(1);
  });
  it('leaves the live version alone while the draft is edited', () => {
    const live = publishAsLive(state(), env, by('t1'));
    const edited = edit(live, reword('en03', 'Only in the draft.'));
    expect(edited.liveVersion).toBe(live.liveVersion);
    expect(edited.liveVersion!.definition.nodes.find((n) => n.id === 'en03')!.config.text).not.toBe('Only in the draft.');
    const again = publishAsLive(edited, env, by('t2'));
    expect(again.liveVersion!.number).toBe(2);
    expect(again.versions.find((v) => v.number === 1)).toMatchObject({ madeLiveAt: 't1', liveUntil: 't2' });
  });
  it('counts the people at a step the new version no longer has', () => {
    const flow = enrolmentFlow('ready');
    expect(strandedBy(flow, { en03: 3 })).toBe(0);
    flow.nodes = flow.nodes.filter((n) => n.id !== 'en03');
    expect(strandedBy(flow, { en03: 3, en05: 4 })).toBe(3);
  });
});

describe('version history', () => {
  let fs = publishAsLive(state(), env, by('t1'));
  fs = publishAsLive(edit(fs, reword('en03', 'Version two.')), env, by('t2'));
  it('going back makes the earlier version live and keeps the one it replaced', () => {
    const back = goBack(fs, 1, by('t3', 'Me'));
    expect(back.liveVersion).toMatchObject({ number: 1, madeLiveAt: 't3', liveUntil: null });
    expect(back.versions.map((v) => v.number)).toEqual([2, 1]);
    expect(back.versions[0]).toMatchObject({ number: 2, liveUntil: 't3' });
    expect(back.draft).toBe(fs.draft);
    expect(() => goBack(fs, 9, by('t3'))).toThrow();
  });
  it('opening a version as the draft changes nothing that is live', () => {
    const opened = openAsDraft(fs, 1, 't3');
    expect(opened.liveVersion).toBe(fs.liveVersion);
    expect(opened.draft).toMatchObject({ baseVersion: 1, changesSinceBase: 0 });
    expect(opened.draft.definition).not.toBe(fs.versions[1].definition);
    expect(summaryLine(opened)).toBe('Live v2');
  });
});

describe('counting changes', () => {
  it('ignores where steps sit on the canvas', () => {
    const live = enrolmentFlow('ready');
    const draft = clone(live);
    draft.nodes[0].x += 400;
    expect(diffFlows(live, draft)).toEqual([]);
    draft.nodes = draft.nodes.filter((n) => n.id !== 'en03');
    draft.nodes.find((n) => n.id === 'en02')!.exits.find((e) => e.name === 'No')!.to = null;
    expect(diffFlows(live, draft).map((c) => c.kind).sort()).toEqual(['removed', 'rerouted']);
  });
});

describe('scenarios for the AI test', () => {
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
});

describe('how far a language is behind the draft', () => {
  const flow = enrolmentFlow('ready');
  it('counts texts with no translation, per language and per step, the way Review does', () => {
    expect(behindOf(flow, 'Hindi')).toMatchObject({ missing: 0, stale: 0 });
    expect(behindOf(flow, 'Marathi').missing).toBe(2);
    const step = flow.nodes.find((n) => behindOf(flow, 'Marathi', n.id).missing)!;
    expect(behindOf(flow, 'Marathi', step.id)).toMatchObject({ missing: 1, stale: 0 });
    expect(behindOf(flow, 'Hindi', step.id).missing).toBe(0);
  });
  it('counts a translation as out of date once its default text has changed', () => {
    const f = clone(flow);
    const n = f.nodes.find((x) => x.type === 'send_msg' && x.config.text && !x.config.useTemplate)!;
    f.i18nSrc = { Hindi: { [`${n.id}.text`]: n.config.text } };
    n.config.text += ' Please reply today.';
    expect(staleKeys(f, 'Hindi', n.id)).toEqual([`${n.id}.text`]);
    expect(behindOf(f, 'Hindi')).toMatchObject({ missing: 0, stale: 1 });
  });
  it('leaves out a language nobody has started', () => {
    expect(langsStarted(flow).sort()).toEqual(['Hindi', 'Marathi']);
    expect(langsStarted({ ...flow, i18n: { Hindi: {}, Punjabi: {} } })).toEqual([]);
  });
});
