// What the publish journey's screens do when a button is pressed: open Review at the right block, show a finding on the
// canvas, publish a test version or a live version, go back, switch flows. Screens call these; the rules themselves are
// the plain functions in src/common/Publish.ts, and everything a backend would do is in src/api/publish.ts.
import { t } from 'i18next';
import { draftTestScenarios, getAssets, getFlowRows, getPeopleInFlow, publishLiveVersion, publishTestVersion, runTestScenarios, setTestLink, suggestAfterTest, type FlowRow } from '../api';
import type { ChatCard, SampleFlowId, TplCategory, TplPart } from '../api/types';
import type { Flow, Revision } from '../common/FlowModel';
import { changedStepIds, check, diffFlows, findingSig, goBack, livePlan, mustFixOf, openAsDraft, publishAsLive, publishAsTest, settled, testKeywordOf, type Finding, type FlowSettings } from '../common/Publish';
import { logged } from '../common/Templates';
import { checkEnvFrom, draftOf, flowStateFrom, freshJourney, ME, useStore, type Journey } from '../store/FlowStore';
import { loadFlow } from './FlowSync';

type S = ReturnType<typeof useStore.getState>;

/* ---------- one set of findings for everyone ---------- */
let last: { key: unknown[]; value: Finding[]; at: number } | null = null;
function checked(s: S) {
  const key = [draftOf(s), s.pub.ignored, s.assets, s.liveKeywords, s.editing];
  if (!last || key.some((k, i) => k !== last!.key[i])) last = { key, value: check(flowStateFrom(s), checkEnvFrom(s), s.pub.ignored), at: Date.now() };
  return last;
}
/** What the checks find in the draft. Worked out once per change, however many surfaces ask; nothing has to be pressed. */
export const currentFindings = (s: S = useStore.getState()) => checked(s).value;
/** When the checks last ran. */
export const checkedAt = (s: S = useStore.getState()) => checked(s).at;

const NONE = new Set<string>();
let lastDiff: { base: Flow; draft: Flow; ids: Set<string> } | null = null;
/** Steps of the draft that differ from the numbered version it started from. */
export function changedSteps(s: S = useStore.getState()): Set<string> {
  const base = s.pub.versions.find((v) => v.number === s.pub.base)?.definition;
  if (!base || s.pub.viewing != null) return NONE;
  if (!lastDiff || lastDiff.base !== base || lastDiff.draft !== s.flow) lastDiff = { base, draft: s.flow, ids: changedStepIds(diffFlows(base, s.flow)) };
  return lastDiff.ids;
}

/* ---------- the action bar ---------- */
/** Review opens the Review panel (checks, AI test). Publish opens the Publish panel (publish buttons, live and test version). */
export function openReview(block: 'top' | 'ai' | 'publish' | 'test' = 'top') {
  const st = useStore.getState();
  st.set({ side: block === 'publish' || block === 'test' ? 'publish' : 'review', reviewFocus: { block, tick: st.reviewFocus.tick + 1 } });
}
/** Preview draft always runs the draft, errors included. */
export function previewDraft() {
  const st = useStore.getState();
  if (st.pub.viewing != null) st.view(null);
  useStore.getState().set({ tryRun: { kind: 'draft' } });
}
/** Open the test link: the simulated phone or web chat runs the frozen test version. */
export function openTestLink() {
  const st = useStore.getState();
  if (st.pub.testVersion) st.set({ tryRun: { kind: 'test' } });
}

/* ---------- check rows ---------- */
/** A row was clicked: centre the canvas on the step, outline it, and open its editor. The panel stays open. */
export function showFinding(f: Finding, stepId = f.stepIds[0]) {
  const st = useStore.getState();
  if (st.pub.viewing != null) st.view(null);
  if (f.target === 'settings' || !stepId) return useStore.getState().set({ sheet: 'settings' });
  const now = useStore.getState();
  now.set({ highlight: { stepIds: f.stepIds, level: f.level }, side: 'review', editing: { id: stepId } });
  now.select(stepId, true);
}
/** "Show me" on the nudge above the publish buttons: the first thing that must be fixed. */
export function showFirstMustFix() {
  const first = mustFixOf(currentFindings())[0];
  if (!first) return;
  document.querySelector('[data-testid=must-fix]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  showFinding(first);
}
/** "ignore this": move "Worth a look" findings to the ignored list. Each comes back if its step changes. */
export function ignoreFindings(findings: Finding[]) {
  const st = useStore.getState();
  const flow = settled(draftOf(st));
  st.setPub({ ignored: { ...st.pub.ignored, ...Object.fromEntries(findings.map((f) => [f.key, findingSig(flow, f)])) } });
}
export function bringBack(f: Finding) {
  const st = useStore.getState();
  const { [f.key]: _gone, ...rest } = st.pub.ignored;
  st.setPub({ ignored: rest });
}

/* ---------- AI test ---------- */
/** "Let AI test this flow": the run happens in the Glific AI panel. Review only keeps a one-line record of it. The AI reports; it changes nothing. */
export async function runAiTest() {
  const st = useStore.getState();
  if (st.pub.viewing != null) st.view(null);
  const { flow, assets, sampleContacts } = useStore.getState();
  st.set({ side: 'assistant' });
  st.say({ from: 'user', text: t('Test this flow') });
  const id = st.say({ from: 'ai', text: t('Reading the flow and drafting test scenarios.'), card: { kind: 'ai_test', stage: 1, scenarios: [], suggestions: [] } });
  const update = (text: string, card: Extract<ChatCard, { kind: 'ai_test' }>) => useStore.setState((s) => ({ chat: s.chat.map((m) => (m.id === id ? { ...m, text, card } : m)) }));
  const drafted = await draftTestScenarios(flow, assets);
  update(t('Running the scenarios against your draft, in simulation. Nothing reaches real contacts.'), { kind: 'ai_test', stage: 2, scenarios: drafted, suggestions: [] });
  const scenarios = await runTestScenarios(flow, assets, drafted, sampleContacts[0]);
  update(t('Writing up the results.'), { kind: 'ai_test', stage: 3, scenarios, suggestions: [] });
  const suggestions = await suggestAfterTest(flow);
  const passed = scenarios.filter((s) => s.result === 'pass').length;
  const summary = passed === scenarios.length
    ? t('All {{n}} scenarios ran to the end. I have {{s}} suggestions. Select one to see the step, then change it in the editor, or ask me for help here.', { n: scenarios.length, s: suggestions.length })
    : t('{{p}} of {{n}} scenarios ran to the end; {{f}} stopped early. I have {{s}} suggestions. Select one to see the step, then change it in the editor, or ask me for help here.', { p: passed, n: scenarios.length, f: scenarios.length - passed, s: suggestions.length });
  update(summary, { kind: 'ai_test', stage: 4, scenarios, suggestions });
  useStore.getState().setPub({ aiTest: { ranAt: Date.now(), scenarios: scenarios.length, suggestions: suggestions.length } });
}

/* ---------- publishing ---------- */
const by = (note = '') => ({ by: ME, at: new Date().toISOString(), note });

/** Publish as test version: freeze the draft under the next number. It replaces the test version there is. */
export async function publishTest(note: string) {
  if (useStore.getState().pub.viewing != null) useStore.getState().view(null);
  const s = useStore.getState();
  const next = publishAsTest(flowStateFrom(s), checkEnvFrom(s), by(note));
  await publishTestVersion(next.draft.definition.uuid, next.testVersion!.number, next.testKeyword!);
  useStore.getState().adopt(next);
  return next.testVersion!;
}
/** The test link switch. Off, the link and the test keyword do nothing; on again, the same link works. */
export function switchTestLink(on: boolean) {
  const st = useStore.getState();
  void setTestLink(st.flow.uuid, on);
  st.setPub({ testLinkEnabled: on });
}
/** Publish as live version. A person presses this; nothing calls it by itself. */
export async function publishLive(opts: { settings?: FlowSettings; source?: 'test'; note?: string } = {}) {
  if (useStore.getState().pub.viewing != null) useStore.getState().view(null);
  const s = useStore.getState();
  const next = publishAsLive(flowStateFrom(s), checkEnvFrom(s), by(opts.note), opts);
  await publishLiveVersion(next.draft.definition.uuid, next.liveVersion!.number);
  const people = await getPeopleInFlow(next.liveVersion!.definition);
  const st = useStore.getState();
  if (opts.settings) st.commit('Edited flow settings', (f) => { f.settings.ignoreKeywords = opts.settings!.onOtherKeyword === 'ignore'; f.settings.background = opts.settings!.runInBackground; });
  // the commit above only mirrors the two answers into the flow file; it is not a change to the flow
  useStore.getState().adopt({ ...next, draft: { ...next.draft, definition: useStore.getState().flow } });
  useStore.getState().setPub({ activeContacts: people.total, peopleAt: people.at });
  return next.liveVersion!;
}
/** What "Publish as live version" would publish right now. */
export const currentLivePlan = (source?: 'test') => livePlan(flowStateFrom(useStore.getState()), source);

/** "Go back to this version": an earlier version becomes the live one again. */
export async function goBackTo(number: number) {
  const s = useStore.getState();
  const next = goBack(flowStateFrom(s), number, by());
  await publishLiveVersion(next.draft.definition.uuid, number);
  useStore.getState().adopt(next);
  useStore.getState().notify(t('Version {{n}} is live again. The version it replaced is still in Version history.', { n: number }));
}
/** "Open as draft": the draft starts again from a numbered version. */
export function openVersionAsDraft(number: number) {
  const s = useStore.getState();
  s.adopt(openAsDraft(flowStateFrom(s), number, new Date().toISOString()));
  useStore.getState().notify(t('Version {{n}} is open as the draft. Nothing that is live has changed.', { n: number }));
}

/* ---------- templates ---------- */
/**
 * What happens when WhatsApp decides on a template, or on one of its languages. Called by the prototype's
 * "play WhatsApp's decision" buttons; the backend would call it on an event.
 * `category`: WhatsApp approved it, but in this category instead of the one asked for.
 */
export function templateDecided(name: string, approved: boolean, opts: { reason?: string; part?: TplPart; category?: TplCategory; lang?: string } = {}) {
  const st = useStore.getState();
  const before = st.assets.templates.find((x) => x.name === name);
  if (!before) return;
  if (opts.lang) {
    const lang = opts.lang;
    st.mutAssets((a) => {
      const tpl = a.templates.find((x) => x.name === name)!;
      const l = tpl.langs.find((x) => x.lang === lang);
      if (!l) return;
      l.status = approved ? 'Approved' : 'Rejected'; l.decidedAt = Date.now(); l.reason = approved ? undefined : opts.reason || 'The translation does not say the same thing as the original.';
      tpl.history = logged(tpl, approved ? t('{{language}} approved by WhatsApp', { language: lang }) : t('{{language}} rejected by WhatsApp', { language: lang }));
    });
    st.notify(approved ? t('WhatsApp approved the {{language}} version of {{name}}.', { language: lang, name }) : t('WhatsApp rejected the {{language}} version of {{name}}. Open the template to fix it.', { language: lang, name }));
    return;
  }
  const moved = approved && opts.category && opts.category !== before.category ? opts.category : undefined;
  st.mutAssets((a) => {
    const tpl = a.templates.find((x) => x.name === name)!;
    const log = [...logged(tpl, approved ? t('Approved by WhatsApp') : t('Rejected by WhatsApp'))];
    tpl.status = approved ? 'Approved' : 'Rejected'; tpl.decidedAt = Date.now();
    tpl.reason = approved ? undefined : opts.reason || 'The message reads like a promotion but was submitted as a utility message.';
    tpl.reasonPart = approved ? undefined : opts.part || (opts.reason ? undefined : 'category');
    if (moved) { log.push({ at: Date.now(), text: t('WhatsApp changed the category from {{from}} to {{to}}', { from: tpl.category, to: moved }) }); tpl.categoryChange = { from: tpl.category, at: Date.now() }; tpl.category = moved; }
    tpl.history = log;
  });
  st.notify(moved ? t('WhatsApp approved the template {{name}}, but as {{to}} instead of {{from}}.', { name, to: moved, from: before.category })
    : approved ? t('WhatsApp approved the template {{name}}.', { name }) : t('WhatsApp rejected the template {{name}}. Open it to see why and fix it.', { name }));
}

/** WhatsApp moved an approved template to another category. It keeps sending; only the price and limits change. */
export function templateRecategorised(name: string, to: TplCategory) {
  const st = useStore.getState();
  const before = st.assets.templates.find((x) => x.name === name);
  if (!before || before.category === to) return;
  st.mutAssets((a) => {
    const tpl = a.templates.find((x) => x.name === name)!;
    tpl.history = logged(tpl, t('WhatsApp changed the category from {{from}} to {{to}}', { from: tpl.category, to }));
    tpl.categoryChange = { from: tpl.categoryChange && !tpl.categoryChange.accepted ? tpl.categoryChange.from : tpl.category, at: Date.now() };
    tpl.category = to;
  });
  st.notify(t('WhatsApp moved the template {{name}} from {{from}} to {{to}}. It still sends, at the {{to}} price.', { name, from: before.category, to }));
}

/* ---------- opening flows ---------- */
type Shelved = { flow: Flow; pub: Journey; past: Flow[]; future: Flow[]; revisions: Revision[] };
/** Flows opened earlier in this visit, so coming back to one finds it as it was left. */
const shelf = new Map<string, Shelved>();
const SAMPLE_KEY: Record<string, string> = { registration: 'Registration', 'large-survey': 'Feedback survey (large)', 'web-clinic': 'Clinic finder (web)' };

function open(next: Shelved) {
  const s = useStore.getState();
  if (s.pub.viewing != null) s.view(null);
  const now = useStore.getState();
  shelf.set(now.flow.name, { flow: now.flow, pub: now.pub, past: now.past, future: now.future, revisions: now.revisions });
  useStore.setState({ ...next, selectedId: null, editing: null, highlight: null, sheet: null, tryRun: null, chat: [], lang: 'base', page: 'editor', side: 'review' });
}
/** Open one of the sample flows, as it was left if it was opened before. */
export async function openSample(id: SampleFlowId) {
  const kept = shelf.get(SAMPLE_KEY[id] || '');
  if (kept) return open(kept);
  open({ flow: await loadFlow(id), pub: freshJourney(), past: [], future: [], revisions: [] });
}
export function openShelved(name: string) {
  const kept = shelf.get(name);
  if (kept) open(kept);
  return !!kept;
}

/** The flows list: the flow that is open, flows opened earlier, and the rest of the account. */
export async function flowRows(): Promise<FlowRow[]> {
  return (await getFlowRows()).filter((r) => r.name !== draftOf(useStore.getState()).name);
}
export const shelved = (name: string) => shelf.get(name);
export const shelvedNames = () => [...shelf.keys()];
/** A template the flow uses, by status. For the prototype's "play WhatsApp's decision" buttons. */
export const templateInUse = (status?: string) => { const s = useStore.getState(); const names = s.flow.nodes.map((n) => n.config.template).filter(Boolean); return s.assets.templates.find((x) => names.includes(x.name) && (!status || x.status === status))?.name; };
/** Every test keyword in the account: this flow's, while it has a test version, and those of the other flows. */
export async function testKeywords(): Promise<{ keyword: string; flow: string; on: boolean }[]> {
  const s = useStore.getState();
  const own = s.pub.testVersion ? [{ keyword: testKeywordOf(s.pub.testVersion.definition), flow: draftOf(s).name, on: s.pub.testLinkEnabled }] : [];
  return [...own, ...(await flowRows()).filter((r) => r.test != null).map((r) => ({ keyword: testKeywordOf({ name: r.name, keywords: r.keywords.join(',') }), flow: r.name, on: true }))];
}

/* ---------- prototype only ---------- */
export type JumpState = 'must_fix' | 'checks_passed' | 'test' | 'live' | 'live_draft' | 'live_test';
export const JUMP_STATES: [JumpState, string][] = [
  ['must_fix', t('Draft with “Must fix” items')], ['checks_passed', t('Draft, checks passed')], ['test', t('Test version published')],
  ['live', t('Live')], ['live_draft', t('Live, with a changed draft')], ['live_test', t('Live, with a newer test version')],
];

/** Put the Enrolment sample into one of the states of the journey, so each can be reviewed without walking there. */
export async function jumpTo(state: JumpState) {
  shelf.clear();
  const [flow, assets] = await Promise.all([loadFlow(state === 'must_fix' ? 'enrolment' : 'enrolment-ready'), getAssets()]);
  useStore.setState({ flow, assets, pub: freshJourney(), past: [], future: [], revisions: [], selectedId: null, editing: null, highlight: null, sheet: null, tryRun: null, chat: [], lang: 'base', page: 'editor', side: 'review', toasts: [], notifications: [] });
  if (state === 'must_fix' || state === 'checks_passed') return;
  const st = () => useStore.getState();
  const env = () => checkEnvFrom(st());
  /** A moment some days ago, at a time of day. */
  const on = (daysAgo: number, h: number, m: number) => { const d = new Date(Date.now() - daysAgo * 86400000); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const reword = (id: string, text: string) => st().commit('Saved Send Message', (f) => { f.nodes.find((n) => n.id === id)!.config.text = text; });
  if (state === 'test') return st().adopt(publishAsTest(flowStateFrom(st()), env(), { by: ME, at: new Date(Date.now() - 20 * 60000).toISOString(), note: 'First version for the team to try' }));
  // a short history: version 1 went live, version 2 was only ever a test version, version 3 is live now
  st().adopt(publishAsLive(flowStateFrom(st()), env(), { by: 'Lata', at: on(12, 16, 10), note: 'First launch' }, { settings: { onOtherKeyword: 'switch', runInBackground: false } }));
  reword('en03', 'No problem. Send ENROL whenever you would like to join.');
  st().adopt(publishAsTest(flowStateFrom(st()), env(), { by: 'Arman', at: on(6, 10, 5), note: 'Friendlier goodbye' }));
  reword('en01', 'Namaste @contact.name! Would you like weekly nutrition tips from Protsahan?');
  st().adopt(publishAsLive(flowStateFrom(st()), env(), { by: 'Lata', at: on(2, 11, 20), note: 'Shorter welcome' }));
  const people = await getPeopleInFlow(st().flow);
  st().setPub({ activeContacts: people.total, peopleAt: people.at });
  if (state === 'live_draft') st().removeNode('en03'); // 3 people are at this step
  if (state === 'live_test') {
    reword('en11', 'Thank you, @contact.name. You are in! Your first tip arrives in two days.');
    st().adopt(publishAsTest(flowStateFrom(st()), env(), { by: ME, at: new Date(Date.now() - 45 * 60000).toISOString(), note: 'Warmer thank-you message' }));
  }
  useStore.setState({ past: [], future: [], revisions: [] });
}

/* ---------- the canvas outline follows the findings ---------- */
// Once a step is fixed (and its editor closed), its "Must fix" outline goes: an outline with no finding behind it would be a false alarm.
useStore.subscribe((s, before) => {
  if (!s.highlight || s.editing || (s.flow === before.flow && s.editing === before.editing && s.assets === before.assets)) return;
  const { stepIds, level } = s.highlight;
  if (!currentFindings(s).some((f) => f.level === level && !f.ignored && f.stepIds.some((id) => stepIds.includes(id)))) useStore.setState({ highlight: null });
});
