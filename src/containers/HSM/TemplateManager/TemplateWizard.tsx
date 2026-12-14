// Writing a template and applying to WhatsApp for it: a new one, a copy of an existing one,
// or a rejected one being fixed and submitted again.
import { useEffect, useState } from 'react';
import i18next from 'i18next';
import { useStore } from '../../../store/FlowStore';
import { LIMITS } from '../../../common/StepRegistry';
import { saveTemplate } from '../../../api';
import type { Template, TplButton, TplCategory, TplPart } from '../../../api/types';
import { AUTH_BODY, CATEGORIES, authBody, authFooter, authMinutes, buttonMode, contentChanged, firstButtons, logged, problemsOf, varCount, type ButtonMode } from '../../../common/Templates';
import { Button, Check, Icon } from '../../../components/UI/UI';
import { askTemplateDraft, templateBridge } from '../../Flow/FlowAssistant/FlowAssistant';
import { CATEGORY, TplPreview } from './TplPreview';

/** new: from scratch or from the library. fix: a rejected or failed one, same name. copy: a new template that starts as another. */
export type WizardMode = 'new' | 'fix' | 'copy';

const Tag = ({ opt }: { opt?: boolean }) => (opt
  ? <span className="rounded bg-line/60 px-1.5 py-px text-[10px] font-medium text-mute">{i18next.t('Optional')}</span>
  : <span className="rounded bg-red/10 px-1.5 py-px text-[10px] font-semibold text-red">{i18next.t('Required')}</span>);
const Flag = () => <span className="inline-flex items-center gap-1 rounded bg-red px-1.5 py-px text-[10px] font-semibold text-white" data-testid="tpl-flagged"><Icon name="Flag" size={9} color="#fff" />{i18next.t('WhatsApp’s reason is about this')}</span>;

/** A small choice whose explanation shows as a bubble on hover or keyboard focus, so a row of them stays one line. */
const Choice = ({ on, label, tip, icon, onClick, role, testid }: { on: boolean; label: string; tip: string; icon?: string; onClick: () => void; role?: 'radio'; testid: string }) => (
  <span className="group relative">
    <button role={role} aria-checked={role ? on : undefined} aria-pressed={role ? undefined : on} aria-description={tip} className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold ${on ? 'border-brand bg-hover text-brand ring-1 ring-brand' : 'border-line hover:bg-page'}`} onClick={onClick} data-testid={testid}>
      {icon && <Icon name={icon} size={13} />}{label}
    </button>
    <span role="tooltip" className="pointer-events-none invisible absolute top-full left-0 z-30 mt-1.5 w-60 rounded-lg bg-ink px-2.5 py-1.5 text-[11.5px] leading-snug font-normal text-white opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100" data-testid={`${testid}-tip`}>{tip}</span>
  </span>
);

const BUTTON_MODES: [ButtonMode, string, string, string][] = [
  ['none', 'MessageSquare', i18next.t('Just read it'), i18next.t('No buttons.')],
  ['quick', 'Reply', i18next.t('Tap a quick reply'), i18next.t('Up to 3 answers. Each one becomes a path in the flow.')],
  ['cta', 'ExternalLink', i18next.t('Open a link or call'), i18next.t('Call-to-action buttons: one website link, one phone number.')],
  ['form', 'ClipboardList', i18next.t('Fill in a WhatsApp form'), i18next.t('A button that opens one of your forms inside WhatsApp.')],
];

export function TemplateWizard({ start, mode, from, ai, onDone, onBack }: { start: Template; mode: WizardMode; /** The template being fixed or copied. */ from?: Template; /** Open Glific AI straight away to draft the wording. */ ai?: boolean; onDone: (name: string) => void; onBack: () => void }) {
  const templates = useStore((s) => s.assets.templates);
  const forms = useStore((s) => s.assets.forms);
  const mut = useStore((s) => s.mutAssets);
  const notify = useStore((s) => s.notify);
  const LANGS = useStore((s) => s.assets.languages);
  const [t, setT] = useState<Template>(start);
  const set = (p: Partial<Template>) => setT((x) => ({ ...x, ...p }));
  const fixing = mode === 'fix';
  const auth = t.category === 'Authentication';
  const n = varCount(t.body);
  const btnMode = buttonMode(t);
  const flagged = (part: TplPart) => fixing && from?.status === 'Rejected' && from.reasonPart === part;
  const unchanged = fixing && from?.status === 'Rejected' && !contentChanged(t, from);
  const problems = problemsOf(t, templates.map((x) => x.name), fixing, forms);
  const setBtn = (i: number, p: Partial<TplButton>) => set({ buttons: t.buttons.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const setCategory = (c: TplCategory) => {
    if (c === t.category) return;
    if (c === 'Authentication') set({ category: c, header: undefined, body: authBody(t.securityLine), footer: '', buttons: firstButtons('copy'), samples: [t.samples[0] && /^\d+$/.test(t.samples[0]) ? t.samples[0] : '482913'] });
    else if (auth) set({ category: c, body: '', footer: '', buttons: [], samples: [], securityLine: false });
    else set({ category: c });
  };
  // Glific AI writes into this form: a draft chosen in the AI panel replaces the wording here, where it can still be edited.
  useEffect(() => {
    templateBridge.apply = (d) => setT((x) => ({ ...x, body: d.body, samples: d.samples, footer: d.footer ?? x.footer, buttons: d.buttons ? d.buttons.map((text) => ({ kind: 'quick', text })) : x.buttons }));
    if (ai) askTemplateDraft();
    return () => { templateBridge.apply = null; useStore.getState().set({ tplDrafting: false }); };
  }, []); // eslint-disable-line
  const submit = () => {
    const base = fixing && from ? from : t;
    const next: Template = {
      ...t, status: 'Pending', reason: undefined, reasonPart: undefined, submittedAt: Date.now(), decidedAt: undefined, categoryChange: undefined, samples: t.samples.slice(0, n),
      history: fixing ? logged(base, i18next.t('Changed and submitted again as {{category}}', { category: t.category })) : [{ at: Date.now(), text: i18next.t('Submitted to WhatsApp as {{category}}', { category: t.category }) }],
    };
    mut((a) => { const i = a.templates.findIndex((x) => x.name === t.name); if (i >= 0) a.templates[i] = next; else a.templates.unshift(next); });
    void saveTemplate(next);
    notify(i18next.t('{{name}} was sent to WhatsApp for approval. You will be told here when it is decided.', { name: t.name }));
    onDone(t.name);
  };
  const L = ({ children, opt, part }: { children: React.ReactNode; opt?: boolean; part?: TplPart }) => <label className="mb-1 flex flex-wrap items-center gap-1.5 text-[12.5px] font-semibold">{children}<Tag opt={opt} />{part && flagged(part) && <Flag />}</label>;
  const wantsUtility = mode === 'copy' && from?.categoryChange && start.category === from.categoryChange.from;
  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1 overflow-auto p-5" data-testid="tpl-wizard">
        <button className="mb-3 flex items-center gap-1 text-[12.5px] font-medium text-brand" onClick={onBack}><Icon name="ArrowLeft" size={13} />{i18next.t('Back to templates')}</button>

        {fixing && from && (
          <div className="mb-4 rounded-xl border border-red/30 bg-[#fdeaea] p-3 text-[12.5px]" data-testid="tpl-fix-reason">
            <div className="flex items-center gap-1.5 font-semibold text-red"><Icon name={from.status === 'Failed' ? 'TriangleAlert' : 'CircleX'} size={14} />{from.status === 'Failed' ? i18next.t('The last submission did not reach WhatsApp') : i18next.t('WhatsApp rejected this template')}</div>
            {from.reason && <div className="mt-1 text-ink"><b>{i18next.t('Reason:')}</b> {from.reason}</div>}
            <div className="mt-1 text-ink/80">{from.status === 'Failed' ? i18next.t('Nothing needs to change. Submit it again as it is, or edit it first.') : i18next.t('Change what the reason points at, then submit again. The name and language stay the same, and flows that use this template keep pointing to it.')}</div>
            {from.status === 'Rejected' && from.reasonPart === 'category' && t.category === from.category && t.category !== 'Authentication' && (
              <button className="ai-btn mt-2" onClick={() => setCategory(t.category === 'Utility' ? 'Marketing' : 'Utility')} data-testid="tpl-switch-category"><Icon name="ArrowRightLeft" size={12} />{i18next.t('Submit it as {{category}} instead', { category: t.category === 'Utility' ? 'Marketing' : 'Utility' })}</button>
            )}
          </div>
        )}
        {mode === 'copy' && from && (
          <div className="mb-4 rounded-xl border border-brand/30 bg-hover p-3 text-[12.5px]" data-testid="tpl-copy-note">
            <div className="font-semibold">{i18next.t('This is a new template that starts as a copy of {{name}}', { name: from.name })}</div>
            <div className="mt-1 text-ink/80">{i18next.t('WhatsApp does not let an approved template change its category, so a changed version is submitted under a new name. {{name}} keeps sending until you switch your flows to the new one.', { name: from.name })}</div>
            {wantsUtility && (
              <ul className="mt-1.5 list-disc pl-4 text-ink/80">
                <li>{i18next.t('To be accepted as {{category}}, say only what the contact already asked for or signed up to.', { category: start.category })}</li>
                <li>{i18next.t('Take out offers, invitations to something new and words like “new”, “free” or “would you like”.')}</li>
              </ul>
            )}
          </div>
        )}

        <div className="mb-4 grid grid-cols-2 gap-3">
          <div><L>{i18next.t('Template name')}</L><input className="fld" value={t.name} disabled={fixing} placeholder={i18next.t('e.g. session_reminder')} onChange={(e) => set({ name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} data-testid="tpl-name" /><div className="hlp">{i18next.t('Cannot be changed after submitting.')}</div></div>
          <div><L>{i18next.t('Language')}</L><select className="fld" value={t.language} disabled={fixing} onChange={(e) => set({ language: e.target.value })}>{LANGS.map((l) => <option key={l}>{l}</option>)}</select><div className="hlp">{i18next.t('Write it in one language first. Add the other languages once this one is submitted.')}</div></div>
        </div>

        <div className="mb-4">
          <L part="category">{i18next.t('Category')}</L>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={i18next.t('Category')}>
            {CATEGORIES.map((c) => <Choice key={c} role="radio" on={t.category === c} label={c} tip={CATEGORY[c].what} onClick={() => setCategory(c)} testid={`tpl-cat-${c}`} />)}
          </div>
          {!auth && <div className="hlp">{i18next.t('WhatsApp has the final say: if it thinks the message belongs in another category it moves it there, and you are told.')}</div>}
        </div>

        {auth ? (
          <div className="mb-4" data-testid="tpl-auth">
            <L part="body">{i18next.t('One-time code message')}</L>
            <div className="rounded-xl border border-line p-3">
              <div className="mb-2 text-[12.5px] text-mute">{i18next.t('WhatsApp writes this message itself: “{{body}}” You choose what goes around it.', { body: AUTH_BODY })}</div>
              <Check checked={!!t.securityLine} onChange={(v) => set({ securityLine: v, body: authBody(v) })}><span className="text-[12.5px]">{i18next.t('Add “For your security, do not share this code.”')}</span></Check>
              <div className="mt-2.5 grid grid-cols-3 gap-3">
                <div><label className="lbl">{i18next.t('Code expires after (minutes)')}</label><input type="number" min={0} max={90} className="fld" value={authMinutes(t.footer) || ''} placeholder={i18next.t('No expiry line')} onChange={(e) => set({ footer: authFooter(Math.min(90, Math.max(0, +e.target.value || 0))) })} data-testid="tpl-auth-expiry" /></div>
                <div><label className="lbl">{i18next.t('Label of the copy button')}</label><input className="fld" maxLength={LIMITS.tplButton} value={t.buttons[0]?.text || ''} onChange={(e) => set({ buttons: [{ kind: 'copy', text: e.target.value }] })} /></div>
                <div><label className="lbl">{i18next.t('Example code for the reviewer')}</label><input className="fld" value={t.samples[0] || ''} placeholder="482913" onChange={(e) => set({ samples: [e.target.value] })} data-testid="tpl-sample" /></div>
              </div>
              <div className="hlp">{i18next.t('In a flow, {{variable}} is the code you send, usually from a webhook.', { variable: '{{1}}' })}</div>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4">
              <L opt part="header">{i18next.t('Attachment')}</L>
              <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={i18next.t('Attachment')} data-testid="tpl-header">
                {([['', 'Ban', i18next.t('None')], ['Image', 'Image', i18next.t('Image')], ['Video', 'Video', i18next.t('Video')], ['Document', 'FileText', i18next.t('Document')]] as const).map(([k, icon, label]) => {
                  const on = k ? t.header?.kind === k : !t.header || t.header.kind === 'Text';
                  return <button key={k} role="radio" aria-checked={on} className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold ${on ? 'border-brand bg-hover text-brand ring-1 ring-brand' : 'border-line hover:bg-page'}`} onClick={() => !on && set({ header: k ? { kind: k } : undefined })} data-testid={`tpl-attach-${k || 'none'}`}><Icon name={icon} size={13} />{label}</button>;
                })}
              </div>
              {t.header && t.header.kind !== 'Text' && (
                <>
                  <input className="fld mt-2" value={t.header.sample || ''} placeholder={i18next.t('Link to an example {{kind}}: https://…', { kind: t.header.kind.toLowerCase() })} onChange={(e) => set({ header: { ...t.header!, sample: e.target.value.trim() } })} data-testid="tpl-header-sample" />
                  <div className="hlp">{i18next.t('The contact gets the {{kind}} with the message. The example is only for WhatsApp’s reviewer: you attach the actual {{kind}} each time you use the template in a flow.', { kind: t.header.kind.toLowerCase() })}</div>
                </>
              )}
              {t.header?.kind === 'Text' ? (
                <div className="mt-2 flex items-center gap-2" data-testid="tpl-title-row">
                  <span className="shrink-0 text-[12.5px] font-semibold">{i18next.t('Title')}</span>
                  <input className="fld" maxLength={LIMITS.header} value={t.header.text || ''} placeholder={i18next.t('Short title, up to 60 characters')} onChange={(e) => set({ header: { kind: 'Text', text: e.target.value } })} data-testid="tpl-title" />
                  <button className="ib shrink-0" onClick={() => set({ header: undefined })} aria-label={i18next.t('Remove the title')}><Icon name="X" size={13} /></button>
                </div>
              ) : !t.header && <button className="mt-1.5 text-[12px] font-medium text-brand" onClick={() => set({ header: { kind: 'Text', text: '' } })} data-testid="tpl-add-title">{i18next.t('+ Add a title line instead')}</button>}
            </div>
            <div className="mb-4">
              <div className="flex items-end gap-3"><div className="flex-1"><L part="body">{i18next.t('Body')}</L></div><button className="ai-btn mb-1" onClick={askTemplateDraft} data-tip={i18next.t('Describe the message in Glific AI and pick a draft')} data-testid="tpl-draft-ai"><Icon name="Sparkles" size={12} />{i18next.t('Draft with AI')}</button><button className="mb-1 text-[12px] font-medium text-brand" onClick={() => set({ body: `${t.body}{{${n + 1}}}` })} data-testid="tpl-add-var">{i18next.t('+ Add variable')} {`{{${n + 1}}}`}</button></div>
              <textarea className="fld" rows={5} value={t.body} onChange={(e) => set({ body: e.target.value })} placeholder={i18next.t('Hi {{first}}, your session is on {{second}}.', { first: '{{1}}', second: '{{2}}' })} data-testid="tpl-body" />
              <div className="hlp">{i18next.t('{{used}} / {{max}}. Variables like {{example}} are replaced with real values (a name, a date) when the message is sent.', { used: t.body.length, max: LIMITS.body, example: '{{1}}' })}</div>
              {n > 0 && (
                <div className="mt-2 rounded-xl bg-page p-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold">{i18next.t('Example values for the reviewer')}{flagged('samples') && <Flag />}</div>
                  <div className="grid grid-cols-2 gap-2">{Array.from({ length: n }, (_, i) => <div key={i} className="flex items-center gap-2"><span className="w-10 font-mono text-[12px] text-mute">{`{{${i + 1}}}`}</span><input className="fld" value={t.samples[i] || ''} placeholder={i === 0 ? i18next.t('e.g. Asha') : i18next.t('example')} onChange={(e) => { const s = [...t.samples]; s[i] = e.target.value; set({ samples: s }); }} data-testid="tpl-sample" /></div>)}</div>
                </div>
              )}
            </div>
            <div className="mb-4"><L opt part="footer">{i18next.t('Footer')}</L><input className="fld" maxLength={LIMITS.footer} value={t.footer || ''} placeholder={i18next.t('e.g. Reply STOP to opt out')} onChange={(e) => set({ footer: e.target.value })} /></div>
            <div className="mb-2">
              <L opt part="buttons">{i18next.t('What can the contact do with it?')}</L>
              <div className="mb-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={i18next.t('Kind of buttons')}>
                {BUTTON_MODES.map(([id, icon, title, sub]) => <Choice key={id} role="radio" on={btnMode === id} icon={icon} label={title} tip={sub} onClick={() => btnMode !== id && set({ buttons: firstButtons(id, forms) })} testid={`tpl-btn-${id}`} />)}
              </div>
              {btnMode === 'form' ? t.buttons.map((b, i) => (
                <div key={i} className="grid grid-cols-2 gap-2" data-testid="tpl-form-row">
                  <div>
                    <label className="lbl">{i18next.t('Form to open')}</label>
                    <select className="fld" value={b.value || ''} onChange={(e) => setBtn(i, { value: e.target.value })} data-testid="tpl-form">
                      <option value="">{i18next.t('Choose a form')}</option>
                      {forms.map((f) => <option key={f.name} value={f.name} disabled={f.status !== 'Published'}>{f.name}{f.status !== 'Published' ? ` ${i18next.t('(draft: publish it first)')}` : ''}</option>)}
                    </select>
                    {forms.find((f) => f.name === b.value) && <div className="hlp">{forms.find((f) => f.name === b.value)!.about}</div>}
                  </div>
                  <div><label className="lbl">{i18next.t('Button label')}</label><input className="fld" value={b.text} maxLength={LIMITS.tplButton} placeholder={i18next.t('e.g. Book a visit')} onChange={(e) => setBtn(i, { text: e.target.value })} data-testid="tpl-btn-label" /></div>
                </div>
              )) : t.buttons.map((b, i) => (
                <div key={i} className="mb-1.5">
                  <div className="flex items-center gap-2">
                    {b.kind !== 'quick' && <select className="fld !w-36 shrink-0" value={b.kind} onChange={(e) => setBtn(i, { kind: e.target.value as any, value: e.target.value === 'url' ? 'https://' : '+91 ', sample: undefined })}><option value="url" disabled={b.kind !== 'url' && t.buttons.some((x) => x.kind === 'url')}>{i18next.t('Visit website')}</option><option value="phone" disabled={b.kind !== 'phone' && t.buttons.some((x) => x.kind === 'phone')}>{i18next.t('Call phone')}</option></select>}
                    <input className="fld" value={b.text} maxLength={LIMITS.tplButton} placeholder={i18next.t('Button label')} onChange={(e) => setBtn(i, { text: e.target.value })} data-testid="tpl-btn-label" />
                    {b.kind !== 'quick' && <input className="fld" value={b.value || ''} placeholder={b.kind === 'url' ? 'https://example.org/page' : '+91 98765 43210'} onChange={(e) => setBtn(i, { value: e.target.value })} data-testid="tpl-btn-value" />}
                    <button className="ib shrink-0" onClick={() => set({ buttons: t.buttons.filter((_, j) => j !== i) })} aria-label={i18next.t('Remove button')}><Icon name="X" size={13} /></button>
                  </div>
                  {b.kind === 'url' && (/\{\{1\}\}$/.test(b.value || '')
                    ? <div className="mt-1 flex items-center gap-2 pl-[152px]"><span className="shrink-0 text-[12px] text-mute">{i18next.t('Example of what replaces {{variable}}:', { variable: '{{1}}' })}</span><input className="fld" value={b.sample || ''} placeholder="asha-2041" onChange={(e) => setBtn(i, { sample: e.target.value })} data-testid="tpl-btn-sample" /></div>
                    : <button className="mt-0.5 pl-[152px] text-[12px] font-medium text-brand" onClick={() => setBtn(i, { value: `${(b.value || 'https://').replace(/\/?$/, '/')}{{1}}` })} data-testid="tpl-btn-dynamic">{i18next.t('+ Make the link different for each contact')}</button>)}
                </div>
              ))}
              {(btnMode === 'quick' || btnMode === 'cta') && t.buttons.length < (btnMode === 'quick' ? LIMITS.tplQuick : LIMITS.tplCta) && <button className="text-[12.5px] font-medium text-brand" onClick={() => set({ buttons: [...t.buttons, btnMode === 'quick' ? { kind: 'quick', text: '' } : { kind: t.buttons.some((b) => b.kind === 'url') ? 'phone' : 'url', text: '', value: t.buttons.some((b) => b.kind === 'url') ? '+91 ' : 'https://' }] })} data-testid="tpl-add-btn">{i18next.t('+ Add button')}</button>}
              <div className="hlp">
                {btnMode === 'quick' ? i18next.t('Each quick reply becomes its own path in the flow.')
                  : btnMode === 'cta' ? i18next.t('A link can end with {{variable}} to make it different for each contact. One link and one phone number at most.', { variable: '{{1}}' })
                  : btnMode === 'form' ? i18next.t('The contact fills in the form without leaving WhatsApp. Their answers come back to the flow as a reply, so put a “Wait for Response” step after the message.')
                  : i18next.t('Buttons make it easier to answer than typing.')}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex w-[320px] shrink-0 flex-col border-l border-line bg-page p-4">
        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-mute uppercase">{i18next.t('Preview with example values')}</div>
        <TplPreview t={t} />
        <div className="mt-3 min-h-0 flex-1 overflow-auto text-[12px]" data-testid="tpl-problems">
          {problems.map((p) => <div key={p.text} className="mb-1 flex gap-1.5 text-amber"><Icon name="TriangleAlert" size={12} className="mt-0.5 shrink-0" />{p.text}</div>)}
          {!problems.length && unchanged && <div className="flex gap-1.5 text-amber"><Icon name="TriangleAlert" size={12} className="mt-0.5 shrink-0" />{i18next.t('Nothing has changed yet. WhatsApp would reject the same template again.')}</div>}
          {!problems.length && !unchanged && <div className="flex gap-1.5 text-brand"><Icon name="CircleCheck" size={13} className="mt-0.5 shrink-0" />{i18next.t('Passes the checks WhatsApp most often rejects for.')}</div>}
        </div>
        <Button isDisabled={problems.length > 0 || unchanged} onPress={submit} data-testid="tpl-submit">{fixing ? i18next.t('Submit again for approval') : i18next.t('Submit for approval')}</Button>
        <div className="hlp">{i18next.t('Submitted as {{category}} in {{language}}. You can keep building; the status shows on the template and in your notifications.', { category: t.category, language: t.language })}</div>
      </div>
    </div>
  );
}
