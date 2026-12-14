// One template: where it stands with WhatsApp, what category it is in, its languages, and what can be done next.
import { useState } from 'react';
import i18next from 'i18next';
import { useStore } from '../../../store/FlowStore';
import { deleteTemplate, saveTemplate, syncTemplates } from '../../../api';
import type { Template } from '../../../api/types';
import { historyOf, inLang, logged } from '../../../common/Templates';
import { templateDecided, templateRecategorised } from '../../../services/Journey';
import { Button, Icon } from '../../../components/UI/UI';
import { CATEGORY, CategoryChip, STATUS, StatusChip, TplPreview } from './TplPreview';

const time = (n?: number) => (n ? new Date(n).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** Buttons that stand in for WhatsApp. They are not part of the design. */
const Proto = ({ children }: { children: React.ReactNode }) => (
  <div className="mt-3 rounded-xl border border-dashed border-ink/30 p-2.5 text-[12px]" data-testid="tpl-proto">
    <div className="mb-1.5 text-mute">{i18next.t('Prototype only: play WhatsApp’s decision')}</div>
    <div className="flex flex-wrap gap-1.5">{children}</div>
  </div>
);

export function TemplateDetail({ name, current, onUse, onFix, onCopy, onLanguage }: {
  name: string;
  /** The step already sends this template. */
  current?: boolean;
  onUse: (n: string) => void;
  /** Edit a rejected or failed template and submit it again. */
  onFix: (t: Template) => void;
  /** Start a new template from this one. `asCategory` when the point is to get it into that category. */
  onCopy: (t: Template, asCategory?: Template['category']) => void;
  /** Add a language (`lang` empty, `preset` optional) or fix one that is on the template already. */
  onLanguage: (lang?: string, preset?: string) => void;
}) {
  const t = useStore((s) => s.assets.templates.find((x) => x.name === name));
  const mut = useStore((s) => s.mutAssets);
  const LANGS = useStore((s) => s.assets.languages);
  const usedIn = useStore((s) => s.flow.nodes.filter((n) => n.config.template === name).length);
  const flowName = useStore((s) => s.flow.name);
  const [view, setView] = useState('');
  const [confirming, setConfirming] = useState<'delete' | `lang:${string}` | ''>('');
  const [checked, setChecked] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  if (!t) return null;
  const upd = (fn: (x: Template) => void) => mut((a) => fn(a.templates.find((x) => x.name === name)!));
  const st = STATUS[t.status];
  const free = LANGS.filter((l) => l !== t.language && !t.langs.some((x) => x.lang === l));
  const shown = t.langs.find((l) => l.lang === view);
  const moved = t.categoryChange;
  const history = historyOf(t);
  const steps: [string, boolean, string][] = [
    [i18next.t('Submitted'), !!t.submittedAt && t.status !== 'Failed', time(t.submittedAt)],
    [i18next.t('In review by WhatsApp'), ['Approved', 'Rejected', 'Deleted', 'Pending'].includes(t.status), t.status === 'Pending' ? i18next.t('now') : ''],
    [t.status === 'Rejected' ? i18next.t('Rejected') : t.status === 'Deleted' ? i18next.t('Deleted') : i18next.t('Approved'), ['Approved', 'Rejected', 'Deleted'].includes(t.status), time(t.decidedAt)],
  ];
  const check = () => { void syncTemplates().then((r) => setChecked(r.checkedAt)); };
  const remove = () => { upd((x) => { x.history = logged(x, i18next.t('Deleted')); x.status = 'Deleted'; x.decidedAt = Date.now(); }); void deleteTemplate(name); setConfirming(''); };
  const removeLang = (lang: string) => { upd((x) => { x.history = logged(x, i18next.t('{{language}} removed', { language: lang })); x.langs = x.langs.filter((l) => l.lang !== lang); }); void saveTemplate({ name, langs: t.langs.filter((l) => l.lang !== lang) }); setView(''); setConfirming(''); };
  const keepCategory = () => { upd((x) => { x.history = logged(x, i18next.t('Kept as {{category}}', { category: x.category })); x.categoryChange = { ...x.categoryChange!, accepted: true }; }); void saveTemplate({ name, category: t.category }); };
  return (
    <div className="w-[400px] shrink-0 overflow-auto border-l border-line bg-page p-4" data-testid="tpl-detail">
      <div className="sticky -top-4 z-10 -mx-4 -mt-4 mb-2 border-b border-line bg-page px-4 pt-4 pb-2.5" data-testid="tpl-detail-head">
        <div className="flex items-center gap-2"><div className="min-w-0 flex-1 truncate font-mono text-[14px] font-semibold">{t.name}</div><StatusChip s={t.status} /></div>
        <div className="mt-2">
          {current ? <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-brand" data-testid="tpl-current"><Icon name="CircleCheck" size={14} />{i18next.t('This message sends this template')}</div>
            : t.status === 'Approved' ? <Button fullWidth onPress={() => onUse(t.name)} data-testid="tpl-use"><Icon name="Check" size={14} />{i18next.t('Use this template in the message')}</Button>
            : t.status === 'Pending' ? <><Button fullWidth variant="outline" onPress={() => onUse(t.name)} data-testid="tpl-use">{i18next.t('Use this template in the message')}</Button><div className="hlp">{i18next.t('It is delivered once WhatsApp approves it.')}</div></>
            : <div className="text-[12.5px] text-mute" data-testid="tpl-cannot-use">{t.status === 'Deleted' ? i18next.t('Deleted templates cannot be used.') : i18next.t('Cannot be used until it is fixed and approved.')}</div>}
        </div>
      </div>
      <div className="mt-1 mb-3 flex flex-wrap items-center gap-1.5 text-[12px] text-mute">
        <CategoryChip t={t} /><span>{t.language}{t.langs.length ? ` ${i18next.t('+ {{n}} more', { n: t.langs.length })}` : ''}</span>
        {usedIn > 0 && <span className="rounded-full border border-line bg-white px-1.5">{i18next.t('Used in {{flow}}', { flow: flowName })}</span>}
      </div>

      <div className="mb-3 rounded-xl p-2.5 text-[12.5px]" style={{ background: st.bg }} data-testid="tpl-status-box">
        <div style={{ color: st.c }} className="font-semibold">{st.what}</div>
        {t.reason && <div className="mt-1"><b>{i18next.t('Reason:')}</b> {t.reason}</div>}
        {t.status === 'Pending' && (
          <>
            <ul className="mt-1.5 list-disc pl-4 text-ink/80">
              <li>{i18next.t('Submitted as {{category}}.', { category: t.category })} {t.allowCategoryChange !== false && t.category !== 'Authentication' ? i18next.t('WhatsApp may approve it in another category; you will be told.') : i18next.t('If WhatsApp disagrees with the category, it is rejected.')}</li>
              <li>{i18next.t('The decision shows here and in your notifications. You do not need to keep this open.')}</li>
              <li>{i18next.t('You can already put it in the flow. It is delivered once it is approved.')}</li>
            </ul>
            <div className="mt-2 flex items-center gap-2"><button className="ai-btn" onClick={check} data-testid="tpl-check"><Icon name="RefreshCw" size={12} />{i18next.t('Check with WhatsApp now')}</button>{checked > 0 && <span className="text-mute" data-testid="tpl-checked">{i18next.t('Checked at {{time}}. Still in review.', { time: new Date(checked).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}</span>}</div>
          </>
        )}
      </div>

      {moved && !moved.accepted && t.status === 'Approved' && (
        <div className="mb-3 rounded-xl border border-amber/40 bg-[#fdf3e3] p-2.5 text-[12.5px]" data-testid="tpl-category-changed">
          <div className="flex items-center gap-1.5 font-semibold text-[#92400e]"><Icon name="ArrowRightLeft" size={13} />{i18next.t('WhatsApp put this in {{to}}, not {{from}}', { to: t.category, from: moved.from })}</div>
          <div className="mt-1 text-ink/80">{i18next.t('It is approved and can be sent. What changes is the price and the limits:')} {CATEGORY[t.category].cost}</div>
          <div className="mt-1 text-ink/80">{i18next.t('WhatsApp decides the category from the wording. An approved template cannot be moved back, so there are two ways forward.')}</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onPress={keepCategory} data-testid="tpl-keep-category">{i18next.t('Keep it as {{category}}', { category: t.category })}</Button>
            <Button size="sm" onPress={() => onCopy(t, moved.from)} data-testid="tpl-reword">{i18next.t('Make a {{category}} version', { category: moved.from })}</Button>
          </div>
        </div>
      )}
      {moved?.accepted && <div className="mb-3 text-[12px] text-mute" data-testid="tpl-category-kept">{i18next.t('Submitted as {{from}}; WhatsApp changed it to {{to}} on {{date}}.', { from: moved.from, to: t.category, date: time(moved.at) })} <button className="font-medium text-brand" onClick={() => onCopy(t, moved.from)}>{i18next.t('Make a {{category}} version', { category: moved.from })}</button></div>}

      <div className="mb-1 flex items-center text-[11px]">
        {steps.map(([label, done, when], i) => (
          <div key={label} className="flex flex-1 items-center">
            <div className="text-center"><div className={`mx-auto flex h-5 w-5 items-center justify-center rounded-full text-white ${done ? '' : 'bg-line'}`} style={{ background: done ? (i === 2 ? st.c : '#119656') : undefined }}><Icon name={done ? 'Check' : 'Circle'} size={11} color="#fff" /></div><div className={done ? 'font-medium' : 'text-mute'}>{label}</div><div className="text-[10px] text-mute">{when || ' '}</div></div>
            {i < 2 && <div className={`mx-1 mb-6 h-0.5 flex-1 ${steps[i + 1][1] ? 'bg-brand' : 'bg-line'}`} />}
          </div>
        ))}
      </div>
      {history.length > 0 && (
        <div className="mb-3">
          <button className="flex items-center gap-1 text-[12px] font-medium text-brand" onClick={() => setShowHistory(!showHistory)} data-testid="tpl-history-toggle"><Icon name={showHistory ? 'ChevronDown' : 'ChevronRight'} size={12} />{i18next.t('History ({{n}})', { n: history.length })}</button>
          {showHistory && <ul className="mt-1 border-l-2 border-line pl-2.5 text-[12px]" data-testid="tpl-history">{history.map((h, i) => <li key={i} className="mb-0.5"><span className="text-mute">{time(h.at)}</span> · {h.text}</li>)}</ul>}
        </div>
      )}

      <TplPreview t={inLang(t, shown)} lang={shown ? shown.lang : t.language} />

      <div className="mt-3 flex flex-wrap gap-1.5">
        {(t.status === 'Rejected' || t.status === 'Failed') && <Button size="sm" onPress={() => onFix(t)} data-testid="tpl-fix">{t.status === 'Failed' ? i18next.t('Submit again') : i18next.t('Edit and resubmit')}</Button>}
        {t.status !== 'Failed' && <Button size="sm" variant="outline" onPress={() => onCopy(t)} data-testid="tpl-copy">{t.status === 'Approved' ? i18next.t('Change it (as a new template)') : i18next.t('Copy as a new template')}</Button>}
        {t.status !== 'Deleted' && confirming !== 'delete' && <Button size="sm" variant="danger-soft" onPress={() => setConfirming('delete')} data-testid="tpl-delete">{i18next.t('Delete')}</Button>}
      </div>
      {t.status === 'Approved' && <div className="hlp">{i18next.t('WhatsApp does not let an approved template change its category, so a change is submitted as a new template. This one keeps sending meanwhile.')}</div>}
      {confirming === 'delete' && (
        <div className="mt-2 rounded-xl border border-red/30 bg-white p-2.5 text-[12.5px]" data-testid="tpl-delete-confirm">
          <div className="font-semibold">{i18next.t('Delete {{name}} and all its languages?', { name })}</div>
          <div className="mt-0.5 text-mute">{usedIn > 0 ? i18next.t('{{flow}} uses it: that message would stop being sent.', { flow: flowName }) : ''} {i18next.t('WhatsApp does not allow the same name to be used again for 30 days.')}</div>
          <div className="mt-2 flex gap-1.5"><Button size="sm" variant="danger" onPress={remove} data-testid="tpl-delete-yes">{i18next.t('Delete it')}</Button><Button size="sm" variant="tertiary" onPress={() => setConfirming('')}>{i18next.t('Keep it')}</Button></div>
        </div>
      )}

      {t.status === 'Pending' && (
        <Proto>
          <button className="ai-btn" onClick={() => templateDecided(name, true)} data-testid="tpl-approve">{i18next.t('Approve it')}</button>
          {t.category === 'Utility' && t.allowCategoryChange !== false && <button className="ai-btn" onClick={() => templateDecided(name, true, { category: 'Marketing' })} data-testid="tpl-approve-moved">{i18next.t('Approve it as Marketing')}</button>}
          <button className="ai-btn" onClick={() => templateDecided(name, false, { part: 'body', reason: 'The wording is too vague for a reviewer to tell what the message is for. Say who it is from and what each variable stands for.' })} data-testid="tpl-reject">{i18next.t('Reject: the wording')}</button>
          {t.category !== 'Authentication' && <button className="ai-btn" onClick={() => templateDecided(name, false, { part: 'category', reason: t.category === 'Utility' ? 'The category does not match the content. This reads as Marketing, not Utility. Change the category or the wording and submit again.' : 'The category does not match the content. This reads as Utility, not Marketing. Change the category and submit again.' })} data-testid="tpl-reject-category">{i18next.t('Reject: wrong category')}</button>}
        </Proto>
      )}
      {t.status === 'Approved' && t.category === 'Utility' && (
        <Proto><button className="ai-btn" onClick={() => templateRecategorised(name, 'Marketing')} data-testid="tpl-recategorise">{i18next.t('WhatsApp moves it to Marketing')}</button></Proto>
      )}

      {t.status !== 'Deleted' && (
        <div className="mt-4" data-testid="tpl-languages">
          <div className="mb-1.5 text-[12.5px] font-semibold">{i18next.t('Languages')}</div>
          <button className={`mb-1 flex w-full items-center gap-2 rounded-lg border bg-white px-2 py-1.5 text-left text-[12.5px] ${!view ? 'border-brand' : 'border-line'}`} onClick={() => setView('')}><span className="flex-1">{t.language} <span className="text-mute">{i18next.t('(original)')}</span></span><StatusChip s={t.status} /></button>
          {t.langs.map((l) => (
            <div key={l.lang} className={`mb-1 rounded-lg border bg-white ${view === l.lang ? 'border-brand' : 'border-line'}`}>
              <button className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-[12.5px]" onClick={() => setView(view === l.lang ? '' : l.lang)} data-testid={`tpl-lang-row-${l.lang}`}><span className="flex-1">{l.lang}</span><StatusChip s={l.status} /></button>
              {view === l.lang && (
                <div className="border-t border-line px-2 py-1.5 text-[12px]">
                  <div style={{ color: STATUS[l.status].c }}>{l.status === 'Approved' ? i18next.t('Contacts who chose {{language}} get this version.', { language: l.lang }) : l.status === 'Pending' ? i18next.t('In review. Until it is approved, contacts who chose {{language}} get the {{original}} version.', { language: l.lang, original: t.language }) : i18next.t('Not approved. Contacts who chose {{language}} get the {{original}} version.', { language: l.lang, original: t.language })}</div>
                  {l.reason && <div className="mt-0.5"><b>{i18next.t('Reason:')}</b> {l.reason}</div>}
                  {confirming === `lang:${l.lang}` ? (
                    <div className="mt-1.5 flex items-center gap-1.5"><span className="flex-1">{i18next.t('Remove {{language}}?', { language: l.lang })}</span><Button size="sm" variant="danger" onPress={() => removeLang(l.lang)} data-testid="tpl-lang-remove-yes">{i18next.t('Remove')}</Button><Button size="sm" variant="tertiary" onPress={() => setConfirming('')}>{i18next.t('Keep')}</Button></div>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {(l.status === 'Rejected' || l.status === 'Failed') && <Button size="sm" onPress={() => onLanguage(l.lang)} data-testid="tpl-lang-fix">{i18next.t('Edit and resubmit')}</Button>}
                      <Button size="sm" variant="danger-soft" onPress={() => setConfirming(`lang:${l.lang}`)} data-testid="tpl-lang-remove">{i18next.t('Remove this language')}</Button>
                    </div>
                  )}
                  {l.status === 'Pending' && (
                    <Proto>
                      <button className="ai-btn" onClick={() => templateDecided(name, true, { lang: l.lang })} data-testid="tpl-lang-approve">{i18next.t('Approve {{language}}', { language: l.lang })}</button>
                      <button className="ai-btn" onClick={() => templateDecided(name, false, { lang: l.lang })} data-testid="tpl-lang-reject">{i18next.t('Reject {{language}}', { language: l.lang })}</button>
                    </Proto>
                  )}
                </div>
              )}
            </div>
          ))}
          {free.length > 0 && t.status !== 'Rejected' && t.status !== 'Failed' && (
            <div className="mt-2">
              <button className="text-[12.5px] font-medium text-brand" onClick={() => onLanguage()} data-testid="tpl-add-lang">{i18next.t('+ Add a language')}</button>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[11.5px] text-mute">{i18next.t('Not yet in:')}{free.map((l) => <button key={l} className="rounded-full border border-line bg-white px-2 py-px hover:border-brand hover:text-brand" onClick={() => onLanguage(undefined, l)} data-testid={`tpl-add-lang-${l}`}>+ {l}</button>)}</div>
              <div className="hlp">{i18next.t('Contacts in a language that is missing get the {{language}} version.', { language: t.language })}</div>
            </div>
          )}
          {(t.status === 'Rejected' || t.status === 'Failed') && <div className="hlp">{i18next.t('Get the {{language}} original approved first, then add languages.', { language: t.language })}</div>}
        </div>
      )}
    </div>
  );
}
