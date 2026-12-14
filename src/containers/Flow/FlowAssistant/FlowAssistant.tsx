// The assistant panel. What it says and proposes comes from the AI functions in src/api;
// this file shows the conversation and applies proposed changes to the flow for the user to keep or discard.
import { useEffect, useRef, useState } from 'react';
import { t } from 'i18next';
import { askFlowAssistant, askStepAssistant, draftMessages, draftTemplates, suggestFix, translateTexts } from '../../../api';
import type { AssistantReply, ChatCard, StepContext, TemplateDraft } from '../../../api/types';
import { staleKeys, translatables } from '../../../common/FlowEngine';
import { rememberSource, useStore } from '../../../store/FlowStore';
import { DEFS } from '../../../common/StepRegistry';
import { Icon } from '../../../components/UI/UI';

/** Fill in missing translations. With `redo`, also redo the ones whose default text has changed since. */
export async function autoTranslate(lang: string, nodeId?: string, redo?: boolean) {
  const flow = useStore.getState().flow;
  const old = new Set(redo ? staleKeys(flow, lang, nodeId) : []);
  const todo = flow.nodes.filter((n) => !nodeId || n.id === nodeId).flatMap((n) => translatables(n)).filter((t) => !flow.i18n[lang]?.[t.key] || old.has(t.key));
  const done = await translateTexts(todo.map((t) => t.source), lang);
  useStore.getState().commit(`Auto-translated to ${lang}`, (f) => {
    f.i18n[lang] = f.i18n[lang] || {};
    todo.forEach((t, i) => { f.i18n[lang][t.key] = done[i]; });
    rememberSource(f, lang, todo.map((t) => t.key));
  });
}

/** Ask the AI to repair what one finding is about, and put its proposal on the flow to keep or discard. */
export async function proposeFix(fix: 'synonyms' | 'other', nodeId: string) {
  const st = useStore.getState();
  const proposal = await suggestFix(fix, nodeId, st.flow);
  if (proposal) {
    st.applyAi(proposal.ops, proposal.label);
    st.say({ from: 'ai', text: proposal.text });
  }
  st.select(nodeId, true);
}

/** Show the assistant's reply and put its proposed changes on the flow. */
async function applyReply(r: AssistantReply) {
  const st = useStore.getState();
  if (r.ops) st.applyAi(r.ops, r.opsLabel || 'AI change');
  if (r.translateTo) {
    await autoTranslate(r.translateTo);
    st.set({ lang: r.translateTo });
  }
  st.say({ from: 'ai', text: r.text, card: r.card });
  if (r.openReview) st.set({ side: 'review' });
  if (r.focusNodeId) st.select(r.focusNodeId, true);
}

/* ---------- questions about one step, asked from the step editor ---------- */
type Ctx = StepContext;
/** The open step editor registers here so the chat can write into its draft. */
export const editorBridge: { apply: ((patch: Record<string, any>) => void) | null; ctx: (() => Ctx) | null; dirty: boolean } = { apply: null, ctx: null, dirty: false };
let pendingWrite: Ctx | null = null;

export function askNode(kind: 'out' | 'tips' | 'example' | 'write', ctx: Ctx) {
  const st = useStore.getState();
  const tag = `${DEFS[ctx.type].title} · ${ctx.id}`;
  st.set({ side: 'assistant' });
  const q = { out: t('How do I use the output of this step?'), tips: t('What are common mistakes with this step?'), example: t('Show me an example.'), write: t('Help me write this message.') }[kind];
  st.say({ from: 'user', text: q, ctx: tag });
  if (kind === 'write') pendingWrite = ctx;
  void askStepAssistant({ kind }, ctx, st.assets).then((r) => st.say({ from: 'ai', text: r.text, ctx: tag }));
}

/** A question typed while a step is open. */
export function askNodeText(text: string, ctx: Ctx) {
  const st = useStore.getState();
  const tag = `${DEFS[ctx.type].title} · ${ctx.id}`;
  st.set({ side: 'assistant' });
  st.say({ from: 'user', text, ctx: tag });
  void askStepAssistant({ text }, ctx, st.assets).then((r) => {
    if (r.write) pendingWrite = ctx;
    st.say({ from: 'ai', text: r.text, ctx: tag });
  });
}

/* ---------- drafting a template, asked from the template application form ---------- */
/** The open application form registers here so a chosen draft lands in it. */
export const templateBridge: { apply: ((d: TemplateDraft) => void) | null } = { apply: null };
const TPL_TAG = t('New template');

/** Open the AI panel beside the application form and ask what the template should say. */
export function askTemplateDraft() {
  const st = useStore.getState();
  if (!st.tplDrafting) st.say({ from: 'ai', ctx: TPL_TAG, text: t('Tell me in a sentence what this template is for and who gets it, for example “remind parents about Friday’s session”. I will draft three versions that follow WhatsApp’s rules. Pick one and it goes into the form, where you can still edit it.') });
  st.set({ side: 'assistant', tplDrafting: true, askTick: st.askTick + 1 });
}

export function ask(text: string) {
  const st = useStore.getState();
  if (st.tplDrafting && templateBridge.apply) {
    st.say({ from: 'user', text, ctx: TPL_TAG });
    void draftTemplates(text).then((drafts) => st.say({ from: 'ai', ctx: TPL_TAG, text: t('Here are three ways to say it. Pick one to put it into the template; describe it again for a different take.'), card: { kind: 'tpl_drafts', drafts } }));
    return;
  }
  if (pendingWrite) {
    const ctx = pendingWrite;
    pendingWrite = null;
    const tag = `${DEFS[ctx.type].title} · ${ctx.id}`;
    st.say({ from: 'user', text, ctx: tag });
    void draftMessages(text).then((drafts) => st.say({ from: 'ai', text: t('Here are three ways to say it. Pick one to put it into the message; you can still edit it.'), ctx: tag, card: { kind: 'drafts', drafts } }));
    return;
  }
  // with a step open, questions are about that step and what is filled in so far
  if (editorBridge.ctx && !/build|check this flow|translate|explain this flow/i.test(text)) return askNodeText(text, editorBridge.ctx());
  st.say({ from: 'user', text });
  void askFlowAssistant(text, { flow: st.flow, lang: st.lang, assets: st.assets }).then(applyReply);
}

/** An AI test, as it runs and when it is done: three steps, the scenarios with their results, and the suggestions. The AI reports; the user edits. */
function AiTestCard({ card }: { card: Extract<ChatCard, { kind: 'ai_test' }> }) {
  const show = (stepId?: string) => { if (!stepId) return; const st = useStore.getState(); if (st.pub.viewing != null) st.view(null); useStore.getState().set({ editing: { id: stepId } }); useStore.getState().select(stepId, true); };
  const steps = [t('Read the flow and draft test scenarios'), t('Run the scenarios against the draft'), t('Summary and suggestions')];
  const passed = card.scenarios.filter((s) => s.result === 'pass').length;
  return (
    <div className="mt-2" data-testid="ai-test-card">
      <ol className="mb-2" data-testid="ai-test-steps">
        {steps.map((label, i) => {
          const state = card.stage > i + 1 ? 'done' : card.stage === i + 1 ? 'now' : 'next';
          return <li key={i} className={`flex min-h-7 items-center gap-1.5 text-[12.5px] ${state === 'next' ? 'text-mute' : ''}`}><Icon name={state === 'done' ? 'CircleCheck' : state === 'now' ? 'LoaderCircle' : 'Circle'} size={14} color={state === 'done' ? '#0c7742' : undefined} className={state === 'now' ? 'spin shrink-0' : 'shrink-0'} /><span>{i + 1}. {label}</span><span className="sr-only">{state === 'done' ? t('done') : state === 'now' ? t('in progress') : t('not started')}</span></li>;
        })}
      </ol>
      {card.scenarios.length > 0 && (
        <div className="mb-2" data-testid="ai-test-scenarios">
          <div className="mb-1 text-[11.5px] font-semibold">{card.stage > 2 ? t('Results: {{p}} of {{n}} scenarios ran to the end', { p: passed, n: card.scenarios.length }) : t('Test scenarios')}</div>
          {card.scenarios.map((s, i) => (
            <button key={i} className="mb-1 flex min-h-9 w-full items-start gap-1.5 rounded-lg px-1 py-1 text-left text-[12.5px] hover:bg-hover" disabled={!s.failedStepId} onClick={() => show(s.failedStepId)} data-testid={`scenario-${s.result}`}>
              <Icon name={s.result === 'pass' ? 'CircleCheck' : s.result === 'fail' ? 'CircleX' : 'Circle'} size={13} color={s.result === 'pass' ? '#0c7742' : s.result === 'fail' ? '#b42318' : undefined} className="mt-0.5 shrink-0" />
              <span>{s.name}{s.result !== 'not_run' && <span className="block text-[11.5px] text-mute">{s.result === 'pass' ? t('Ran to the end') : t('Stopped early: {{reason}}', { reason: s.reason || t('a step could not run') })}</span>}</span>
            </button>
          ))}
        </div>
      )}
      {card.stage === 4 && (
        <div data-testid="ai-test-suggestions">
          <div className="mb-1 text-[11.5px] font-semibold">{t('Suggestions')}</div>
          {card.suggestions.map((s, i) => (
            <button key={i} className="mb-1 flex min-h-9 w-full items-start gap-1.5 rounded-lg px-1 py-1 text-left text-[12.5px] hover:bg-hover" onClick={() => show(s.stepId)} data-testid="ai-suggestion">
              <Icon name="Lightbulb" size={13} className="mt-0.5 shrink-0 text-amber" /><span><span className="font-medium">{s.title}</span><span className="block text-[11.5px] text-mute">{s.why}</span></span>
            </button>
          ))}
          <p className="hlp">{t('Nothing has been changed. Select a suggestion to open its step and edit it yourself, or ask here for help.')}</p>
        </div>
      )}
    </div>
  );
}

const CHIPS: [string, string, string][] = [
  ['Hammer', t('Build the next part of this flow'), 'Build the next part of this flow'],
  ['ShieldCheck', t('Check this flow for problems'), 'Check this flow for problems'],
  ['BookOpenText', t('Explain this flow'), 'Explain this flow so a teammate can take over'],
];
const TPL_CHIPS: [string, string][] = [
  [t('A session reminder'), 'Remind them about their session this Friday at 10 am'],
  [t('A registration confirmation'), 'Confirm that their registration is complete and what happens next'],
  [t('A request for feedback'), 'Ask whether last week’s session was useful'],
];
const ASK_HINT: Record<string, string> = { send: t('what if the contact has not messaged in 24 hours?'), wait: t('how do I accept both “yes” and “haan”?'), branch: t('which path does a contact take if nothing matches?'), act: t('what do I need to fill in here?') };

export function Assistant() {
  const chat = useStore((s) => s.chat);
  const pending = useStore((s) => s.flow.nodes.filter((n) => n.ai).length);
  const editing = useStore((s) => (s.editing ? s.flow.nodes.find((n) => n.id === s.editing!.id) : undefined));
  const { select, resolveAi, set } = useStore.getState();
  const askTick = useStore((s) => s.askTick);
  const tplDrafting = useStore((s) => s.tplDrafting);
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
        <div className="min-w-0 flex-1 text-[13px] font-semibold">{t('Glific AI')} <span className="font-normal text-mute">{t('· scripted demo')}</span>{tplDrafting ? <div className="truncate font-mono text-[10.5px] font-normal text-mute">{t('Context: new template')}</div> : editing && <div className="truncate font-mono text-[10.5px] font-normal text-mute">{t('Context: {{title}} · {{id}}', { title: DEFS[editing.type].title, id: editing.id })}</div>}</div>
        <button className="ib" onClick={() => set({ side: null })} aria-label={t('Close Glific AI')}><Icon name="X" size={14} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {chat.length === 0 && <div className="mb-3 text-[13px] text-ink/80">{t('I can build and change this flow, test it before you publish, and explain it to a teammate. You stay in control: I show every change on the flow and you keep or discard it.')}</div>}
        {chat.map((m) => (
          <div key={m.id} className={`pop mb-2.5 ${m.from === 'user' ? 'ml-8' : ''}`}>
            <div className={`rounded-xl px-2.5 py-1.5 text-[13px] leading-snug ${m.from === 'user' ? 'bg-hover' : 'border border-line'}`}>
              {m.ctx && <div className="mb-1 flex w-fit items-center gap-1 rounded bg-white/70 px-1.5 py-px font-mono text-[10.5px] text-mute ring-1 ring-line"><Icon name="Box" size={10} />{m.ctx}</div>}
              {m.text && <div className={m.from === 'user' ? 'line-clamp-3' : 'whitespace-pre-line'}>{m.text}</div>}
              {m.card?.kind === 'drafts' && m.card.drafts.map((d: any, i: number) => (
                <div key={i} className="mt-2 rounded-lg bg-page p-2">
                  <div className="text-[12.5px] whitespace-pre-wrap">{d.text}</div>
                  {d.buttons && <div className="mt-1 flex gap-1">{d.buttons.map((b: string) => <span key={b} className="rounded-full border border-line bg-white px-2 text-[11px]">{b}</span>)}</div>}
                  <button className="ai-btn mt-1.5" onClick={() => (editorBridge.apply ? editorBridge.apply({ text: d.text, useTemplate: false, ...(d.buttons ? { buttons: d.buttons, buttonKind: 'quick' } : {}) }) : useStore.getState().say({ from: 'ai', text: t('Open the message step first, then pick a draft.') }))} data-testid="use-draft">{t('Use this')}</button>
                </div>
              ))}
              {m.card?.kind === 'tpl_drafts' && (m.card.drafts as TemplateDraft[]).map((d, i) => (
                <div key={i} className="mt-2 rounded-lg bg-page p-2" data-testid="tpl-ai-draft">
                  <div className="text-[12.5px] whitespace-pre-wrap">{d.body}</div>
                  {d.footer && <div className="mt-0.5 text-[11px] text-mute">{d.footer}</div>}
                  {d.buttons && <div className="mt-1 flex gap-1">{d.buttons.map((b) => <span key={b} className="rounded-full border border-line bg-white px-2 text-[11px]">{b}</span>)}</div>}
                  <div className="mt-1 text-[11px] text-mute">{d.samples.map((v, j) => `{{${j + 1}}} = ${v}`).join(' · ')}</div>
                  <button className="ai-btn mt-1.5" onClick={() => (templateBridge.apply ? templateBridge.apply(d) : useStore.getState().say({ from: 'ai', text: t('Open the template form first, then pick a draft.') }))} data-testid="use-tpl-draft">{t('Use this in the template')}</button>
                </div>
              ))}
              {m.card?.kind === 'review' && (
                <div className="mt-2">
                  <div className="mb-1 text-[11.5px] font-semibold">{t('Needs you')}</div>
                  {m.card.review.map((r: any, i: number) => (
                    <button key={i} className="mb-1 flex w-full items-start gap-1.5 rounded-lg px-1 py-0.5 text-left text-[12.5px] hover:bg-hover" onClick={() => select(r.nodeId, true)}>
                      <Icon name="CircleDot" size={12} className="mt-0.5 shrink-0 text-amber" />{r.text}
                    </button>
                  ))}
                </div>
              )}
              {m.card?.kind === 'ai_test' && <AiTestCard card={m.card} />}
              {m.card?.kind === 'explain' && <pre className="mt-1.5 overflow-auto rounded-lg bg-page p-2 font-sans text-[12px] leading-relaxed whitespace-pre-wrap">{m.card.lines.join('\n')}</pre>}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {pending > 0 && (
        <div className="flex items-center gap-2 border-t border-aiborder bg-hover px-3 py-2 text-[12.5px]">
          <span className="flex-1">{pending > 1 ? t('{{n}} AI changes to review', { n: pending }) : t('{{n}} AI change to review', { n: pending })}</span>
          <button className="ai-btn" onClick={() => resolveAi('all', true)} data-testid="keep-all">{t('Keep all')}</button>
          <button className="ai-btn" onClick={() => resolveAi('all', false)} data-testid="discard-all">{t('Discard all')}</button>
        </div>
      )}
      <div className="border-t border-line p-2">
        {tplDrafting && (
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-hover px-2 py-1 text-[11.5px]" data-testid="ask-context-template">
            <Icon name="FileText" size={11} className="shrink-0 text-brand" /><span className="min-w-0 truncate">{t('Drafting the wording of a')} <b>{t('new template')}</b></span>
          </div>
        )}
        {!tplDrafting && edDef && editing && (
          <div className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-hover px-2 py-1 text-[11.5px]" data-testid="ask-context">
            <Icon name="Box" size={11} className="shrink-0 text-brand" /><span className="min-w-0 truncate">{t('Asking about')} <b>{edDef.title}</b> <span className="font-mono text-mute">#{editing.id}</span></span>
          </div>
        )}
        <div className="mb-1.5 flex flex-wrap gap-1">
          {tplDrafting ? TPL_CHIPS.map(([label, prompt]) => (
            <button key={label} className="ai-btn" onClick={() => send(prompt)} data-testid="tpl-chip"><Icon name="PenLine" size={11} />{label}</button>
          )) : edDef ? (
            <>
              {edDef.output && <button className="ai-btn" onClick={() => stepAsk('out')} data-testid="ask-out"><Icon name="Variable" size={11} />{t('Use the output')}</button>}
              <button className="ai-btn" onClick={() => stepAsk('tips')} data-testid="ask-tips"><Icon name="TriangleAlert" size={11} />{t('Common mistakes')}</button>
              <button className="ai-btn" onClick={() => stepAsk('example')} data-testid="ask-example"><Icon name="Lightbulb" size={11} />{t('Show an example')}</button>
              {edDef.family === 'send' && edDef.type !== 'send_broadcast' && <button className="ai-btn" onClick={() => stepAsk('write')} data-testid="ask-write"><Icon name="PenLine" size={11} />{t('Help me write it')}</button>}
            </>
          ) : CHIPS.map(([icon, label, prompt]) => (
            <button key={label} className="ai-btn" onClick={() => send(prompt)} data-testid={`chip-${icon}`}><Icon name={icon} size={12} />{label}</button>
          ))}
        </div>
        <div className="flex gap-1">
          <textarea ref={box} className="fld" rows={2} placeholder={tplDrafting ? t('What should the template say, and to whom?') : edDef ? t('Ask anything about this step, e.g. “{{hint}}”', { hint: ASK_HINT[edDef.family] || t('what should I fill in here?') }) : t('Describe what you want to add or change')} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }} />
          <button className="ib self-end" onClick={() => send(text)} aria-label={t('Send')}><Icon name="SendHorizontal" size={15} /></button>
        </div>
      </div>
    </div>
  );
}
