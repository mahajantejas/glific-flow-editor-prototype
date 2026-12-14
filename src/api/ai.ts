// Everything the editor asks an AI for. Today each function answers from a script, after a short pause
// so the interface behaves as it will with a live model. docs/integration-notes.md says what each stands in for.
// Proposed changes always come back as edit operations (add / update / connect / remove), the same ones
// a live model would emit, so the scripts can be replaced without changing the interface.
import { explain, reachable } from '../common/FlowEngine';
import { makeNode, uid, type AiOp, type Flow } from '../common/FlowModel';
import { DEFS, isReq, isRouter, type Rule } from '../common/StepRegistry';
import registration from '../fixtures/flows/registration.json';
import { fromGlific } from '../services/GlificFlowJson';
import { emptyAssets, type AssistantReply, type Assets, type FixProposal, type MessageDraft, type StepAnswer, type TemplateDraft, type StepContext, type StepQuestion } from './types';

type Ctx = StepContext;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const rule = (op: string, value: string, category: string, value2?: string): Rule => ({ id: uid(), op, value, category, value2 });

/** "Build the next part of this flow": baby-age question, save it, log to the sheet, hand over to weekly tips. */
function buildOps(flow: Flow): { ops: AiOp[]; review: { text: string; nodeId: string }[] } {
  const ops: AiOp[] = [];
  let base = flow;
  if (!flow.nodes.length) {
    base = fromGlific(structuredClone(registration), 0, emptyAssets()).flow;
    for (const n of base.nodes) ops.push({ op: 'add', node: n });
  }
  const seen = reachable(base);
  const tail = base.nodes.filter((n) => seen.has(n.id) && n.exits.length === 1 && !n.exits[0].to).sort((a, b) => b.y - a.y)[0] || base.nodes[base.nodes.length - 1];
  const x = tail?.x ?? 200;
  const y = (tail?.y ?? 0) + 190;
  const ask = makeNode('send_msg', x, y, { text: 'One more question, @contact.name. How old is your baby in months? If you are expecting, reply 0.' });
  const wait = makeNode('wait_for_response', x, y + 190, { rules: [rule('has_number_between', '0', 'Valid age', '24')], resultName: 'child_age', timeoutOn: true, timeout: '1 day' });
  const retry = makeNode('send_msg', x + 320, y + 380, { text: 'Please reply with a number of months, for example 6.' });
  const save = makeNode('set_contact_fields', x, y + 400, { rows: [{ field: 'child_age_months', value: '@results.child_age' }] });
  const sheet = makeNode('link_google_sheet', x, y + 570, { action: 'Write a row', sheet: 'Registrations 2026', tab: 'Sheet1', cells: { date: '@calendar.current_date', name: '@contact.name', phone: '@contact.phone', child_age_months: '@results.child_age' } });
  const tips = makeNode('enter_flow', x, y + 760, { flow: 'Weekly nutrition tip' });
  const link = (a: any, exit: string, b: any) => (a.exits.find((e: any) => e.name === exit) || a.exits[0]).to = b.id;
  link(ask, 'Next', wait); link(wait, 'Valid age', save); link(wait, 'Other', retry); link(retry, 'Next', wait); link(save, 'Next', sheet); link(sheet, 'Success', tips); link(sheet, 'Failure', tips);
  for (const n of [ask, wait, retry, save, sheet, tips]) ops.push({ op: 'add', node: n });
  if (tail) ops.push({ op: 'connect', from: tail.id, exit: tail.exits[0].name, to: ask.id });
  return {
    ops,
    review: [
      { text: 'Check the wording of the baby-age question', nodeId: ask.id },
      { text: '“No Response” after 1 day is not connected yet. Decide what should happen', nodeId: wait.id },
      { text: 'Confirm the column order for the “Registrations 2026” sheet', nodeId: sheet.id },
      { text: 'The “Weekly nutrition tip” flow is still to be built', nodeId: tips.id },
    ],
  };
}

const HI: Record<string, string> = { yes: 'हाँ', no: 'नहीं', Yes: 'हाँ', No: 'नहीं', 'Valid age': 'सही उम्र', Low: 'कम', High: 'ज़्यादा' };
const fakeTranslate = (s: string, lang: string) => (lang === 'Hindi' && HI[s]) || `[${lang}] ${s}`;

/** Translate texts into one language, in the order given. */
export async function translateTexts(texts: string[], lang: string): Promise<string[]> {
  return texts.map((s) => fakeTranslate(s, lang));
}

/** A proposed repair for one finding from the checks, or null when there is nothing to propose. */
export async function suggestFix(fix: 'synonyms' | 'other', nodeId: string, flow: Flow): Promise<FixProposal | null> {
  const n = flow.nodes.find((x) => x.id === nodeId);
  if (!n) return null;
  if (fix === 'synonyms') {
    const rules = (n.config.rules as Rule[]).map((r) => {
      const v = r.value.trim().toLowerCase();
      return v === 'yes' ? { ...r, value: 'yes y haan ha ok हाँ' } : v === 'no' ? { ...r, value: 'no n nahi nahin नहीं' } : r;
    });
    return { ops: [{ op: 'update', id: n.id, config: { rules } }], label: 'AI: accept common ways of saying yes and no', text: `I widened the rules on “${DEFS[n.type].title}” so that replies like “y”, “haan” or “ok” count as Yes, and “n” or “nahi” count as No. The step is marked on the flow: keep or discard it there.` };
  } else if (fix === 'other') {
    const fb = makeNode('send_msg', n.x + 600, n.y, { text: 'Sorry, I did not understand that. Please reply again.' });
    fb.exits[0].to = n.id;
    return { ops: [{ op: 'add', node: fb }, { op: 'connect', from: n.id, exit: 'Other', to: fb.id }], label: 'AI: handle replies that match no rule', text: 'Replies that match no rule used to end the conversation silently. I added a short “please reply again” message on the Other path that loops back to the question. Keep or discard it on the flow.' };
  }
  return null;
}

/** A request typed into the assistant panel about the whole flow. */
export async function askFlowAssistant(text: string, { flow, lang, assets }: { flow: Flow; lang: string; assets: Assets }): Promise<AssistantReply> {
  await pause(650);
  const t = text.toLowerCase();
  if (/build|create|generate|draft|add/.test(t)) {
    const { ops, review } = buildOps(flow);
    return { text: `I added ${ops.filter((o) => o.op === 'add').length} steps: a baby-age question with a retry for unclear replies, saving the answer to the contact, logging the registration to your sheet, and handing over to the weekly tips flow. Nothing is final: each new step is dashed until you keep or discard it.`, card: { kind: 'review', review } , ops, opsLabel: 'AI: built the next part of the flow', focusNodeId: (ops.find((o) => o.op === 'add') as any)?.node.id };
  } else if (/check|problem|issue|error|wrong|fix|review|stuck/.test(t)) {
    void lang; void assets;
    return { text: 'I opened Review. Its checks list what must be fixed before publishing, and what is worth a look. Select a row and I will show you the step. When the checks pass, “Let AI test this flow” runs a few conversations through the draft.', openReview: true };
  } else if (/explain|summar|what does|handover|document/.test(t)) {
    return { text: `“${flow.name}” in plain words:`, card: { kind: 'explain', lines: explain(flow) }  };
  } else if (/translat|hindi|marathi/.test(t)) {
    const to = /marathi/.test(t) ? 'Marathi' : 'Hindi';
    return { text: `I filled in ${to} for every message, every reply value and every category that was missing, and switched the editor to ${to} so you can check them. In this prototype the translations are placeholders marked [${to}].` , translateTo: to };
  } else {
    return { text: 'In this prototype I follow a few scripted scenarios. Try: build the next part of this flow, check this flow for problems, explain this flow, or translate to Hindi.'  };
  }
}

function drafts(intent: string): MessageDraft[] {
  const t = intent.trim().replace(/[.!?]+$/, '');
  const body = t ? t[0].toUpperCase() + t.slice(1) : 'Thank you for joining us';
  const q = /\?|ask|whether|if they|do they|would|will they/i.test(intent);
  return [
    { text: `Namaste @contact.name! 🙏\n${body}.${q ? '\nPlease reply YES or NO.' : ''}` },
    { text: `${body}.` },
    ...(q ? [{ text: `Hello @contact.name 👋\n*${body}.*`, buttons: ['Yes', 'No'] }] : [{ text: `Hello @contact.name 👋\n*${body}.*\nReply HELP any time if you need us.` }]),
  ];
}

/** Three ways to word a message, from one sentence about what it should say. */
export async function draftMessages(intent: string): Promise<MessageDraft[]> {
  await pause(650);
  return drafts(intent);
}

/** Three wordings of a template, from one sentence about what it should say. They follow the rules WhatsApp rejects for most often. */
export async function draftTemplates(intent: string): Promise<TemplateDraft[]> {
  await pause(650);
  const s = intent.trim().replace(/[.!?]+$/, '');
  const about = s ? s[0].toLowerCase() + s.slice(1) : 'your session is coming up';
  const q = /\?|ask|whether|if they|do they|would|will they|confirm/i.test(intent);
  return [
    { body: `Hi {{1}}, ${about}. Reply here if you have any questions.`, samples: ['Asha'] },
    { body: `Namaste {{1}}! A message from {{2}}: ${about}.\nThank you.`, samples: ['Asha', 'the Poshan team'], footer: 'Reply STOP to opt out' },
    q ? { body: `Hello {{1}}, ${about}. Please choose an answer below.`, samples: ['Asha'], buttons: ['Yes', 'No'] }
      : { body: `Hello {{1}}, ${about}. Tap below to let us know you have seen this.`, samples: ['Asha'], buttons: ['Got it'] },
  ];
}

function nodeAnswer(kind: 'out' | 'tips' | 'example', ctx: Ctx, assets: Assets) {
  const def = DEFS[ctx.type];
  const out = def.output?.(ctx.config, assets);
  const first = out?.vars[0]?.[0];
  if (kind === 'out') return out?.vars.length ? `This step saves ${out.vars.map(([v, d]) => `${v} (${d})`).join(', ')}. Type it into any later step and it is replaced with the real value for each contact.${out.example ? ` For example, a later message: “${out.example}”` : ''}` : out?.note || 'This step does not save anything.';
  if (kind === 'example') return ctx.type === 'wait_for_response' ? `Ask “Would you like weekly tips?”, then this step with two rules: words “yes y haan” go down Yes, words “no n nahi” go down No. Connect Other to “Sorry, please reply yes or no” and loop it back here.${first ? ` Later you can write “You said ${first}”.` : ''}`
    : ctx.type === 'send_interactive_msg' ? '“Which topic would you like tips on?” with a list: Feeding, Sleep, Vaccination. Each option becomes its own path in the “Wait for Response” step that follows.'
    : ctx.type === 'send_msg' ? '“Namaste @contact.name! 🙏 Your next session is on Friday at 10 am. Will you come?” with two buttons, Yes and No. Short, one question, answerable with a tap.'
    : first ? `Put this step where the value becomes known, then use ${first} afterwards, for example in a message: “${out?.example || first}”.`
    : `${def.about.split('. ')[0]}. A typical use: place it right after the step that collects what it needs, and connect every path that leaves it.`;
  return isRouter(ctx.type) ? 'Rules that are too strict: “yes” does not match “y” or “haan”. Add the other ways people answer, connect Other to a friendly retry, and use “Try a reply” to test.'
    : ctx.type === 'send_msg' ? 'Messages that are too long or ask two things at once. Also: outside the 24-hour window a normal message is not delivered, so use an approved template.'
    : 'Leaving the Failure or Other path unconnected, so the conversation stops silently. Also check the Required fields are filled.';
}

function stepAnswer(text: string, ctx: Ctx, assets: Assets): StepAnswer {
  const def = DEFS[ctx.type];
  const t = text.toLowerCase();
  const fields = def.fields.filter((f) => f.label && f.kind !== 'info' && (!f.showIf || f.showIf(ctx.config)));
  const words = (l: string) => l.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !['this', 'that', 'what', 'with', 'should', 'contact', 'step', 'happen', 'happens', 'does', 'have', 'when', 'need'].includes(w));
  const asked = words(t);
  const score = (f: (typeof fields)[number]) => words(f.label!).filter((w) => t.includes(w)).length + asked.filter((w) => f.key.toLowerCase().includes(w)).length * 2;
  const hit = fields.map((f) => [score(f), f] as const).sort((a, b) => b[0] - a[0]).find(([n]) => n > 0)?.[1];
  const missing = def.check?.(ctx.config) || [];
  const reqQ = /required|optional|mandatory|need to fill|must|finish|complete|missing|what do i (fill|need)/;
  const fieldAnswer = hit ? `“${hit.label}”${isReq(hit, ctx.config) ? ' is required' : ' is optional'}. ${hit.help || def.about.split('. ')[0] + '.'}` : '';
  let a: string;
  if ((ctx.type === 'send_msg' || ctx.type === 'send_interactive_msg') && /\b(write|draft|word|rephrase|say)\b/.test(t)) return { text: 'Sure. In a sentence, what do you want to tell or ask the contact?', write: true };
  if (hit && reqQ.test(t)) a = fieldAnswer;
  else if (reqQ.test(t)) {
    const req = fields.filter((f) => isReq(f, ctx.config)).map((f) => f.label);
    a = `${req.length ? `Required here: ${req.join(', ')}. Everything else is optional.` : 'Nothing is strictly required here.'}${missing.length ? ` Still to do: ${missing.join(' ')}` : ' Everything needed is filled in, so you can save.'}`;
  } else if (/output|result|variable|@|later step|use (it|this)|saved?\b/.test(t)) a = nodeAnswer('out', ctx, assets);
  else if (/example|sample|show me/.test(t)) a = nodeAnswer('example', ctx, assets);
  else if (/mistake|wrong|not work|fail|error|problem|careful|avoid/.test(t)) a = nodeAnswer('tips', ctx, assets);
  else if (hit) a = fieldAnswer;
  else a = `${def.about}${missing.length ? ` To finish this step: ${missing.join(' ')}` : ''}`;
  return { text: a };
}

/** A question about one step, answered from what the step is and how it is filled in so far. `write` in the answer means: next, ask what the message should say. */
export async function askStepAssistant(question: StepQuestion, step: StepContext, assets: Assets): Promise<StepAnswer> {
  if ('kind' in question) {
    await pause(500);
    return question.kind === 'write' ? { text: 'Sure. In a sentence, what do you want to tell or ask the contact? For example: “remind them about the vaccination camp on Friday and ask if they will come”.', write: true } : { text: nodeAnswer(question.kind, step, assets) };
  }
  await pause(550);
  return stepAnswer(question.text, step, assets);
}
