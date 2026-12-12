// Scripted assistant. Every scenario goes through the same edit operations (add / update / connect / remove)
// a live model would emit, so a real model can replace the scripts later without changing the UI.
import { useEffect, useRef, useState } from 'react';
import { explain, reachable, staleKeys, translatables, validate, type Issue } from '../../../common/FlowEngine';

import { makeNode, rememberSource, uid, useStore, type AiOp, type Flow } from '../../../store/FlowStore';
import { DEFS, isRouter, type Rule, isReq } from '../../../common/StepRegistry';
import { sampleFlow } from '../../../seed';
import { Icon } from '../../../components/UI/UI';

const rule = (op: string, value: string, category: string, value2?: string): Rule => ({ id: uid(), op, value, category, value2 });

/** "Build the next part of this flow": baby-age question, save it, log to the sheet, hand over to weekly tips. */
export function buildOps(flow: Flow): { ops: AiOp[]; review: { text: string; nodeId: string }[] } {
  const ops: AiOp[] = [];
  let base = flow;
  if (!flow.nodes.length) {
    base = sampleFlow(makeNode);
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
export const fakeTranslate = (s: string, lang: string) => (lang === 'Hindi' && HI[s]) || `[${lang}] ${s}`;

/** Fill in missing translations. With `redo`, also redo the ones whose default text has changed since. */
export function autoTranslate(lang: string, nodeId?: string, redo?: boolean) {
  const st = useStore.getState();
  st.commit(`Auto-translated to ${lang}`, (f) => {
    f.i18n[lang] = f.i18n[lang] || {};
    const old = new Set(redo ? staleKeys(f, lang, nodeId) : []);
    const done: string[] = [];
    for (const n of f.nodes) if (!nodeId || n.id === nodeId) for (const t of translatables(n)) if (!f.i18n[lang][t.key] || old.has(t.key)) { f.i18n[lang][t.key] = fakeTranslate(t.source, lang); done.push(t.key); }
    rememberSource(f, lang, done);
  });
}

export function fixIssue(issue: Issue) {
  const st = useStore.getState();
  const n = st.flow.nodes.find((x) => x.id === issue.nodeId);
  if (!n) return;
  if (issue.fix === 'translate') return autoTranslate(st.lang, n.id);
  if (issue.fix === 'retranslate') return autoTranslate(st.lang, n.id, true);
  if (issue.fix === 'synonyms') {
    const rules = (n.config.rules as Rule[]).map((r) => {
      const v = r.value.trim().toLowerCase();
      return v === 'yes' ? { ...r, value: 'yes y haan ha ok हाँ' } : v === 'no' ? { ...r, value: 'no n nahi nahin नहीं' } : r;
    });
    st.applyAi([{ op: 'update', id: n.id, config: { rules } }], 'AI: accept common ways of saying yes and no');
    st.say({ from: 'ai', text: `I widened the rules on “${DEFS[n.type].title}” so that replies like “y”, “haan” or “ok” count as Yes, and “n” or “nahi” count as No. The step is marked on the flow: keep or discard it there.` });
  } else if (issue.fix === 'other') {
    const fb = makeNode('send_msg', n.x + 600, n.y, { text: 'Sorry, I did not understand that. Please reply again.' });
    fb.exits[0].to = n.id;
    st.applyAi([{ op: 'add', node: fb }, { op: 'connect', from: n.id, exit: 'Other', to: fb.id }], 'AI: handle replies that match no rule');
    st.say({ from: 'ai', text: 'Replies that match no rule used to end the conversation silently. I added a short “please reply again” message on the Other path that loops back to the question. Keep or discard it on the flow.' });
  }
  st.select(n.id, true);
  st.set({ side: 'assistant' });
}

function respond(text: string) {
  const st = useStore.getState();
  const t = text.toLowerCase();
  const say = st.say;
  if (/build|create|generate|draft|add/.test(t)) {
    const { ops, review } = buildOps(st.flow);
    st.applyAi(ops, 'AI: built the next part of the flow');
    say({ from: 'ai', text: `I added ${ops.filter((o) => o.op === 'add').length} steps: a baby-age question with a retry for unclear replies, saving the answer to the contact, logging the registration to your sheet, and handing over to the weekly tips flow. Nothing is final: each new step is dashed until you keep or discard it.`, card: { kind: 'review', review } });
    const first = ops.find((o) => o.op === 'add') as any;
    if (first) st.select(first.node.id, true);
  } else if (/check|problem|issue|error|wrong|fix|review|stuck/.test(t)) {
    const issues = validate(st.flow, st.lang);
    say({ from: 'ai', text: issues.length ? `I found ${issues.length} thing${issues.length > 1 ? 's' : ''} to look at before you publish. Select one to jump to it; where I can, I will propose a fix.` : 'I checked every step and path and found nothing to fix. Try a run in the preview before publishing.', card: { kind: 'issues', issues } });
  } else if (/explain|summar|what does|handover|document/.test(t)) {
    say({ from: 'ai', text: `“${st.flow.name}” in plain words:`, card: { kind: 'explain', lines: explain(st.flow) } });
  } else if (/translat|hindi|marathi/.test(t)) {
    const lang = /marathi/.test(t) ? 'Marathi' : 'Hindi';
    autoTranslate(lang);
    st.set({ lang });
    say({ from: 'ai', text: `I filled in ${lang} for every message, every reply value and every category that was missing, and switched the editor to ${lang} so you can check them. In this prototype the translations are placeholders marked [${lang}].` });
  } else {
    say({ from: 'ai', text: 'In this prototype I follow a few scripted scenarios. Try: build the next part of this flow, check this flow for problems, explain this flow, or translate to Hindi.' });
  }
}

/* ---------- questions about one step, asked from the step editor ---------- */
type Ctx = { id: string; type: string; config: Record<string, any> };
/** The open step editor registers here so the chat can write into its draft. */
export const editorBridge: { apply: ((patch: Record<string, any>) => void) | null; ctx: (() => Ctx) | null; dirty: boolean } = { apply: null, ctx: null, dirty: false };
let pendingWrite: Ctx | null = null;

export function drafts(intent: string): { text: string; buttons?: string[] }[] {
  const t = intent.trim().replace(/[.!?]+$/, '');
  const body = t ? t[0].toUpperCase() + t.slice(1) : 'Thank you for joining us';
  const q = /\?|ask|whether|if they|do they|would|will they/i.test(intent);
  return [
    { text: `Namaste @contact.name! 🙏\n${body}.${q ? '\nPlease reply YES or NO.' : ''}` },
    { text: `${body}.` },
    ...(q ? [{ text: `Hello @contact.name 👋\n*${body}.*`, buttons: ['Yes', 'No'] }] : [{ text: `Hello @contact.name 👋\n*${body}.*\nReply HELP any time if you need us.` }]),
  ];
}

export function nodeAnswer(kind: 'out' | 'tips' | 'example', ctx: Ctx) {
  const st = useStore.getState();
  const def = DEFS[ctx.type];
  const out = def.output?.(ctx.config, st.assets);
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

export function askNode(kind: 'out' | 'tips' | 'example' | 'write', ctx: Ctx) {
  const st = useStore.getState();
  const tag = `${DEFS[ctx.type].title} · ${ctx.id}`;
  st.set({ side: 'assistant' });
  const q = { out: 'How do I use the output of this step?', tips: 'What are common mistakes with this step?', example: 'Show me an example.', write: 'Help me write this message.' }[kind];
  st.say({ from: 'user', text: q, ctx: tag });
  let a: string;
  if (kind === 'write') {
    pendingWrite = ctx;
    a = 'Sure. In a sentence, what do you want to tell or ask the contact? For example: “remind them about the vaccination camp on Friday and ask if they will come”.';
  } else a = nodeAnswer(kind, ctx);
  setTimeout(() => st.say({ from: 'ai', text: a, ctx: tag }), 500);
}

/** A question typed inside the step editor. Answered from what the step is and how it is filled in so far. */
export function askNodeText(text: string, ctx: Ctx) {
  const st = useStore.getState();
  const tag = `${DEFS[ctx.type].title} · ${ctx.id}`;
  st.set({ side: 'assistant' });
  st.say({ from: 'user', text, ctx: tag });
  const r = stepAnswer(text, ctx);
  if (r.write) pendingWrite = ctx;
  setTimeout(() => st.say({ from: 'ai', text: r.text, ctx: tag }), 550);
}

/** The answer to a question about one step, from what the step is and how it is filled in so far. `write` means: next, ask what the message should say. */
export function stepAnswer(text: string, ctx: Ctx): { text: string; write?: boolean } {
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
  } else if (/output|result|variable|@|later step|use (it|this)|saved?\b/.test(t)) a = nodeAnswer('out', ctx);
  else if (/example|sample|show me/.test(t)) a = nodeAnswer('example', ctx);
  else if (/mistake|wrong|not work|fail|error|problem|careful|avoid/.test(t)) a = nodeAnswer('tips', ctx);
  else if (hit) a = fieldAnswer;
  else a = `${def.about}${missing.length ? ` To finish this step: ${missing.join(' ')}` : ''}`;
  return { text: a };
}

export function ask(text: string) {
  const st = useStore.getState();
  if (pendingWrite) {
    const ctx = pendingWrite;
    pendingWrite = null;
    const tag = `${DEFS[ctx.type].title} · ${ctx.id}`;
    st.say({ from: 'user', text, ctx: tag });
    setTimeout(() => st.say({ from: 'ai', text: 'Here are three ways to say it. Pick one to put it into the message; you can still edit it.', ctx: tag, card: { kind: 'drafts', drafts: drafts(text) } }), 650);
    return;
  }
  // with a step open, questions are about that step and what is filled in so far
  if (editorBridge.ctx && !/build|check this flow|translate|explain this flow/i.test(text)) return askNodeText(text, editorBridge.ctx());
  st.say({ from: 'user', text });
  setTimeout(() => respond(text), 650);
}

const CHIPS: [string, string, string][] = [
  ['Hammer', 'Build the next part of this flow', 'Build the next part of this flow'],
  ['ShieldCheck', 'Check this flow for problems', 'Check this flow for problems'],
  ['BookOpenText', 'Explain this flow', 'Explain this flow so a teammate can take over'],
];
const ASK_HINT: Record<string, string> = { send: 'what if the contact has not messaged in 24 hours?', wait: 'how do I accept both “yes” and “haan”?', branch: 'which path does a contact take if nothing matches?', act: 'what do I need to fill in here?' };

export function IssueList({ issues }: { issues: Issue[] }) {
  const select = useStore((s) => s.select);
  return (
    <div className="flex flex-col gap-1.5">
      {issues.map((i) => (
        <div key={i.id} className="rounded-lg border border-line bg-white p-2 text-[12.5px]">
          <button className="flex w-full items-start gap-1.5 text-left" onClick={() => i.nodeId && select(i.nodeId, true)}>
            <span className={i.level === 'error' ? 'text-red' : 'text-amber'}>{i.level === 'error' ? '●' : '▲'}</span>
            <span className="flex-1">{i.text}</span>
          </button>
          {i.fix && <button className="ai-btn mt-1.5" onClick={() => fixIssue(i)} data-testid={`fix-${i.fix}`}><Icon name="Sparkles" size={12} />{i.fix === 'translate' ? 'Auto translate' : i.fix === 'retranslate' ? 'Translate again' : 'Suggest a fix'}</button>}
        </div>
      ))}
    </div>
  );
}

export function Assistant() {
  const chat = useStore((s) => s.chat);
  const pending = useStore((s) => s.flow.nodes.filter((n) => n.ai).length);
  const editing = useStore((s) => (s.editing ? s.flow.nodes.find((n) => n.id === s.editing!.id) : undefined));
  const { select, resolveAi, set } = useStore.getState();
  const askTick = useStore((s) => s.askTick);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (askTick) box.current?.focus(); }, [askTick]);
  const edDef = editing ? DEFS[editing.type] : null;
  const stepAsk = (k: 'out' | 'tips' | 'example' | 'write') => editorBridge.ctx && askNode(k, editorBridge.ctx());
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [chat.length]);
  const send = (t: string) => {
    if (!t.trim()) return;
    ask(t);
    setText('');
  };
  return (
    <div className="flex h-full w-[330px] shrink-0 flex-col border-l border-line bg-white" data-testid="assistant">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <Icon name="Sparkles" size={15} color="#119656" />
        <div className="min-w-0 flex-1 text-[13px] font-semibold">Assistant <span className="font-normal text-mute">· scripted demo</span>{editing && <div className="truncate font-mono text-[10.5px] font-normal text-mute">Context: {DEFS[editing.type].title} · {editing.id}</div>}</div>
        <button className="ib" onClick={() => set({ side: null })} aria-label="Close assistant"><Icon name="X" size={14} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {chat.length === 0 && <div className="mb-3 text-[13px] text-ink/80">I can build and change this flow, check it before you publish, and explain it to a teammate. You stay in control: I show every change on the flow and you keep or discard it.</div>}
        {chat.map((m) => (
          <div key={m.id} className={`pop mb-2.5 ${m.from === 'user' ? 'ml-8' : ''}`}>
            <div className={`rounded-xl px-2.5 py-1.5 text-[13px] leading-snug ${m.from === 'user' ? 'bg-hover' : 'border border-line'}`}>
              {m.ctx && <div className="mb-1 flex w-fit items-center gap-1 rounded bg-white/70 px-1.5 py-px font-mono text-[10.5px] text-mute ring-1 ring-line"><Icon name="Box" size={10} />{m.ctx}</div>}
              {m.text && <div className={m.from === 'user' ? 'line-clamp-3' : 'whitespace-pre-line'}>{m.text}</div>}
              {m.card?.kind === 'drafts' && m.card.drafts.map((d: any, i: number) => (
                <div key={i} className="mt-2 rounded-lg bg-page p-2">
                  <div className="text-[12.5px] whitespace-pre-wrap">{d.text}</div>
                  {d.buttons && <div className="mt-1 flex gap-1">{d.buttons.map((b: string) => <span key={b} className="rounded-full border border-line bg-white px-2 text-[11px]">{b}</span>)}</div>}
                  <button className="ai-btn mt-1.5" onClick={() => (editorBridge.apply ? editorBridge.apply({ text: d.text, useTemplate: false, ...(d.buttons ? { buttons: d.buttons, buttonKind: 'quick' } : {}) }) : useStore.getState().say({ from: 'ai', text: 'Open the message step first, then pick a draft.' }))} data-testid="use-draft">Use this</button>
                </div>
              ))}
              {m.card?.kind === 'review' && (
                <div className="mt-2">
                  <div className="mb-1 text-[11.5px] font-semibold">Needs you</div>
                  {m.card.review.map((r: any, i: number) => (
                    <button key={i} className="mb-1 flex w-full items-start gap-1.5 rounded-lg px-1 py-0.5 text-left text-[12.5px] hover:bg-hover" onClick={() => select(r.nodeId, true)}>
                      <Icon name="CircleDot" size={12} className="mt-0.5 shrink-0 text-amber" />{r.text}
                    </button>
                  ))}
                </div>
              )}
              {m.card?.kind === 'issues' && <div className="mt-2"><IssueList issues={m.card.issues} /></div>}
              {m.card?.kind === 'explain' && <pre className="mt-1.5 overflow-auto rounded-lg bg-page p-2 font-sans text-[12px] leading-relaxed whitespace-pre-wrap">{m.card.lines.join('\n')}</pre>}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {pending > 0 && (
        <div className="flex items-center gap-2 border-t border-aiborder bg-hover px-3 py-2 text-[12.5px]">
          <span className="flex-1">{pending} AI change{pending > 1 ? 's' : ''} to review</span>
          <button className="ai-btn" onClick={() => resolveAi('all', true)} data-testid="keep-all">Keep all</button>
          <button className="ai-btn" onClick={() => resolveAi('all', false)} data-testid="discard-all">Discard all</button>
        </div>
      )}
      <div className="border-t border-line p-2">
        {edDef && editing && (
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-hover px-2 py-1 text-[11.5px]" data-testid="ask-context">
            <Icon name="Box" size={11} className="shrink-0 text-brand" /><span className="min-w-0 truncate">Asking about <b>{edDef.title}</b> <span className="font-mono text-mute">#{editing.id}</span></span>
          </div>
        )}
        <div className="mb-1.5 flex flex-wrap gap-1">
          {edDef ? (
            <>
              {edDef.output && <button className="ai-btn" onClick={() => stepAsk('out')} data-testid="ask-out"><Icon name="Variable" size={11} />Use the output</button>}
              <button className="ai-btn" onClick={() => stepAsk('tips')} data-testid="ask-tips"><Icon name="TriangleAlert" size={11} />Common mistakes</button>
              <button className="ai-btn" onClick={() => stepAsk('example')} data-testid="ask-example"><Icon name="Lightbulb" size={11} />Show an example</button>
              {edDef.family === 'send' && edDef.type !== 'send_broadcast' && <button className="ai-btn" onClick={() => stepAsk('write')} data-testid="ask-write"><Icon name="PenLine" size={11} />Help me write it</button>}
            </>
          ) : CHIPS.map(([icon, label, prompt]) => (
            <button key={label} className="ai-btn" onClick={() => send(prompt)} data-testid={`chip-${icon}`}><Icon name={icon} size={12} />{label}</button>
          ))}
        </div>
        <div className="flex gap-1">
          <textarea ref={box} className="fld" rows={2} placeholder={edDef ? `Ask anything about this step, e.g. “${ASK_HINT[edDef.family] || 'what should I fill in here?'}”` : 'Describe what you want to add or change'} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }} />
          <button className="ib self-end" onClick={() => send(text)} aria-label="Send"><Icon name="SendHorizontal" size={15} /></button>
        </div>
      </div>
    </div>
  );
}
