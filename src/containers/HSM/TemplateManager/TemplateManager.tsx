// HSM template journey without leaving the flow: browse, pick from the library, apply for a new one, follow its
// status and category, fix a rejection, react to a category change, add languages, delete.
import { useEffect, useState } from 'react';
import i18next from 'i18next';
import { useStore } from '../../../store/FlowStore';
import { syncTemplates } from '../../../api';
import type { Template, TplCategory, TplStatus } from '../../../api/types';
import { CATEGORIES, TYPE_LABEL, attentionOf, blankTemplate, copyName, kindsOf, typeOf, type TplType } from '../../../common/Templates';
import { Button, Icon } from '../../../components/UI/UI';
import { LanguageEditor } from './LanguageEditor';
import { TemplateDetail } from './TemplateDetail';
import { TemplateWizard, type WizardMode } from './TemplateWizard';
import { CategoryChip, StatusChip, TplPreview } from './TplPreview';

export { StatusChip, CategoryChip, TplPreview };

/** Ready-made templates, one or more of each kind. Wording is illustrative; the real library comes from WhatsApp. */
const LIBRARY: Omit<Template, 'status' | 'langs' | 'language'>[] = [
  { name: 'session_reminder', category: 'Utility', body: 'Hi {{1}}, this is a reminder for your session on {{2}} at {{3}}. Reply if you need to reschedule.', buttons: [{ kind: 'quick', text: 'I will attend' }, { kind: 'quick', text: 'Reschedule' }], samples: ['Asha', 'Friday 21 Nov', '10:00 am'] },
  { name: 'registration_confirmed', category: 'Utility', body: 'Thank you {{1}}. Your registration for {{2}} is confirmed. Your reference number is {{3}}.', buttons: [], samples: ['Asha', 'the Poshan programme', 'PN-2041'] },
  { name: 'document_received', category: 'Utility', body: 'Hi {{1}}, we have received your {{2}}. We will get back to you within {{3}} working days.', buttons: [], samples: ['Asha', 'application form', '3'] },
  { name: 'feedback_request', category: 'Utility', body: 'Hi {{1}}, you recently completed {{2}}. Could you tell us how it went? It takes one minute.', buttons: [{ kind: 'quick', text: 'Give feedback' }], samples: ['Asha', 'week 4 of the programme'] },
  { name: 'support_followup', category: 'Utility', header: { kind: 'Text', text: 'About your request' }, body: 'Hi {{1}}, a team member has replied to your question about {{2}}.', buttons: [{ kind: 'url', text: 'Open the answer', value: 'https://example.org/help/{{1}}', sample: 'q-2041' }, { kind: 'phone', text: 'Call us', value: '+91 98765 43210' }], samples: ['Asha', 'vaccination dates'] },
  { name: 'payment_receipt', category: 'Utility', header: { kind: 'Document', sample: 'https://example.org/media/receipt.pdf' }, body: 'Hi {{1}}, we received your payment of {{2}} on {{3}}. Your receipt is attached.', buttons: [], samples: ['Asha', '₹ 500', '19 Nov 2026'] },
  { name: 'visit_booking', category: 'Utility', body: 'Hi {{1}}, your next check-up is due. Pick a day and time that suits you.', footer: 'Takes about one minute', buttons: [{ kind: 'form', text: 'Book a visit', value: 'Clinic visit booking' }], samples: ['Asha'] },
  { name: 'camp_invitation', category: 'Marketing', header: { kind: 'Image', sample: 'https://example.org/media/health-camp.jpg' }, body: 'Namaste {{1}}! A free health camp is coming to {{2}} this month. Would you like the details?', buttons: [{ kind: 'quick', text: 'Yes, tell me' }, { kind: 'quick', text: 'No thanks' }], samples: ['Asha', 'Rampur'] },
  { name: 'verification_code', category: 'Authentication', body: '{{1}} is your verification code. For your security, do not share this code.', securityLine: true, footer: 'This code expires in 10 minutes.', buttons: [{ kind: 'copy', text: 'Copy code' }], samples: ['482913'] },
];

type View =
  | { kind: 'list' }
  | { kind: 'wizard'; t: Template; mode: WizardMode; from?: Template }
  | { kind: 'lang'; name: string; lang?: string; preset?: string };

export function TemplateManager({ current, start, onPick, onClose }: { current?: string; /** Go straight to fixing `current` (it was rejected) or to a new template. */ start?: 'fix' | 'new'; onPick: (name: string) => void; onClose: () => void }) {
  const templates = useStore((s) => s.assets.templates);
  const names = templates.map((t) => t.name);
  const [tab, setTab] = useState<'mine' | 'library'>('mine');
  const [sel, setSel] = useState(current || '');
  const [view, setView] = useState<View>(() => {
    const cur = templates.find((t) => t.name === current);
    if (start === 'fix' && cur && (cur.status === 'Rejected' || cur.status === 'Failed')) return { kind: 'wizard', t: structuredClone(cur), mode: 'fix', from: cur };
    if (start === 'new') return { kind: 'wizard', t: blankTemplate(), mode: 'new' };
    return { kind: 'list' };
  });
  const [filter, setFilter] = useState<TplStatus | 'All' | 'Attention'>('All');
  const [category, setCategory] = useState<TplCategory | ''>('');
  const [q, setQ] = useState('');
  const [libType, setLibType] = useState<TplType | ''>('');
  const [checked, setChecked] = useState(0);
  const attention = templates.filter((t) => attentionOf(t));
  const list = templates.filter((t) => (filter === 'All' || (filter === 'Attention' ? !!attentionOf(t) : t.status === filter)) && (!category || t.category === category) && (!q.trim() || `${t.name} ${t.body}`.toLowerCase().includes(q.trim().toLowerCase())));
  const lib = LIBRARY.filter((t) => !libType || typeOf(t) === libType);
  useEffect(() => { document.body.classList.add('tpl-open'); return () => document.body.classList.remove('tpl-open'); }, []);
  const copy = (t: Template, asCategory?: TplCategory) => setView({ kind: 'wizard', mode: 'copy', from: t, t: blankTemplate({ ...structuredClone(t), name: copyName(t.name, names), category: asCategory || t.category, status: 'Pending', reason: undefined, reasonPart: undefined, langs: [], categoryChange: undefined, history: undefined, submittedAt: undefined, decidedAt: undefined }) });
  const use = (n: string) => { onPick(n); onClose(); };
  const title = view.kind === 'wizard' ? (view.mode === 'fix' ? i18next.t('Edit {{name}}', { name: view.t.name }) : i18next.t('New template')) : view.kind === 'lang' ? (view.lang ? i18next.t('{{name}} in {{language}}', { name: view.name, language: view.lang }) : i18next.t('Add a language to {{name}}', { name: view.name })) : i18next.t('HSM templates');
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#04140c]/30 p-8" style={{ visibility: 'visible' }} data-testid="tpl-manager">
      <div className="pop flex h-full max-h-[860px] w-full max-w-[1120px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-label={i18next.t('Templates')}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <Icon name="FileText" size={18} color="#119656" />
          <div className="flex-1"><div className="text-[16px] font-semibold" data-testid="tpl-title">{title}</div><div className="text-[12px] text-mute">{view.kind === 'list' ? i18next.t('Choose the template this message sends, or apply for a new one. Templates are pre-approved messages for when the contact has not written in the last 24 hours.') : i18next.t('Pre-approved messages you can send when the contact has not written in the last 24 hours.')}</div></div>
          <button className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[12.5px] font-medium hover:bg-hover" onClick={onClose} aria-label={i18next.t('Back to the step')} data-testid="tpl-back"><Icon name="ArrowLeft" size={13} />{i18next.t('Back to the step')}</button>
        </div>
        {view.kind === 'wizard' ? (
          <TemplateWizard key={`${view.mode}:${view.t.name}`} start={view.t} mode={view.mode} from={view.from} onBack={() => setView({ kind: 'list' })} onDone={(n) => { setView({ kind: 'list' }); setTab('mine'); setFilter('All'); setCategory(''); setQ(''); setSel(n); }} />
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
                <Button size="sm" onPress={() => setView({ kind: 'wizard', t: blankTemplate(), mode: 'new' })} data-testid="tpl-new"><Icon name="Plus" size={14} />{i18next.t('New template')}</Button>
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
                <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
                  <div className="mb-2 text-[12.5px] text-mute">{i18next.t('Ready-made templates of every kind. Their wording follows WhatsApp’s rules, so they are usually approved quickly. Change the words, keep the structure.')}</div>
                  <div className="mb-3 flex flex-wrap gap-1">
                    <button className={`rounded-full px-2.5 py-0.5 text-[12px] ${!libType ? 'bg-ink text-white' : 'bg-page text-mute'}`} onClick={() => setLibType('')}>{i18next.t('All kinds')}</button>
                    {(Object.keys(TYPE_LABEL) as TplType[]).map((k) => <button key={k} className={`rounded-full px-2.5 py-0.5 text-[12px] ${libType === k ? 'bg-ink text-white' : 'bg-page text-mute'}`} onClick={() => setLibType(k)} data-testid={`tpl-lib-type-${k}`}>{TYPE_LABEL[k]}</button>)}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {lib.map((t) => (
                      <div key={t.name} className="rounded-xl border border-line p-2.5">
                        <div className="mb-1 flex items-center gap-2"><span className="truncate font-mono text-[12.5px] font-semibold">{t.name}</span><CategoryChip t={t} /><span className="flex-1" /><span className="shrink-0 rounded-full bg-page px-1.5 text-[10.5px] text-mute">{TYPE_LABEL[typeOf(t)]}</span></div>
                        <TplPreview t={t} />
                        <button className="mt-2 rounded-lg border border-brand px-2.5 py-1 text-[12.5px] font-medium text-brand hover:bg-hover" onClick={() => setView({ kind: 'wizard', mode: 'new', t: blankTemplate({ ...structuredClone(t), name: names.includes(t.name) ? copyName(t.name, names) : t.name }) })} data-testid={`tpl-lib-${t.name}`}>{i18next.t('Use this as a starting point')}</button>
                      </div>
                    ))}
                  </div>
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
