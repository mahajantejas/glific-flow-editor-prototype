// Everything the publish journey asks the outside world for: other flows and their keywords, where a test link points,
// publishing a test version or a live version, who is in the flow now, and the AI test. This is the one module that
// mocks backend behaviour for the journey: each function answers from src/fixtures or from the flow in memory, after a
// short pause, and each is marked TODO(engineering). docs/integration-notes.md says what each one stands in for.
import type { Flow, FlowNode } from '../common/FlowModel';
import { replyPaths, runScenario, scenarioName, settled, type Scenario } from '../common/Publish';
import { AI_TEST_SCRIPT, ORG, otherFlows, type FlowRow } from '../fixtures/publish';
import type { Assets, SampleContact } from './types';

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const id = () => Math.random().toString(16).slice(2, 8);
export type { FlowRow };

/** The other flows in the account, for the flows list. */
// TODO(engineering): the flows list needs each flow's live version, test version and count of draft changes.
export const getFlowRows = async (): Promise<FlowRow[]> => otherFlows();
/** Every keyword that already starts a live flow. Checked as a keyword is typed. */
// TODO(engineering): keyword lookup across the organisation's live flows.
export const getLiveKeywords = async (): Promise<{ keyword: string; flow: string }[]> => otherFlows().filter((f) => f.live != null).flatMap((f) => f.keywords.map((keyword) => ({ keyword, flow: f.name })));

/* ---------- links ---------- */
/** Where the test link points. WhatsApp: opens WhatsApp with the test keyword typed in. Web: the web channel running the test version. */
// TODO(engineering): the organisation's WhatsApp number and the address of its web channel.
export const testLinkFor = (channel: 'whatsapp' | 'web', testKeyword: string): string =>
  channel === 'web' ? `${ORG.webChat}?start=${encodeURIComponent(testKeyword)}` : `https://wa.me/${ORG.whatsappNumber}?text=${encodeURIComponent(testKeyword)}`;
/** The link end users get for a live flow. */
export const shareLinkFor = (channel: 'whatsapp' | 'web', keyword: string): string =>
  channel === 'web' ? `${ORG.webChat}?start=${encodeURIComponent(keyword)}` : `https://wa.me/${ORG.whatsappNumber}?text=${encodeURIComponent(keyword)}`;

/* ---------- publishing ---------- */
/** Freeze version `number` as the flow's test version and attach the test keyword to it. */
// TODO(engineering): running a test version on a test keyword while another version is live.
export async function publishTestVersion(_flowUuid: string | undefined, _number: number, _testKeyword: string): Promise<{ ok: boolean }> {
  await pause(350);
  return { ok: true };
}
/** Turn the test link on or off. Off, the test keyword does not respond; on again, the same link works. */
// TODO(engineering): a test keyword that can be switched off without being removed.
export async function setTestLink(_flowUuid: string | undefined, _on: boolean): Promise<{ ok: boolean }> {
  return { ok: true };
}
/** Make version `number` the one end users are on. */
// TODO(engineering): moving people mid-flow to the new version, and stopping the flow for those on a removed step.
export async function publishLiveVersion(_flowUuid: string | undefined, _number: number): Promise<{ ok: boolean }> {
  await pause(450);
  return { ok: true };
}
/** How many people are in the live flow now, and which steps some of them are at. Here: 42 people, 3 of them at one step. */
// TODO(engineering): the count of contacts in a flow, by the step each one is at.
export async function getPeopleInFlow(live: Flow): Promise<{ total: number; at: Record<string, number> }> {
  const step = live.nodes.find((n) => n.id === 'en03') || live.nodes[2];
  return { total: 42, at: step ? { [step.id]: 3 } : {} };
}

/* ---------- AI test ---------- */
/** Step 1 of the AI test: test scenarios in plain words, drafted from the flow. Here: paths found by walking it, one of them a path that fails if there is one. */
// TODO(engineering): Glific AI drafts the scenarios.
export async function draftTestScenarios(flow: Flow, assets: Assets): Promise<Scenario[]> {
  await pause(900);
  const paths = replyPaths(flow, assets).map((p) => ({ ...p, ok: runScenario(flow, assets, p).result === 'pass' }));
  const bad = paths.filter((p) => !p.ok).slice(0, 1);
  const pick = [...paths.filter((p) => p.ok).slice(0, 4 - bad.length), ...bad];
  return pick.map((p) => ({ id: id(), name: scenarioName(p.said), replies: p.replies, result: 'not_run' as const }));
}
/** Step 2: run the scenarios against the draft, in simulation. Nothing reaches real contacts. */
// TODO(engineering): Glific AI runs the scenarios against the draft.
export async function runTestScenarios(flow: Flow, assets: Assets, scenarios: Scenario[], as?: SampleContact): Promise<Scenario[]> {
  await pause(1100);
  return scenarios.map((s) => { const r = runScenario(flow, assets, s, as); return { ...s, result: r.result, failedStepId: r.failedStepId, reason: r.reason }; });
}
export type AiSuggestion = { title: string; why: string; stepId: string };
/** Step 3: what the AI suggests after the run. It reports; the user edits. Here: a fixed list. */
// TODO(engineering): Glific AI writes the summary and the suggestions.
export async function suggestAfterTest(source: Flow): Promise<AiSuggestion[]> {
  await pause(700);
  const flow = settled(source);
  const messages = flow.nodes.filter((n) => (n.type === 'send_msg' || n.type === 'send_interactive_msg') && !n.config.useTemplate && n.config.text);
  const waits = flow.nodes.filter((n) => n.type === 'wait_for_response');
  const at = (list: FlowNode[], i: number) => list[i < 0 ? list.length + i : Math.min(i, list.length - 1)];
  return AI_TEST_SCRIPT.flatMap((s) => { const n = at(s.step.kind === 'message' ? messages : waits, s.step.index); return n ? [{ title: s.title, why: s.why, stepId: n.id }] : []; });
}

/* ---------- after publishing as live ---------- */
/** How many people a send to a collection reaches, and roughly what it costs. */
// TODO(engineering): collection size and the price of the first message.
export async function estimateSend(collection: string): Promise<{ people: number; rupees: number }> {
  const people = 120 + (collection.length * 37) % 400;
  return { people, rupees: Math.round(people * 0.35) };
}
