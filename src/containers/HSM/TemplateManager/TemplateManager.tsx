// HSM template journey without leaving the flow: browse, pick from the library, apply for a new one, follow its
// status and category, fix a rejection, react to a category change, add languages, delete.
import { useEffect, useState } from 'react';
import i18next from 'i18next';
import { useStore } from '../../../store/FlowStore';
import { syncTemplates } from '../../../api';
import type { Template, TplCategory, TplLang, TplStatus } from '../../../api/types';
import { CATEGORIES, TYPE_LABEL, attentionOf, blankTemplate, copyName, inLang, kindsOf, typeOf, type TplType } from '../../../common/Templates';
import { Button, Icon } from '../../../components/UI/UI';
import { LanguageEditor } from './LanguageEditor';
import { TemplateDetail } from './TemplateDetail';
import { TemplateWizard, type WizardMode } from './TemplateWizard';
import { CategoryChip, StatusChip, TplPreview } from './TplPreview';

export { StatusChip, CategoryChip, TplPreview };

/** What people come to the library for. */
const USE_CASES = ['Reminders', 'Confirmations', 'Feedback', 'Support', 'Payments', 'Bookings', 'Events and outreach', 'Verification codes'] as const;
const USE_CASE_LABEL: Record<(typeof USE_CASES)[number], string> = {
  Reminders: i18next.t('Reminders'), Confirmations: i18next.t('Confirmations'), Feedback: i18next.t('Feedback'), Support: i18next.t('Support'), Payments: i18next.t('Payments'),
  Bookings: i18next.t('Bookings'), 'Events and outreach': i18next.t('Events and outreach'), 'Verification codes': i18next.t('Verification codes'),
};
type LibEntry = Omit<Template, 'status' | 'langs' | 'language'> & {
  useCase: (typeof USE_CASES)[number];
  /** The same template ready-made in other languages. Every entry is written in English. */
  also?: Record<string, Pick<TplLang, 'body' | 'header' | 'footer' | 'buttons'>>;
};
/** Ready-made templates, one or more of each kind. Wording is illustrative; the real library comes from WhatsApp. */
const LIBRARY: LibEntry[] = [
  { name: 'session_reminder', useCase: 'Reminders', category: 'Utility', body: 'Hi {{1}}, this is a reminder for your session on {{2}} at {{3}}. Reply if you need to reschedule.', buttons: [{ kind: 'quick', text: 'I will attend' }, { kind: 'quick', text: 'Reschedule' }], samples: ['Asha', 'Friday 21 Nov', '10:00 am'],
    also: { Hindi: { body: 'नमस्ते {{1}}, यह {{2}} को {{3}} बजे होने वाले आपके सत्र की याद दिलाने के लिए है। समय बदलना हो तो जवाब दें।', buttons: ['ज़रूर आएँगे', 'समय बदलें'] } } },
  { name: 'registration_confirmed', useCase: 'Confirmations', category: 'Utility', body: 'Thank you {{1}}. Your registration for {{2}} is confirmed. Your reference number is {{3}}.', buttons: [], samples: ['Asha', 'the Poshan programme', 'PN-2041'],
    also: { Hindi: { body: 'धन्यवाद {{1}}। {{2}} के लिए आपका पंजीकरण पक्का हो गया है। आपका संदर्भ नंबर {{3}} है।' } } },
  { name: 'document_received', useCase: 'Confirmations', category: 'Utility', body: 'Hi {{1}}, we have received your {{2}}. We will get back to you within {{3}} working days.', buttons: [], samples: ['Asha', 'application form', '3'] },
  { name: 'feedback_request', useCase: 'Feedback', category: 'Utility', body: 'Hi {{1}}, you recently completed {{2}}. Could you tell us how it went? It takes one minute.', buttons: [{ kind: 'quick', text: 'Give feedback' }], samples: ['Asha', 'week 4 of the programme'],
    also: { Hindi: { body: 'नमस्ते {{1}}, आपने हाल ही में {{2}} पूरा किया है। क्या आप बताएँगे कि यह कैसा रहा? इसमें एक मिनट लगेगा।', buttons: ['राय दें'] } } },
  { name: 'support_followup', useCase: 'Support', category: 'Utility', header: { kind: 'Text', text: 'About your request' }, body: 'Hi {{1}}, a team member has replied to your question about {{2}}.', buttons: [{ kind: 'url', text: 'Open the answer', value: 'https://example.org/help/{{1}}', sample: 'q-2041' }, { kind: 'phone', text: 'Call us', value: '+91 98765 43210' }], samples: ['Asha', 'vaccination dates'] },
  { name: 'payment_receipt', useCase: 'Payments', category: 'Utility', header: { kind: 'Document', sample: 'https://example.org/media/receipt.pdf' }, body: 'Hi {{1}}, we received your payment of {{2}} on {{3}}. Your receipt is attached.', buttons: [], samples: ['Asha', '₹ 500', '19 Nov 2026'] },
  { name: 'visit_booking', useCase: 'Bookings', category: 'Utility', body: 'Hi {{1}}, your next check-up is due. Pick a day and time that suits you.', footer: 'Takes about one minute', buttons: [{ kind: 'form', text: 'Book a visit', value: 'Clinic visit booking' }], samples: ['Asha'] },
  { name: 'camp_invitation', useCase: 'Events and outreach', category: 'Marketing', header: { kind: 'Image', sample: 'https://example.org/media/health-camp.jpg' }, body: 'Namaste {{1}}! A free health camp is coming to {{2}} this month. Would you like the details?', buttons: [{ kind: 'quick', text: 'Yes, tell me' }, { kind: 'quick', text: 'No thanks' }], samples: ['Asha', 'Rampur'],
    also: { Hindi: { body: 'नमस्ते {{1}}! इस महीने {{2}} में एक निःशुल्क स्वास्थ्य शिविर लग रहा है। क्या आप इसकी जानकारी चाहेंगे?', buttons: ['हाँ, बताइए', 'नहीं, धन्यवाद'] } } },
  { name: 'verification_code', useCase: 'Verification codes', category: 'Authentication', body: '{{1}} is your verification code. For your security, do not share this code.', securityLine: true, footer: 'This code expires in 10 minutes.', buttons: [{ kind: 'copy', text: 'Copy code' }], samples: ['482913'] },
];
const LIB_LANGS = ['English', ...new Set(LIBRARY.flatMap((t) => Object.keys(t.also || {})))];
/** A library entry as a template to start from, in English or one of its other languages. */
const fromLibrary = ({ useCase: _u, also, ...t }: LibEntry, lang: string): Template => {
  const base = blankTemplate(structuredClone(t));
  const l = also?.[lang];
  return l ? { ...inLang(base, { lang, status: 'Pending', ...l }), language: lang } : base;
};

type View =
  | { kind: 'list' }
  | { kind: 'wizard'; t: Template; mode: WizardMode; from?: Template; ai?: boolean }
  | { kind: 'lang'; name: string; lang?: string; preset?: string };

export function TemplateManager({ current, start, onPick, onClose }: { current?: string; /** Go straight to fixing `current` (it was rejected) or to a new template. */ start?: 'fix' | 'new'; onPick: (name: string) => void; onClose: () => void }) {
  const templates = useStore((s) => s.assets.templates);
  const names = templates.map((t) => t.name);
  // applying for a new template starts in the library: most needs are met by a ready-made one
  const [tab, setTab] = useState<'mine' | 'library'>(start === 'new' ? 'library' : 'mine');
  const [sel, setSel] = useState(current || '');
  const [view, setView] = useState<View>(() => {
    const cur = templates.find((t) => t.name === current);
    if (start === 'fix' && cur && (cur.status === 'Rejected' || cur.status === 'Failed')) return { kind: 'wizard', t: structuredClone(cur), mode: 'fix', from: cur };
    return { kind: 'list' };
  });
  const [filter, setFilter] = useState<TplStatus | 'All' | 'Attention'>('All');
  const [category, setCategory] = useState<TplCategory | ''>('');
  const [q, setQ] = useState('');
  const [libType, setLibType] = useState<TplType | ''>('');
  const [libLang, setLibLang] = useState('');
  const [libUse, setLibUse] = useState('');
  // while Glific AI drafts the wording, the workspace moves over so the AI panel shows beside it
  const beside = useStore((s) => s.tplDrafting && s.side === 'assistant');
  const [checked, setChecked] = useState(0);
  const attention = templates.filter((t) => attentionOf(t));
  const list = templates.filter((t) => (filter === 'All' || (filter === 'Attention' ? !!attentionOf(t) : t.status === filter)) && (!category || t.category === category) && (!q.trim() || `${t.name} ${t.body}`.toLowerCase().includes(q.trim().toLowerCase())));
  const lib = LIBRARY.filter((t) => (!libType || typeOf(t) === libType) && (!libUse || t.useCase === libUse) && (!libLang || libLang === 'English' || !!t.also?.[libLang]));
  const scratch = (ai?: boolean) => setView({ kind: 'wizard', t: blankTemplate(), mode: 'new', ai });
  useEffect(() => { document.body.classList.add('tpl-open'); return () => document.body.classList.remove('tpl-open'); }, []);
  const copy = (t: Template, asCategory?: TplCategory) => setView({ kind: 'wizard', mode: 'copy', from: t, t: blankTemplate({ ...structuredClone(t), name: copyName(t.name, names), category: asCategory || t.category, status: 'Pending', reason: undefined, reasonPart: undefined, langs: [], categoryChange: undefined, history: undefined, submittedAt: undefined, decidedAt: undefined }) });
  const use = (n: string) => { onPick(n); onClose(); };
  const title = view.kind === 'wizard' ? (view.mode === 'fix' ? i18next.t('Edit {{name}}', { name: view.t.name }) : i18next.t('New template')) : view.kind === 'lang' ? (view.lang ? i18next.t('{{name}} in {{language}}', { name: view.name, language: view.lang }) : i18next.t('Add a language to {{name}}', { name: view.name })) : i18next.t('HSM templates');
  return (
    <div className={`fixed inset-y-0 left-0 z-[60] flex items-center justify-center bg-[#04140c]/30 transition-[right] ${beside ? 'right-[382px] p-4' : 'right-0 p-8'}`} style={{ visibility: 'visible' }} data-testid="tpl-manager">
      <div className="pop flex h-full max-h-[860px] w-full max-w-[1120px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-label={i18next.t('Templates')}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <Icon name="FileText" size={18} color="#119656" />
          <div className="flex-1"><div className="text-[16px] font-semibold" data-testid="tpl-title">{title}</div><div className="text-[12px] text-mute">{view.kind === 'list' ? i18next.t('Choose the template this message sends, or apply for a new one. Templates are pre-approved messages for when the contact has not written in the last 24 hours.') : i18next.t('Pre-approved messages you can send when the contact has not written in the last 24 hours.')}</div></div>
          <button className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[12.5px] font-medium hover:bg-hover" onClick={onClose} aria-label={i18next.t('Back to the step')} data-testid="tpl-back"><Icon name="ArrowLeft" size={13} />{i18next.t('Back to the step')}</button>
        </div>
        {view.kind === 'wizard' ? (
          <TemplateWizard key={`${view.mode}:${view.t.name}:${view.t.language}`} start={view.t} mode={view.mode} from={view.from} ai={view.ai} onBack={() => setView({ kind: 'list' })} onDone={(n) => { setView({ kind: 'list' }); setTab('mine'); setFilter('All'); setCategory(''); setQ(''); setSel(n); }} />
        ) : view.kind === 'lang' ? (
          <LanguageEditor key={`${view.name}:${view.lang || view.preset || ''}`} name={view.name} lang={view.lang} preset={view.preset} onBack={() => setView({ kind: 'list' })} onDone={() => setView({ kind: 'list' })} />
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center gap-2 px-5 pt-3">
                <div className="inline-flex rounded-lg border border-line p-0.5">
                  {([['mine', i18next.t('Your templates ({{n}})', { n: templates.length })], ['library', i18next.t('Template library')]] as const).map(([id, label]) => <button key={id} className={`rounded-md px-3 py-1 text-[12.5px] ${tab === id ? 'bg-hover font-semibold text-brand' : 'text-mute'}`} onClick={() => setTab(id)} data-testid={`tpl-tab-${id}`}>{label}</button>)}
                </div>
                <span className="flex-1" />
                {tab === 'mine' && <button className="flex items-center gap-1 text-[12px] text-mute hover:text-brand" onClick={() => void syncTemplates().then((r) => setChecked(r.checkedAt))} title={i18next.t('Ask WhatsApp for the latest status and category of every template')} data-testid="tpl-sync"><Icon name="RefreshCw" size={12} />{checked ? i18next.t('Statuses checked at {{time}}', { time: new Date(checked).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }) : i18next.t('Check statuses')}</button>}
                {tab === 'mine' && <Button size="sm" onPress={() => setTab('library')} data-testid="tpl-new"><Icon name="Plus" size={14} />{i18next.t('New template')}</Button>}
              </div>
              {tab === 'mine' ? (
                <>
                  <div className="flex flex-wrap items-center gap-1 px-5 pt-2.5">
                    {attention.length > 0 && <button className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${filter === 'Attention' ? 'bg-amber text-white' : 'bg-[#fdf3e3] text-[#92400e]'}`} onClick={() => setFilter(filter === 'Attention' ? 'All' : 'Attention')} data-testid="tpl-filter-attention"><Icon name="TriangleAlert" size={11} />{i18next.t('Needs you {{n}}', { n: attention.length })}</button>}
                    {(['All', 'Approved', 'Pending', 'Rejected', 'Failed', 'Deleted'] as const).map((f) => <button key={f} className={`rounded-full px-2.5 py-0.5 text-[12px] ${filter === f ? 'bg-ink text-white' : 'bg-page text-mute'}`} onClick={() => setFilter(f)} data-testid={`tpl-filter-${f}`}>{f}{f !== 'All' ? ` ${templates.filter((t) => t.status === f).length}` : ''}</button>)}
                    <span className="flex-1" />
                    <select className="fld !w-auto !py-0.5 !text-[12px]" value={category} onChange={(e) => setCategory(e.target.value as TplCategory | '')} aria-label={i18next.t('Category')} data-testid="tpl-filter-category"><option value="">{i18next.t('All categories')}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{c} {templates.filter((t) => t.category === c).length}</option>)}</select>
                    <input className="fld !w-40 !py-0.5 !text-[12px]" value={q} placeholder={i18next.t('Search')} onChange={(e) => setQ(e.target.value)} aria-label={i18next.t('Search your templates')} data-testid="tpl-search" />
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
                    {list.map((t) => {
                      const why = attentionOf(t);
                      return (
                        <div key={t.name} role="button" tabIndex={0} className={`mb-1.5 block w-full cursor-pointer rounded-xl border p-2.5 text-left ${sel === t.name ? 'border-brand bg-hover' : 'border-line hover:bg-page'} ${t.status === 'Deleted' ? 'opacity-60' : ''}`} onClick={() => setSel(t.name)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setSel(t.name); }} data-testid={`tpl-row-${t.name}`}>
                          <div className="flex items-center gap-2">
                            <span className="truncate font-mono text-[13px] font-semibold">{t.name}</span><CategoryChip t={t} /><span className="flex-1" /><StatusChip s={t.status} />
                            {t.name === current
                              ? <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[12px] font-semibold text-white" data-testid="tpl-row-current"><Icon name="Check" size={12} color="#fff" />{i18next.t('In this message')}</span>
                              : (t.status === 'Approved' || t.status === 'Pending') && <button className="shrink-0 rounded-lg border border-brand bg-white px-2.5 py-1 text-[12px] font-semibold text-brand hover:bg-brand hover:text-white" onClick={(e) => { e.stopPropagation(); use(t.name); }} title={t.status === 'Pending' ? i18next.t('It is delivered once WhatsApp approves it.') : undefined} data-testid={`tpl-row-use-${t.name}`}>{i18next.t('Use this')}</button>}
                          </div>
                          <div className="mt-0.5 line-clamp-1 text-[12.5px] text-ink/80">{t.body}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] text-mute">{[t.language, ...t.langs.map((l) => `${l.lang}${l.status !== 'Approved' ? ` (${l.status.toLowerCase()})` : ''}`)].map((l) => <span key={l} className="rounded-full border border-line px-1.5">{l}</span>)}{kindsOf(t).map((k) => <span key={k} className="rounded-full bg-page px-1.5">{k}</span>)}</div>
                          {why && <div className="mt-1 flex items-center gap-1 text-[11.5px] font-medium text-[#b45309]" data-testid="tpl-row-attention"><Icon name="TriangleAlert" size={11} />{why}</div>}
                        </div>
                      );
                    })}
                    {!list.length && <div className="p-6 text-center text-[13px] text-mute">{i18next.t('No templates match.')}</div>}
                  </div>
                </>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto px-5 py-3" data-testid="tpl-library">
                  <div className="mb-2.5 flex items-center gap-3 rounded-xl border border-brand/30 bg-hover px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold">{i18next.t('Start from a ready-made template')}</div>
                      <div className="text-[12px] text-ink/80">{i18next.t('Pick one, change the words if you need to, and submit. Their wording follows WhatsApp’s rules, so they are usually approved quickly.')}</div>
                    </div>
                    <button className="ai-btn shrink-0 !py-1.5" onClick={() => scratch(true)} data-testid="tpl-scratch-ai"><Icon name="Sparkles" size={12} />{i18next.t('Draft with AI')}</button>
                    <button className="shrink-0 rounded-lg border border-line bg-white px-2.5 py-1.5 text-[12.5px] font-medium hover:border-brand hover:text-brand" onClick={() => scratch()} data-testid="tpl-scratch">{i18next.t('Write my own')}</button>
                  </div>
                  <div className="mb-3 flex flex-wrap items-center gap-1">
                    <button className={`rounded-full px-2.5 py-0.5 text-[12px] ${!libType ? 'bg-ink text-white' : 'bg-page text-mute'}`} onClick={() => setLibType('')}>{i18next.t('All kinds')}</button>
                    {(Object.keys(TYPE_LABEL) as TplType[]).map((k) => <button key={k} className={`rounded-full px-2.5 py-0.5 text-[12px] ${libType === k ? 'bg-ink text-white' : 'bg-page text-mute'}`} onClick={() => setLibType(k)} data-testid={`tpl-lib-type-${k}`}>{TYPE_LABEL[k]}</button>)}
                    <span className="flex-1" />
                    <select className="fld !w-auto !py-0.5 !text-[12px]" value={libUse} onChange={(e) => setLibUse(e.target.value)} aria-label={i18next.t('Use case')} data-testid="tpl-lib-use"><option value="">{i18next.t('All use cases')}</option>{USE_CASES.map((u) => <option key={u} value={u}>{USE_CASE_LABEL[u]} {LIBRARY.filter((t) => t.useCase === u).length}</option>)}</select>
                    <select className="fld !w-auto !py-0.5 !text-[12px]" value={libLang} onChange={(e) => setLibLang(e.target.value)} aria-label={i18next.t('Language')} data-testid="tpl-lib-lang"><option value="">{i18next.t('All languages')}</option>{LIB_LANGS.map((l) => <option key={l} value={l}>{l}</option>)}</select>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {lib.map((e) => {
                      const lang = libLang && e.also?.[libLang] ? libLang : 'English';
                      const t = fromLibrary(e, lang);
                      return (
                        <div key={e.name} className="flex flex-col rounded-xl border border-line p-2.5" data-testid={`tpl-lib-card-${e.name}`}>
                          <div className="mb-1 flex items-center gap-2"><span className="truncate font-mono text-[12.5px] font-semibold">{e.name}</span><CategoryChip t={e} /><span className="flex-1" /><span className="shrink-0 rounded-full bg-page px-1.5 text-[10.5px] text-mute">{USE_CASE_LABEL[e.useCase]}</span></div>
                          <TplPreview t={t} />
                          <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10.5px] text-mute"><span className="rounded-full bg-page px-1.5">{TYPE_LABEL[typeOf(e)]}</span>{['English', ...Object.keys(e.also || {})].map((l) => <span key={l} className={`rounded-full border px-1.5 ${l === lang ? 'border-brand text-brand' : 'border-line'}`}>{l}</span>)}</div>
                          <span className="flex-1" />
                          <button className="mt-2 self-start rounded-lg border border-brand px-2.5 py-1 text-[12.5px] font-semibold text-brand hover:bg-brand hover:text-white" onClick={() => setView({ kind: 'wizard', mode: 'new', t: { ...t, name: names.includes(e.name) ? copyName(e.name, names) : e.name } })} data-testid={`tpl-lib-${e.name}`}>{i18next.t('Use this template')}</button>
                        </div>
                      );
                    })}
                  </div>
                  {!lib.length && (
                    <div className="p-6 text-center text-[13px] text-mute" data-testid="tpl-lib-empty">{i18next.t('No ready-made template matches.')} <button className="font-medium text-brand" onClick={() => { setLibType(''); setLibUse(''); setLibLang(''); }}>{i18next.t('Clear the filters')}</button> {i18next.t('or write your own.')}</div>
                  )}
                </div>
              )}
            </div>
            {tab === 'mine' && sel && (
              <TemplateDetail key={sel} name={sel} current={sel === current} onUse={use}
                onFix={(t) => setView({ kind: 'wizard', t: structuredClone(t), mode: 'fix', from: t })}
                onCopy={copy}
                onLanguage={(lang, preset) => setView({ kind: 'lang', name: sel, lang, preset })} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
