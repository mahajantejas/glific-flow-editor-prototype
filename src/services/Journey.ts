// What the journey-to-live screens do when a button is pressed: open the right sheet, show a finding on the canvas,
// record a try, switch flows. Screens call these; the rules themselves live in src/common/Publish.ts.
import { t } from 'i18next';
import { getAssets, getFlowRows, proposeReplyFixes, type FlowRow } from '../api';
import type { SampleFlowId } from '../api/types';
import type { Flow, Revision } from '../common/FlowModel';
import { changedStepIds, diffFlows, type Finding, type Stage } from '../common/Publish';
import { autoTranslate, proposeFix } from '../containers/Flow/FlowAssistant/FlowAssistant';
import { canEdit, freshJourney, readinessFrom, stageFrom, useStore, type Journey } from '../store/FlowStore';
import { loadFlow, makeLive } from './FlowSync';

/* ---------- one readiness for everyone ---------- */
let last: { key: unknown[]; value: ReturnType<typeof readinessFrom> } | null = null;
/** The readiness of the flow on screen. Worked out once per change, however many surfaces ask. */
export function currentReadiness(s = useStore.getState()) {
  const key = [s.flow, s.pub, s.assets, s.liveKeywords, s.editing];
  if (!last || key.some((k, i) => k !== last!.key[i])) last = { key, value: readinessFrom(s) };
  return last.value;
}
export const currentStage = (s = useStore.getState()) => stageFrom(s, currentReadiness(s));

const NONE = new Set<string>();
let lastDiff: { live: Flow; draft: Flow; ids: Set<string> } | null = null;
/** Steps of the draft that differ from the live version. */
export function changedSteps(s = useStore.getState()): Set<string> {
  const live = s.pub.liveVersion?.definition;
  if (!live || !s.pub.hasDraft || s.pub.viewing === 'live') return NONE;
  if (!lastDiff || lastDiff.live !== live || lastDiff.draft !== s.flow) lastDiff = { live, draft: s.flow, ids: changedStepIds(diffFlows(live, s.flow)) };
  return lastDiff.ids;
}

/* ---------- the main button ---------- */
export function runStage(stage: Stage) {
  const st = useStore.getState();
  switch (stage.action) {
    case 'add_step': return void st.addNode('send_msg', 200, 80);
    case 'panel': return st.set({ side: 'readiness' });
    case 'pending': st.set({ side: 'readiness' }); return void setTimeout(() => document.querySelector('[data-testid=depends-on]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
    case 'try': return st.set({ sheet: 'try', sheetArg: null });
    case 'go_live': return st.set({ sheet: 'go_live', sheetArg: null });
    case 'update': return st.set({ sheet: 'update', sheetArg: null });
    case 'share': return st.set({ sheet: 'share', sheetArg: null });
    case 'turn_on': return st.set({ sheet: 'turn_off', sheetArg: { on: true } });
  }
}

/* ---------- readiness rows ---------- */
/** "Show me": centre the canvas on the step, outline it, and open its editor. The panel stays open. */
export function showFinding(f: Finding, stepId = f.stepIds[0]) {
  const st = useStore.getState();
  if (st.pub.viewing === 'live' && st.pub.hasDraft) st.view('draft');
  if (f.target === 'settings' || !stepId) return st.set({ sheet: 'settings' });
  const now = useStore.getState();
  now.set({ highlight: { stepIds: f.stepIds, level: f.level }, side: 'readiness', ...(canEdit(now) ? { editing: { id: stepId } } : {}) });
  now.select(stepId, true);
}

/** The row's main action. Most fixes are made by hand in the step; a few have a shortcut. */
export function fixFinding(f: Finding) {
  const st = useStore.getState();
  if (f.code === 'reply_words_narrow') return void proposeFix('synonyms', f.stepIds[0]);
  if (f.code === 'translation_missing') return st.set({ sheet: 'translate' });
  showFinding(f);
}

/** "Fix all with AI": put the proposal on the canvas as ghost steps. Nothing changes until it is applied. */
export async function fixAllWithAi(f: Finding) {
  const st = useStore.getState();
  if (f.code !== 'reply_no_exit') return;
  const fix = await proposeReplyFixes(st.flow);
  if (!fix.ops.length) return;
  useStore.getState().applyAi(fix.ops, fix.label);
  const first = fix.ops.find((o) => o.op === 'add');
  if (first && first.op === 'add') useStore.getState().select(first.node.id, true);
}

/** "This is intended": move an advisory to Set aside. It comes back if the step changes. */
export function setAside(f: Finding, note: string, sig: string) {
  const st = useStore.getState();
  st.setPub({ setAside: { ...st.pub.setAside, [f.key]: { note, sig } } });
}
export function bringBack(f: Finding) {
  const st = useStore.getState();
  const { [f.key]: _gone, ...rest } = st.pub.setAside;
  st.setPub({ setAside: rest });
}
export { autoTranslate };

/* ---------- going live ---------- */
/** Go live now, and show what to do next. */
export async function goLiveNow(note: string) {
  await makeLive(note);
  const st = useStore.getState();
  st.set({ sheet: 'share', sheetArg: { justLive: true } });
}

/** Wait for WhatsApp to approve a template, then go live by itself. */
// TODO(engineering): whether template status arrives as an event that can drive "waiting" and the live dependency checks.
export function goLiveWhenApproved() {
  const st = useStore.getState();
  st.setPub({ status: 'waiting' });
  st.set({ sheet: null, editing: null });
}

/** What happens when WhatsApp decides on a template. Called by the prototype menu; the backend would call it on an event. */
export function templateDecided(name: string, approved: boolean) {
  const st = useStore.getState();
  st.mutAssets((a) => { const tpl = a.templates.find((x) => x.name === name); if (tpl) { tpl.status = approved ? 'Approved' : 'Rejected'; tpl.decidedAt = Date.now(); if (!approved) tpl.reason = 'The message reads like a promotion but was submitted as a utility message.'; } });
  st.notify(approved ? t('WhatsApp approved the template {{name}}.', { name }) : t('WhatsApp rejected the template {{name}}.', { name }));
  const now = useStore.getState();
  const uses = now.flow.nodes.some((n) => n.config.template === name);
  if (now.pub.status === 'waiting' && uses) {
    if (approved) void makeLive(t('Went live when WhatsApp approved {{name}}', { name })).then(() => useStore.getState().notify(t('{{flow}} went live automatically.', { flow: now.flow.name })));
    else { now.setPub({ status: 'not_live' }); now.notify(t('{{flow}} did not go live: the template must be replaced first.', { flow: now.flow.name })); }
  } else if (now.pub.status === 'live' && !now.pub.hasDraft && uses && !approved) now.notify(t('A problem appeared on the live flow {{flow}}. Open the readiness panel to see it.', { flow: now.flow.name }));
}

/* ---------- opening flows ---------- */
type Shelved = { flow: Flow; pub: Journey; past: Flow[]; future: Flow[]; revisions: Revision[] };
/** Flows opened earlier in this visit, so coming back to one finds it as it was left. */
const shelf = new Map<string, Shelved>();
const SAMPLE_KEY: Record<string, string> = { registration: 'Registration', 'large-survey': 'Feedback survey (large)' };

function open(next: Shelved) {
  const s = useStore.getState();
  shelf.set(s.flow.name, { flow: s.flow, pub: s.pub, past: s.past, future: s.future, revisions: s.revisions });
  useStore.setState({ ...next, selectedId: null, editing: null, highlight: null, sheet: null, tryRun: null, chat: [], lang: 'base', page: 'editor', side: 'readiness' });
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
  return (await getFlowRows()).filter((r) => r.name !== useStore.getState().flow.name);
}
export const shelved = (name: string) => shelf.get(name);
export const shelvedNames = () => [...shelf.keys()];
/** Bring one of the pending templates the flow uses to a decision, or make a live flow's template fail. Prototype only. */
export const templateInUse = (status?: string) => { const s = useStore.getState(); const names = s.flow.nodes.map((n) => n.config.template).filter(Boolean); return s.assets.templates.find((x) => names.includes(x.name) && (!status || x.status === status))?.name; };

/* ---------- prototype only ---------- */
export type JumpState = 'fix' | 'try' | 'ready' | 'waiting' | 'live' | 'live_draft_fix' | 'live_draft' | 'off';
export const JUMP_STATES: [JumpState, string][] = [
  ['fix', t('Not live yet · 3 to fix')], ['try', t('Not live yet · ready to try')], ['ready', t('Not live yet · ready')], ['waiting', t('Waiting for WhatsApp')],
  ['live', t('Live')], ['live_draft_fix', t('Live · changes not live yet · 1 to fix')], ['live_draft', t('Live · changes not live yet')], ['off', t('Turned off')],
];

/** Put the Enrolment sample into one of the eight states of the pill, so each can be reviewed without walking there. */
export async function jumpTo(state: JumpState) {
  shelf.clear();
  const variant: SampleFlowId = state === 'fix' ? 'enrolment' : state === 'waiting' ? 'enrolment-pending' : 'enrolment-ready';
  const [flow, assets] = await Promise.all([loadFlow(variant), getAssets()]);
  useStore.setState({ flow, assets, pub: freshJourney(), past: [], future: [], revisions: [], selectedId: null, editing: null, highlight: null, sheet: null, tryRun: null, chat: [], lang: 'base', page: 'editor', side: 'readiness', toasts: [], notifications: [] });
  const st = () => useStore.getState();
  if (state === 'fix' || state === 'try') return;
  st().addTry({ kind: 'editor', pathKeys: ['en13:Next', 'en03:Next'] });
  if (state === 'ready') return;
  st().setPub({ settings: { onOtherKeyword: 'switch', runInBackground: false } });
  if (state === 'waiting') return st().setPub({ status: 'waiting' });
  st().setPub({ starts: { word: true, send: true, flow: true } });
  st().goLive(t('First launch'));
  st().setPub({ activeContacts: 42 });
  if (state === 'off') return st().setPub({ status: 'off' });
  if (state === 'live') return;
  st().makeChanges();
  if (state === 'live_draft') st().commit('Saved Send Message', (f) => { f.nodes.find((n) => n.id === 'en11')!.config.text = 'Thank you, @contact.name. You are in! Your first tip arrives in two days.'; });
  else st().commit('Saved Send Message', (f) => { f.nodes.find((n) => n.id === 'en04')!.config.text = 'Which village do you live in? Our records show your block as @contact.fields.block.'; });
}
