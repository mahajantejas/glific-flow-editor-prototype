// One more language for a template: every piece of wording next to its original, then submitted for its own approval.
import { useState } from 'react';
import i18next from 'i18next';
import { useStore } from '../../../store/FlowStore';
import { LIMITS } from '../../../common/StepRegistry';
import { saveTemplate } from '../../../api';
import type { TplLang } from '../../../api/types';
import { blankLang, inLang, langProblems, logged, partsToTranslate, varCount } from '../../../common/Templates';
import { Button, Icon } from '../../../components/UI/UI';
import { TplPreview } from './TplPreview';

const Pair = ({ label, original, children }: { label: string; original: string; children: React.ReactNode }) => (
  <div className="mb-3">
    <div className="mb-1 text-[12.5px] font-semibold">{label}</div>
    <div className="grid grid-cols-2 gap-3">
      <div className="rounded-[0.6rem] border border-line bg-page px-2.5 py-1.5 text-[13px] whitespace-pre-wrap text-ink/80">{original}</div>
      <div>{children}</div>
    </div>
  </div>
);

export function LanguageEditor({ name, lang, preset, onDone, onBack }: { name: string; /** A language already on the template, to fix and submit again. */ lang?: string; /** Language chosen before opening. */ preset?: string; onDone: (lang: string) => void; onBack: () => void }) {
  const t = useStore((s) => s.assets.templates.find((x) => x.name === name));
  const mut = useStore((s) => s.mutAssets);
  const notify = useStore((s) => s.notify);
  const LANGS = useStore((s) => s.assets.languages);
  const existing = t?.langs.find((x) => x.lang === lang);
  const [l, setL] = useState<TplLang>(() => (existing ? { ...blankLang(t!), ...structuredClone(existing), buttons: t!.buttons.map((_b, i) => existing.buttons?.[i] || '') } : blankLang(t!, preset)));
  if (!t) return null;
  const set = (p: Partial<TplLang>) => setL((x) => ({ ...x, ...p }));
  const need = partsToTranslate(t);
  const free = LANGS.filter((x) => x !== t.language && !t.langs.some((y) => y.lang === x));
  const problems = langProblems(t, l);
  const rejected = existing?.status === 'Rejected';
  const same = !!existing && rejected && JSON.stringify([existing.body, existing.header || '', existing.footer || '', existing.buttons || []]) === JSON.stringify([l.body, l.header || '', l.footer || '', (l.buttons || []).filter(Boolean)]);
  const vars = Array.from({ length: varCount(t.body) }, (_, i) => `{{${i + 1}}}`);
  const fixed = [
    vars.length > 1 ? i18next.t('The variables {{list}} and their example values', { list: vars.join(' ') }) : vars.length ? i18next.t('The variable {{list}} and its example value', { list: vars[0] }) : '',
    t.header && t.header.kind !== 'Text' ? i18next.t('The {{kind}} in the header', { kind: t.header.kind.toLowerCase() }) : '',
    t.buttons.some((b) => b.kind === 'url') ? i18next.t('The website link') : '',
    t.buttons.some((b) => b.kind === 'phone') ? i18next.t('The phone number') : '',
    t.buttons.some((b) => b.kind === 'form') ? i18next.t('The form the button opens (translate the form itself where forms are managed)') : '',
    i18next.t('The category, {{category}}', { category: t.category }),
  ].filter(Boolean);
  const submit = () => {
    const next: TplLang = { ...l, header: need.header ? l.header : undefined, footer: need.footer ? l.footer : undefined, buttons: t.buttons.length ? l.buttons : undefined, status: 'Pending', reason: undefined, submittedAt: Date.now(), decidedAt: undefined };
    mut((a) => {
      const x = a.templates.find((y) => y.name === name)!;
      const i = x.langs.findIndex((y) => y.lang === l.lang);
      if (i >= 0) x.langs[i] = next; else x.langs.push(next);
      x.history = logged(x, existing ? i18next.t('{{language}} changed and submitted again', { language: l.lang }) : i18next.t('{{language}} submitted to WhatsApp', { language: l.lang }));
    });
    void saveTemplate({ name, langs: [...t.langs.filter((y) => y.lang !== l.lang), next] });
    notify(i18next.t('The {{language}} version of {{name}} was sent to WhatsApp for approval.', { language: l.lang, name }));
    onDone(l.lang);
  };
  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1 overflow-auto p-5" data-testid="tpl-lang-editor">
        <button className="mb-3 flex items-center gap-1 text-[12.5px] font-medium text-brand" onClick={onBack}><Icon name="ArrowLeft" size={13} />{i18next.t('Back to {{name}}', { name })}</button>
        {existing?.status === 'Rejected' && (
          <div className="mb-4 rounded-xl border border-red/30 bg-[#fdeaea] p-3 text-[12.5px]" data-testid="tpl-lang-reason">
            <div className="flex items-center gap-1.5 font-semibold text-red"><Icon name="CircleX" size={14} />{i18next.t('WhatsApp rejected the {{language}} version', { language: existing.lang })}</div>
            {existing.reason && <div className="mt-1"><b>{i18next.t('Reason:')}</b> {existing.reason}</div>}
            <div className="mt-1 text-ink/80">{i18next.t('The {{language}} original is not affected and keeps sending. Until this is approved, contacts who chose {{rejected}} get the {{language}} version.', { language: t.language, rejected: existing.lang })}</div>
          </div>
        )}
        <div className="mb-4 grid grid-cols-2 gap-3">
          <div>
            <div className="mb-1 text-[12.5px] font-semibold">{i18next.t('Original')}</div>
            <div className="rounded-[0.6rem] border border-line bg-page px-2.5 py-1.5 text-[13px] text-ink/80">{t.language}</div>
          </div>
          <div>
            <div className="mb-1 text-[12.5px] font-semibold">{i18next.t('New language')}</div>
            {existing
              ? <div className="rounded-[0.6rem] border border-line bg-page px-2.5 py-1.5 text-[13px] text-ink/80">{existing.lang}</div>
              : <select className="fld" value={l.lang} onChange={(e) => set({ lang: e.target.value })} data-testid="tpl-lang"><option value="">{i18next.t('Choose a language')}</option>{free.map((x) => <option key={x}>{x}</option>)}</select>}
          </div>
        </div>

        {need.header && <Pair label={i18next.t('Header')} original={t.header!.text || ''}><input className="fld" maxLength={LIMITS.header} value={l.header || ''} onChange={(e) => set({ header: e.target.value })} data-testid="tpl-lang-header" /></Pair>}
        {need.body ? (
          <Pair label={i18next.t('Body')} original={t.body}>
            <textarea className="fld" rows={Math.max(4, Math.ceil(t.body.length / 45))} value={l.body} onChange={(e) => set({ body: e.target.value })} data-testid="tpl-lang-body" />
            {vars.length > 0 && <div className="mt-1 flex flex-wrap items-center gap-1 text-[12px] text-mute">{i18next.t('Put in:')}{vars.map((v) => <button key={v} className={`rounded border px-1.5 font-mono ${l.body.includes(v) ? 'border-line text-mute' : 'border-brand text-brand'}`} onClick={() => set({ body: `${l.body}${l.body && !/\s$/.test(l.body) ? ' ' : ''}${v}` })}>{v}{l.body.includes(v) ? ' ✓' : ''}</button>)}</div>}
          </Pair>
        ) : <div className="mb-3 rounded-xl bg-page p-2.5 text-[12.5px] text-mute">{i18next.t('WhatsApp writes one-time code messages itself in every language, so there is nothing to translate. Choose the language and submit.')}</div>}
        {need.footer && <Pair label={i18next.t('Footer')} original={t.footer || ''}><input className="fld" maxLength={LIMITS.footer} value={l.footer || ''} onChange={(e) => set({ footer: e.target.value })} data-testid="tpl-lang-footer" /></Pair>}
        {need.buttons.map((b, i) => (
          <Pair key={i} label={need.buttons.length > 1 ? i18next.t('Button {{n}}', { n: i + 1 }) : i18next.t('Button')} original={b.text}>
            <input className="fld" maxLength={LIMITS.tplButton} value={l.buttons?.[i] || ''} onChange={(e) => set({ buttons: t.buttons.map((_x, j) => (j === i ? e.target.value : l.buttons?.[j] || '')) })} data-testid="tpl-lang-button" />
          </Pair>
        ))}

        <div className="mt-4 rounded-xl bg-page p-2.5 text-[12px]">
          <div className="mb-1 font-semibold">{i18next.t('Stays the same in every language')}</div>
          <ul className="list-disc pl-4 text-mute">{fixed.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </div>

      <div className="flex w-[320px] shrink-0 flex-col border-l border-line bg-page p-4">
        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-mute uppercase">{i18next.t('Preview')}</div>
        <TplPreview t={inLang(t, l)} lang={l.lang || i18next.t('New language')} />
        <div className="mt-3 min-h-0 flex-1 overflow-auto text-[12px]" data-testid="tpl-lang-problems">
          {problems.map((p) => <div key={p} className="mb-1 flex gap-1.5 text-amber"><Icon name="TriangleAlert" size={12} className="mt-0.5 shrink-0" />{p}</div>)}
          {!problems.length && same && <div className="flex gap-1.5 text-amber"><Icon name="TriangleAlert" size={12} className="mt-0.5 shrink-0" />{i18next.t('Nothing has changed yet. WhatsApp would reject the same text again.')}</div>}
          {!problems.length && !same && <div className="flex gap-1.5 text-brand"><Icon name="CircleCheck" size={13} className="mt-0.5 shrink-0" />{i18next.t('Everything is translated and the variables match.')}</div>}
        </div>
        <Button isDisabled={problems.length > 0 || same} onPress={submit} data-testid="tpl-lang-submit">{existing ? i18next.t('Submit again for approval') : i18next.t('Submit for approval')}</Button>
        <div className="hlp">{i18next.t('Each language is reviewed separately. Contacts get the version matching their language; everyone else gets {{language}}.', { language: t.language })}</div>
      </div>
    </div>
  );
}
