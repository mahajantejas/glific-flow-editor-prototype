// Everything the journey to live asks the outside world for: other flows and their keywords, test sends, testers,
// scenario runs and the AI review. Today each function answers from src/fixtures or from the flow in memory, after a
// short pause. docs/integration-notes.md says what each one stands in for.
import { t } from 'i18next';
import { makeNode, type AiOp, type Flow, type FlowNode } from '../common/FlowModel';
import { endings, replyPaths, runScenario, scenarioName, settled, type Finding, type Scenario } from '../common/Publish';
import { isRouter } from '../common/StepRegistry';
import { otherFlows, REVIEW_SCRIPT, sinceStats, testers, type FlowRow } from '../fixtures/publish';
import type { Assets, SampleContact } from './types';

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const id = () => Math.random().toString(16).slice(2, 8);
export type { FlowRow };

/** The other flows in the account, for the flows list. */
export const getFlowRows = async (): Promise<FlowRow[]> => otherFlows();
/** Every keyword that already starts a live flow. Checked as a keyword is typed. */
export const getLiveKeywords = async (): Promise<{ keyword: string; flow: string }[]> => otherFlows().filter((f) => f.status === 'live').flatMap((f) => f.keywords.map((keyword) => ({ keyword, flow: f.name })));
/** Staff who can be invited to try a draft. */
export const getTesters = async () => testers();

/* ---------- trying a draft ---------- */
/** A one-time code that starts a draft on WhatsApp for one person. It is not a keyword and attaches nothing to the flow. */
// TODO(engineering): whether a draft can run for specific numbers on WhatsApp while another version is live.
export async function createTryCode(_flowUuid: string | undefined): Promise<{ code: string; link: string; expiresInHours: number }> {
  const code = `try ${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  return { code, link: `https://wa.me/919876543210?text=${encodeURIComponent(code)}`, expiresInHours: 24 };
}
/** Send the draft to the user's own WhatsApp number. */
// TODO(engineering): whether test runs can be flagged out of results, exports and profile updates.
export async function sendDraftToMyWhatsApp(_flowUuid: string | undefined): Promise<{ sent: boolean }> {
  await pause(500);
  return { sent: true };
}
/** Invite staff to try the draft. Answers once the invitations are out. */
export async function inviteTesters(_flowUuid: string | undefined, _invite: { people: string[]; language: string; contactId: string; days: number; note: string }): Promise<{ link: string }> {
  await pause(500);
  return { link: `https://glific.example/try/${id()}` };
}
/** What an invited tester did, once they have tried. Here: after a few seconds, the first tester walks two paths and leaves one note. */
export async function waitForTester(flow: Flow, assets: Assets): Promise<{ pathKeys: string[]; note: { stepId: string; text: string } | null }> {
  await pause(6000);
  const paths = replyPaths(flow, assets, 6).slice(0, 2);
  const pathKeys = paths.map((p) => runScenario(flow, assets, p).sim.endKey).filter((k): k is string => !!k);
  const step = settled(flow).nodes.find((n) => n.type === 'send_interactive_msg') || settled(flow).nodes[0];
  return { pathKeys, note: step ? { stepId: step.id, text: 'The buttons are clear, but I was not sure what happens if I type my answer instead of tapping.' } : null };
}

/* ---------- scenarios ---------- */
/** Four conversations worth checking, proposed from the flow. Here: paths found by walking it, most of them ones that work. */
export async function proposeScenarios(flow: Flow, assets: Assets): Promise<Scenario[]> {
  await pause(500);
  const paths = replyPaths(flow, assets).map((p) => ({ ...p, ok: runScenario(flow, assets, p).result === 'pass' }));
  const pick = [...paths.filter((p) => p.ok).slice(0, paths.some((p) => !p.ok) ? 3 : 4), ...paths.filter((p) => !p.ok).slice(0, 1)];
  return pick.map((p) => ({ id: id(), name: scenarioName(p.said), replies: p.replies, result: 'not_run' as const }));
}
/** Run saved scenarios against the draft. */
export async function runScenarios(flow: Flow, assets: Assets, scenarios: Scenario[], as?: SampleContact): Promise<Scenario[]> {
  await pause(700);
  return scenarios.map((s) => { const r = runScenario(flow, assets, s, as); return { ...s, result: r.result, failedStepId: r.failedStepId }; });
}
/** The endings a set of scenarios reaches, to count them as paths tried. */
export const scenarioEndings = (flow: Flow, assets: Assets, scenarios: Scenario[]) => { const ends = new Set(endings(flow)); return [...new Set(scenarios.map((s) => runScenario(flow, assets, s).sim.endKey).filter((k): k is string => !!k && ends.has(k)))]; };

/* ---------- AI ---------- */
export const AI_PASSES: { id: string; label: string }[] = [
  { id: 'job', label: t('Does it do the job') },
  { id: 'clear', label: t('Clear for the reader') },
  { id: 'languages', label: t('Languages') },
  { id: 'whatsapp', label: t('WhatsApp rules and cost') },
  { id: 'safe', label: t('Safe and respectful') },
  { id: 'maintain', label: t('Easy to maintain') },
];

/** One pass of the AI review. Suggestions never block, and each is a proposal to apply or dismiss. */
export async function reviewPass(source: Flow, pass: string, _purpose: string): Promise<Finding[]> {
  await pause(650 + Math.random() * 500);
  const flow = settled(source);
  const messages = flow.nodes.filter((n) => (n.type === 'send_msg' || n.type === 'send_interactive_msg') && !n.config.useTemplate && n.config.text);
  const waits = flow.nodes.filter((n) => n.type === 'wait_for_response');
  const templates = flow.nodes.filter((n) => n.config.useTemplate);
  const at = (list: FlowNode[], i: number) => list[i < 0 ? list.length + i : Math.min(i, list.length - 1)];
  const label = AI_PASSES.find((p) => p.id === pass)?.label || pass;
  return (REVIEW_SCRIPT[pass] || []).flatMap((s, i): Finding[] => {
    const n = at(s.step.kind === 'message' ? messages : s.step.kind === 'wait' ? waits : templates, s.step.index);
    if (!n) return [];
    const text = s.rewrite && n.config.text ? s.rewrite(n.config.text) : undefined;
    return [{ code: `ai_${pass}`, level: 'suggestion', key: `ai_${pass}:${i}`, stepIds: [n.id], title: s.title, why: s.why, fixLabel: t('Apply'), pass: label, ...(text && text !== n.config.text ? { patch: { text } } : {}) }];
  });
}

/** A proposed repair for every reply that leads nowhere: an unexpected reply gets a "please choose" message that returns to the question, a named reply gets a closing message. */
export async function proposeReplyFixes(source: Flow): Promise<{ ops: AiOp[]; label: string; count: number }> {
  await pause(700);
  const flow = settled(source);
  const ops: AiOp[] = [];
  for (const n of flow.nodes.filter((x) => isRouter(x.type))) {
    const dead = n.exits.filter((e) => !e.to).map((e) => e.name);
    if (!dead.length) continue;
    let col = 1;
    if (dead.includes('Other')) {
      const again = makeNode('send_msg', n.x + 340 * col++, n.y, { text: 'Sorry, I did not understand that. Please choose one of the options.' });
      again.exits[0].to = n.id;
      ops.push({ op: 'add', node: again }, { op: 'connect', from: n.id, exit: 'Other', to: again.id });
    }
    const named = dead.filter((d) => d !== 'Other');
    if (named.length) {
      const close = makeNode('send_msg', n.x + 340 * col, n.y, { text: 'Thank you. We have noted your answer and will be in touch soon.' });
      ops.push({ op: 'add', node: close }, ...named.map((exit): AiOp => ({ op: 'connect', from: n.id, exit, to: close.id })));
    }
  }
  return { ops, label: 'AI: gave every reply somewhere to go', count: ops.filter((o) => o.op === 'add').length };
}

/* ---------- depends on ---------- */
/** Call a webhook once to see whether it answers. */
export async function testWebhook(url: string): Promise<{ ok: boolean; ms: number }> {
  await pause(700);
  return { ok: /^https?:\/\//.test(url), ms: 380 };
}

/* ---------- after going live ---------- */
/** How many people a send to a collection reaches, and roughly what it costs. */
export async function estimateSend(collection: string): Promise<{ people: number; rupees: number }> {
  const people = 120 + (collection.length * 37) % 400;
  return { people, rupees: Math.round(people * 0.35) };
}
/** Started, completed and errors since the last update, with the same figures for the version before. */
export const getSinceUpdating = async () => sinceStats();
