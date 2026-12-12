// HSM template journey without leaving the flow: browse, pick from the library, create, submit,
// follow the approval status, fix a rejection, add languages, delete.
import { useEffect, useState } from 'react';
import i18next from 'i18next';
import { useStore } from '../../../store/FlowStore';
import { LIMITS } from '../../../common/StepRegistry';
import { deleteTemplate, saveTemplate } from '../../../api';
import type { Template, TplButton, TplStatus } from '../../../api/types';
import { Button, Icon } from '../../../components/UI/UI';

const STATUS: Record<TplStatus, { c: string; bg: string; icon: string; what: string }> = {
  Approved: { c: '#119656', bg: '#e3f3ea', icon: 'CircleCheck', what: i18next.t('Ready to send.') },
  Pending: { c: '#d97706', bg: '#fdf3e3', icon: 'Clock', what: i18next.t('WhatsApp is reviewing it. This usually takes a few minutes, sometimes up to 24 hours.') },
  Rejected: { c: '#dc2626', bg: '#fdeaea', icon: 'CircleX', what: i18next.t('WhatsApp did not approve it. Fix the problem below and submit again.') },
  Failed: { c: '#dc2626', bg: '#fdeaea', icon: 'TriangleAlert', what: i18next.t('The submission did not go through. Nothing was reviewed. Submit it again.') },
  Deleted: { c: '#6b7280', bg: '#eef0ee', icon: 'Trash2', what: i18next.t('Removed. It can no longer be sent, and the same name cannot be reused for 30 days.') },
};
const CATEGORY: Record<Template['category'], string> = {
  Utility: i18next.t('About something the contact already signed up for or asked about: reminders, confirmations, updates. Usually approved fastest and costs least.'),
  Marketing: i18next.t('Invitations, announcements, awareness or anything that asks the contact to start something new. Costs more per message.'),
  Authentication: i18next.t('One-time codes only. Fixed wording, no links or emojis.'),
};

export const StatusChip = ({ s }: { s: TplStatus }) => (
  <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ color: STATUS[s].c, background: STATUS[s].bg }}><Icon name={STATUS[s].icon} size={11} />{s}</span>
);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const fmt = (s: string) => esc(s).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>');
export const varCount = (body: string) => Math.max(0, ...[...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => +m[1]));
export const fillVars = (body: string, vals: string[], fallback: string[]) => body.replace(/\{\{(\d+)\}\}/g, (_m, i) => vals[+i - 1] || fallback[+i - 1] || `{{${i}}}`);

export function TplPreview({ t, vars = [], lang }: { t: Pick<Template, 'header' | 'body' | 'footer' | 'buttons' | 'samples'>; vars?: string[]; lang?: string }) {
  return (
    <div className="wa-bg rounded-xl p-3">
      {lang && <div className="mb-1.5 text-[10.5px] text-white/70">{lang}</div>}
      <div className="w-fit max-w-full min-w-[160px]">
        <div className="wa-in rounded-lg p-2 text-[13px] text-black">
          {t.header?.kind === 'Text' && t.header.text && <div className="mb-1 font-semibold">{t.header.text}</div>}
          {t.header && t.header.kind !== 'Text' && <div className="mb-1.5 flex h-20 items-center justify-center rounded bg-black/10 text-[12px] text-black/60">{t.header.kind}</div>}
          {t.body ? <div className="break-words whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: fmt(fillVars(t.body, vars, t.samples)) }} /> : <span className="text-black/40">{i18next.t('Your message appears here')}</span>}
          {t.footer && <div className="mt-1 text-[11px] text-black/50">{t.footer}</div>}
        </div>
        {t.buttons.filter((b) => b.text).map((b, i) => (
          <div key={i} className="wa-in mt-1 flex items-center justify-center gap-1 rounded-lg py-1.5 text-[12.5px] font-medium text-sky-700">
            {b.kind !== 'quick' && <Icon name={b.kind === 'url' ? 'ExternalLink' : 'Phone'} size={12} />}{b.text}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Ready-made utility templates. Wording is illustrative; the real library comes from WhatsApp. */
const LIBRARY: Omit<Template, 'status' | 'langs' | 'language'>[] = [
  { name: 'session_reminder', category: 'Utility', body: 'Hi {{1}}, this is a reminder for your session on {{2}} at {{3}}. Reply if you need to reschedule.', buttons: [{ kind: 'quick', text: 'I will attend' }, { kind: 'quick', text: 'Reschedule' }], samples: ['Asha', 'Friday 21 Nov', '10:00 am'] },
  { name: 'registration_confirmed', category: 'Utility', body: 'Thank you {{1}}. Your registration for {{2}} is confirmed. Your reference number is {{3}}.', buttons: [], samples: ['Asha', 'the Poshan programme', 'PN-2041'] },
  { name: 'document_received', category: 'Utility', body: 'Hi {{1}}, we have received your {{2}}. We will get back to you within {{3}} working days.', buttons: [], samples: ['Asha', 'application form', '3'] },
  { name: 'feedback_request', category: 'Utility', body: 'Hi {{1}}, you recently completed {{2}}. Could you tell us how it went? It takes one minute.', buttons: [{ kind: 'quick', text: 'Give feedback' }], samples: ['Asha', 'week 4 of the programme'] },
  { name: 'support_followup', category: 'Utility', header: { kind: 'Text', text: 'About your request' }, body: 'Hi {{1}}, a team member has replied to your question about {{2}}.', buttons: [{ kind: 'url', text: 'Open the answer', value: 'https://example.org/help/{{1}}' }, { kind: 'phone', text: 'Call us', value: '+91 98765 43210' }], samples: ['Asha', 'vaccination dates'] },
  { name: 'payment_receipt', category: 'Utility', header: { kind: 'Document' }, body: 'Hi {{1}}, we received your payment of {{2}} on {{3}}. Your receipt is attached.', buttons: [], samples: ['Asha', '₹ 500', '19 Nov 2026'] },
];

const blank = (): Template => ({ name: '', category: 'Utility', language: 'English', status: 'Pending', body: '', buttons: [], samples: [], langs: [] });

function problemsOf(t: Template, existing: string[], editing: boolean): string[] {
  const out: string[] = [];
  if (!/^[a-z0-9_]+$/.test(t.name)) out.push(i18next.t('Name: use lower-case letters, numbers and underscores only.'));
  else if (!editing && existing.includes(t.name)) out.push(i18next.t('Name: a template with this name already exists.'));
  if (!t.body.trim()) out.push(i18next.t('Body: write the message.'));
  if (t.body.length > LIMITS.body) out.push(i18next.t('Body: over {{max}} characters.', { max: LIMITS.body }));
  const n = varCount(t.body);
  for (let i = 1; i <= n; i++) if (!t.body.includes(`{{${i}}}`)) out.push(i18next.t('Variables must be numbered in order: {{variable}} is missing.', { variable: `{{${i}}}` }));
  if (/^\s*\{\{\d+\}\}/.test(t.body) || /\{\{\d+\}\}\s*$/.test(t.body)) out.push(i18next.t('Body: a variable cannot be the very first or last thing in the message.'));
  for (let i = 0; i < n; i++) if (!t.samples[i]) out.push(i18next.t('Give an example value for {{variable}}. WhatsApp reviewers need it.', { variable: `{{${i + 1}}}` }));
  if (t.header?.kind === 'Text' && !t.header.text) out.push(i18next.t('Header: write the header text or remove the header.'));
  if ((t.footer || '').length > LIMITS.footer) out.push(i18next.t('Footer: over {{max}} characters.', { max: LIMITS.footer }));
  for (const b of t.buttons) {
    if (!b.text) out.push(i18next.t('A button has no label.'));
    if (b.text.length > LIMITS.tplButton) out.push(i18next.t('Button “{{label}}”: over {{max}} characters.', { label: b.text, max: LIMITS.tplButton }));
    if (b.kind === 'url' && !/^https:\/\//.test(b.value || '')) out.push(i18next.t('Button “{{label}}”: the link must start with https://', { label: b.text }));
    if (b.kind === 'phone' && !/^\+\d[\d\s]{7,}$/.test(b.value || '')) out.push(i18next.t('Button “{{label}}”: enter the phone number with country code, e.g. +91 98765 43210.', { label: b.text }));
  }
  if (t.category === 'Authentication' && t.buttons.length) out.push(i18next.t('Authentication templates cannot have buttons.'));
  return out;
}

function Wizard({ start, editing, onDone, onBack }: { start: Template; editing: boolean; onDone: (name: string) => void; onBack: () => void }) {
  const templates = useStore((s) => s.assets.templates);
  const mut = useStore((s) => s.mutAssets);
  const LANGS = useStore((s) => s.assets.languages);
  const [t, setT] = useState<Template>(start);
  const set = (p: Partial<Template>) => setT((x) => ({ ...x, ...p }));
  const n = varCount(t.body);
  const btnMode = t.buttons[0]?.kind === 'quick' ? 'quick' : t.buttons.length ? 'cta' : 'none';
  const problems = problemsOf(t, templates.map((x) => x.name), editing);
  const setBtn = (i: number, p: Partial<TplButton>) => set({ buttons: t.buttons.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const submit = () => {
    const next: Template = { ...t, status: 'Pending', reason: undefined, submittedAt: Date.now(), decidedAt: undefined };
    mut((a) => { const i = a.templates.findIndex((x) => x.name === t.name); if (i >= 0) a.templates[i] = next; else a.templates.unshift(next); });
    void saveTemplate(next);
    onDone(t.name);
  };
  const L = ({ children, opt }: { children: React.ReactNode; opt?: boolean }) => <label className="mb-1 flex items-center gap-1.5 text-[12.5px] font-semibold">{children}{opt ? <span className="rounded bg-line/60 px-1.5 py-px text-[10px] font-medium text-mute">{i18next.t('Optional')}</span> : <span className="rounded bg-red/10 px-1.5 py-px text-[10px] font-semibold text-red">{i18next.t('Required')}</span>}</label>;
  return (
    <div className="flex min-h-0 flex-1">
      <div className="min-w-0 flex-1 overflow-auto p-5" data-testid="tpl-wizard">
        <button className="mb-3 flex items-center gap-1 text-[12.5px] font-medium text-brand" onClick={onBack}><Icon name="ArrowLeft" size={13} />{i18next.t('Back to templates')}</button>
        <div className="mb-4 grid grid-cols-2 gap-3">
          <div><L>{i18next.t('Template name')}</L><input className="fld" value={t.name} disabled={editing} placeholder={i18next.t('e.g. session_reminder')} onChange={(e) => set({ name: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} data-testid="tpl-name" /><div className="hlp">{i18next.t('Cannot be changed after submitting.')}</div></div>
          <div><L>{i18next.t('Language')}</L><select className="fld" value={t.language} onChange={(e) => set({ language: e.target.value })}>{LANGS.map((l) => <option key={l}>{l}</option>)}</select><div className="hlp">{i18next.t('Add more languages after this one is submitted.')}</div></div>
        </div>
        <div className="mb-4">
          <L>{i18next.t('Category')}</L>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(CATEGORY) as Template['category'][]).map((c) => (
              <button key={c} className={`rounded-xl border p-2.5 text-left ${t.category === c ? 'border-brand bg-hover ring-1 ring-brand' : 'border-line'}`} onClick={() => set({ category: c })}>
                <div className="text-[13px] font-semibold">{c}</div><div className="mt-0.5 text-[11.5px] leading-snug text-mute">{CATEGORY[c]}</div>
              </button>
            ))}
          </div>
          <div className="hlp">{i18next.t('WhatsApp may change the category during review if the wording does not match it.')}</div>
        </div>
        <div className="mb-4">
          <L opt>{i18next.t('Header')}</L>
          <div className="flex items-center gap-2">
            <select className="fld !w-40" value={t.header?.kind || ''} onChange={(e) => set({ header: e.target.value ? { kind: e.target.value as any, text: '' } : undefined })}>
              <option value="">{i18next.t('No header')}</option><option>Text</option><option>Image</option><option>Video</option><option>Document</option>
            </select>
            {t.header?.kind === 'Text' && <input className="fld" maxLength={LIMITS.header} value={t.header.text || ''} placeholder={i18next.t('Short title, up to 60 characters')} onChange={(e) => set({ header: { kind: 'Text', text: e.target.value } })} />}
            {t.header && t.header.kind !== 'Text' && <span className="text-[12px] text-mute">{i18next.t('You attach the actual {{kind}} when you use the template in a flow.', { kind: t.header.kind.toLowerCase() })}</span>}
          </div>
        </div>
        <div className="mb-4">
          <div className="flex items-end"><div className="flex-1"><L>{i18next.t('Body')}</L></div><button className="mb-1 text-[12px] font-medium text-brand" onClick={() => set({ body: `${t.body}{{${n + 1}}}` })} data-testid="tpl-add-var">{i18next.t('+ Add variable')} {`{{${n + 1}}}`}</button></div>
          <textarea className="fld" rows={5} value={t.body} onChange={(e) => set({ body: e.target.value })} placeholder={i18next.t('Hi {{first}}, your session is on {{second}}.', { first: '{{1}}', second: '{{2}}' })} data-testid="tpl-body" />
          <div className="hlp">{i18next.t('{{used}} / {{max}}. Variables like {{example}} are replaced with real values (a name, a date) when the message is sent.', { used: t.body.length, max: LIMITS.body, example: '{{1}}' })}</div>
          {n > 0 && (
            <div className="mt-2 rounded-xl bg-page p-2.5">
              <div className="mb-1.5 text-[12px] font-semibold">{i18next.t('Example values for the reviewer')}</div>
              <div className="grid grid-cols-2 gap-2">{Array.from({ length: n }, (_, i) => <div key={i} className="flex items-center gap-2"><span className="w-10 font-mono text-[12px] text-mute">{`{{${i + 1}}}`}</span><input className="fld" value={t.samples[i] || ''} placeholder={i === 0 ? i18next.t('e.g. Asha') : i18next.t('example')} onChange={(e) => { const s = [...t.samples]; s[i] = e.target.value; set({ samples: s }); }} data-testid="tpl-sample" /></div>)}</div>
            </div>
          )}
        </div>
        <div className="mb-4"><L opt>{i18next.t('Footer')}</L><input className="fld" maxLength={LIMITS.footer} value={t.footer || ''} placeholder={i18next.t('e.g. Reply STOP to opt out')} onChange={(e) => set({ footer: e.target.value })} /></div>
        <div className="mb-2">
          <L opt>{i18next.t('Buttons')}</L>
          <div className="mb-2 inline-flex rounded-lg border border-line bg-white p-0.5">
            {([['none', i18next.t('None')], ['quick', i18next.t('Quick replies')], ['cta', i18next.t('Link or phone call')]] as const).map(([id, label]) => (
              <button key={id} className={`rounded-md px-2.5 py-1 text-[12.5px] ${btnMode === id ? 'bg-hover font-semibold text-brand' : 'text-mute'}`} onClick={() => set({ buttons: id === 'none' ? [] : id === 'quick' ? [{ kind: 'quick', text: '' }] : [{ kind: 'url', text: '', value: 'https://' }] })}>{label}</button>
            ))}
          </div>
          {t.buttons.map((b, i) => (
            <div key={i} className="mb-1.5 flex items-center gap-2">
              {b.kind !== 'quick' && <select className="fld !w-36" value={b.kind} onChange={(e) => setBtn(i, { kind: e.target.value as any, value: e.target.value === 'url' ? 'https://' : '+91 ' })}><option value="url">{i18next.t('Visit website')}</option><option value="phone">{i18next.t('Call phone')}</option></select>}
              <input className="fld" value={b.text} maxLength={LIMITS.tplButton} placeholder={i18next.t('Button label')} onChange={(e) => setBtn(i, { text: e.target.value })} />
              {b.kind !== 'quick' && <input className="fld" value={b.value || ''} placeholder={b.kind === 'url' ? 'https://example.org/page/{{1}}' : '+91 98765 43210'} onChange={(e) => setBtn(i, { value: e.target.value })} />}
              <button className="ib" onClick={() => set({ buttons: t.buttons.filter((_, j) => j !== i) })} aria-label={i18next.t('Remove button')}><Icon name="X" size={13} /></button>
            </div>
          ))}
          {btnMode !== 'none' && t.buttons.length < (btnMode === 'quick' ? LIMITS.tplQuick : LIMITS.tplCta) && <button className="text-[12.5px] font-medium text-brand" onClick={() => set({ buttons: [...t.buttons, btnMode === 'quick' ? { kind: 'quick', text: '' } : { kind: t.buttons.some((b) => b.kind === 'url') ? 'phone' : 'url', text: '', value: t.buttons.some((b) => b.kind === 'url') ? '+91 ' : 'https://' }] })}>{i18next.t('+ Add button')}</button>}
          <div className="hlp">{btnMode === 'quick' ? i18next.t('Each quick reply becomes its own path in the flow.') : btnMode === 'cta' ? i18next.t('A link can end with {{variable}} to make it different for each contact. One link and one phone number at most.', { variable: '{{1}}' }) : i18next.t('Buttons make it easier to answer than typing.')}</div>
        </div>
      </div>
      <div className="flex w-[320px] shrink-0 flex-col border-l border-line bg-page p-4">
        <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-mute uppercase">{i18next.t('Preview with example values')}</div>
        <TplPreview t={t} />
        <div className="mt-3 min-h-0 flex-1 overflow-auto text-[12px]">
          {problems.length ? problems.map((p) => <div key={p} className="mb-1 flex gap-1.5 text-amber"><Icon name="TriangleAlert" size={12} className="mt-0.5 shrink-0" />{p}</div>) : <div className="flex gap-1.5 text-brand"><Icon name="CircleCheck" size={13} className="mt-0.5" />{i18next.t('Passes the checks WhatsApp most often rejects for.')}</div>}
        </div>
        <Button isDisabled={problems.length > 0} onPress={submit} data-testid="tpl-submit">{editing ? i18next.t('Submit again for approval') : i18next.t('Submit for approval')}</Button>
        <div className="hlp">{i18next.t('After submitting you can keep building. The template can be sent once WhatsApp approves it.')}</div>
      </div>
    </div>
  );
}

function Detail({ name, onUse, onEdit }: { name: string; onUse: (n: string) => void; onEdit: (t: Template) => void }) {
  const t = useStore((s) => s.assets.templates.find((x) => x.name === name));
  const mut = useStore((s) => s.mutAssets);
  const LANGS = useStore((s) => s.assets.languages);
  const [adding, setAdding] = useState(false);
  const [lang, setLang] = useState('');
  const [body, setBody] = useState('');
  const [view, setView] = useState('');
  if (!t) return null;
  const upd = (fn: (x: Template) => void) => mut((a) => fn(a.templates.find((x) => x.name === name)!));
  const st = STATUS[t.status];
  const time = (n?: number) => (n ? new Date(n).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const free = LANGS.filter((l) => l !== t.language && !t.langs.some((x) => x.lang === l));
  const shown = t.langs.find((l) => l.lang === view);
  const steps: [string, boolean, string][] = [
    [i18next.t('Submitted'), !!t.submittedAt && t.status !== 'Failed', time(t.submittedAt)],
    [i18next.t('In review by WhatsApp'), ['Approved', 'Rejected', 'Deleted', 'Pending'].includes(t.status), t.status === 'Pending' ? i18next.t('now') : ''],
    [t.status === 'Rejected' ? i18next.t('Rejected') : t.status === 'Deleted' ? i18next.t('Deleted') : i18next.t('Approved'), ['Approved', 'Rejected', 'Deleted'].includes(t.status), time(t.decidedAt)],
  ];
  return (
    <div className="w-[380px] shrink-0 overflow-auto border-l border-line bg-page p-4" data-testid="tpl-detail">
      <div className="flex items-center gap-2"><div className="min-w-0 flex-1 truncate font-mono text-[14px] font-semibold">{t.name}</div><StatusChip s={t.status} /></div>
      <div className="mb-3 text-[12px] text-mute">{t.category} · {t.language}{t.langs.length ? ` ${i18next.t('+ {{n}} more', { n: t.langs.length })}` : ''}</div>
      <div className="mb-3 rounded-xl p-2.5 text-[12.5px]" style={{ background: st.bg }}>
        <div style={{ color: st.c }} className="font-semibold">{st.what}</div>
        {t.reason && <div className="mt-1"><b>{i18next.t('Reason:')}</b> {t.reason}</div>}
      </div>
      <div className="mb-3 flex items-center text-[11px]">
        {steps.map(([label, done, when], i) => (
          <div key={label} className="flex flex-1 items-center">
            <div className="text-center"><div className={`mx-auto flex h-5 w-5 items-center justify-center rounded-full text-white ${done ? '' : 'bg-line'}`} style={{ background: done ? (i === 2 ? st.c : '#119656') : undefined }}><Icon name={done ? 'Check' : 'Circle'} size={11} color="#fff" /></div><div className={done ? 'font-medium' : 'text-mute'}>{label}</div><div className="text-[10px] text-mute">{when || ' '}</div></div>
            {i < 2 && <div className={`mx-1 mb-6 h-0.5 flex-1 ${steps[i + 1][1] ? 'bg-brand' : 'bg-line'}`} />}
          </div>
        ))}
      </div>
      <TplPreview t={shown ? { ...t, body: shown.body } : t} lang={shown ? shown.lang : t.language} />
      <div className="mt-3 flex flex-wrap gap-1.5">
        {t.status === 'Approved' && <Button size="sm" onPress={() => onUse(t.name)} data-testid="tpl-use">{i18next.t('Use in this message')}</Button>}
        {(t.status === 'Rejected' || t.status === 'Failed') && <Button size="sm" onPress={() => onEdit(t)} data-testid="tpl-fix">{t.status === 'Failed' ? i18next.t('Submit again') : i18next.t('Edit and resubmit')}</Button>}
        {t.status === 'Pending' && <Button size="sm" variant="outline" onPress={() => onUse(t.name)}>{i18next.t('Use anyway (sends after approval)')}</Button>}
        {t.status !== 'Deleted' && <Button size="sm" variant="danger-soft" onPress={() => { upd((x) => { x.status = 'Deleted'; x.decidedAt = Date.now(); }); void deleteTemplate(name); }}>{i18next.t('Delete')}</Button>}
      </div>
      {t.status === 'Pending' && (
        <div className="mt-3 rounded-xl border border-dashed border-ink/30 p-2.5 text-[12px]">
          <div className="mb-1.5 text-mute">{i18next.t('Prototype only: play WhatsApp’s decision')}</div>
          <button className="ai-btn mr-1.5" onClick={() => upd((x) => { x.status = 'Approved'; x.decidedAt = Date.now(); })} data-testid="tpl-approve">{i18next.t('Approve it')}</button>
          <button className="ai-btn" onClick={() => upd((x) => { x.status = 'Rejected'; x.decidedAt = Date.now(); x.reason = 'The category does not match the content. This reads as Marketing, not Utility. Change the category or the wording and submit again.'; })} data-testid="tpl-reject">{i18next.t('Reject it')}</button>
        </div>
      )}
      {t.status !== 'Deleted' && (
        <div className="mt-4">
          <div className="mb-1.5 text-[12.5px] font-semibold">{i18next.t('Languages')}</div>
          <button className={`mb-1 flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[12.5px] ${!view ? 'border-brand bg-white' : 'border-line bg-white'}`} onClick={() => setView('')}><span className="flex-1">{t.language} <span className="text-mute">{i18next.t('(original)')}</span></span><StatusChip s={t.status} /></button>
          {t.langs.map((l) => (
            <button key={l.lang} className={`mb-1 flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[12.5px] ${view === l.lang ? 'border-brand bg-white' : 'border-line bg-white'}`} onClick={() => setView(l.lang)}><span className="flex-1">{l.lang}</span><StatusChip s={l.status} /></button>
          ))}
          {adding ? (
            <div className="mt-2 rounded-xl border border-line bg-white p-2.5">
              <select className="fld mb-1.5" value={lang} onChange={(e) => setLang(e.target.value)} data-testid="tpl-lang"><option value="">{i18next.t('Choose a language')}</option>{free.map((l) => <option key={l}>{l}</option>)}</select>
              <textarea className="fld" rows={4} value={body} placeholder={i18next.t('Translate: {{body}}', { body: t.body })} onChange={(e) => setBody(e.target.value)} data-testid="tpl-lang-body" />
              {body && varCount(body) !== varCount(t.body) && <div className="mt-1 text-[12px] text-amber">{i18next.t('Keep the same variables as the original ({{n}}):', { n: varCount(t.body) })} {Array.from({ length: varCount(t.body) }, (_, i) => `{{${i + 1}}}`).join(' ')}</div>}
              <div className="mt-2 flex gap-1.5">
                <Button size="sm" isDisabled={!lang || !body.trim() || varCount(body) !== varCount(t.body)} onPress={() => { upd((x) => void x.langs.push({ lang, body, status: 'Pending' })); void saveTemplate({ name, langs: [...t.langs, { lang, body, status: 'Pending' }] }); setAdding(false); setLang(''); setBody(''); }} data-testid="tpl-lang-submit">{i18next.t('Submit for approval')}</Button>
                <Button size="sm" variant="tertiary" onPress={() => setAdding(false)}>{i18next.t('Cancel')}</Button>
              </div>
              <div className="hlp">{i18next.t('Each language is reviewed separately. Contacts get the version matching their language; others get {{language}}.', { language: t.language })}</div>
            </div>
          ) : free.length > 0 && <button className="mt-1 text-[12.5px] font-medium text-brand" onClick={() => setAdding(true)} data-testid="tpl-add-lang">{i18next.t('+ Add a language')}</button>}
        </div>
      )}
    </div>
  );
}

export function TemplateManager({ current, onPick, onClose }: { current?: string; onPick: (name: string) => void; onClose: () => void }) {
  const templates = useStore((s) => s.assets.templates);
  const [tab, setTab] = useState<'mine' | 'library'>('mine');
  const [sel, setSel] = useState(current || '');
  const [wiz, setWiz] = useState<{ t: Template; editing: boolean } | null>(null);
  const [filter, setFilter] = useState<TplStatus | 'All'>('All');
  const list = templates.filter((t) => filter === 'All' || t.status === filter);
  const kinds = (t: Pick<Template, 'header' | 'buttons' | 'body'>) => [t.header && t.header.kind !== 'Text' ? t.header.kind : '', t.buttons.some((b) => b.kind === 'quick') ? i18next.t('Quick replies') : '', t.buttons.some((b) => b.kind === 'url') ? i18next.t('Link') : '', t.buttons.some((b) => b.kind === 'phone') ? i18next.t('Phone') : '', varCount(t.body) ? (varCount(t.body) > 1 ? i18next.t('{{n}} variables', { n: varCount(t.body) }) : i18next.t('{{n}} variable', { n: varCount(t.body) })) : ''].filter(Boolean);
  useEffect(() => { document.body.classList.add('tpl-open'); return () => document.body.classList.remove('tpl-open'); }, []);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#04140c]/30 p-8" style={{ visibility: 'visible' }} data-testid="tpl-manager">
      <div className="pop flex h-full max-h-[820px] w-full max-w-[1080px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-label={i18next.t('Templates')}>
        <div className="flex items-center gap-3 border-b border-line px-5 py-3">
          <Icon name="FileText" size={18} color="#119656" />
          <div className="flex-1"><div className="text-[16px] font-semibold">{wiz ? (wiz.editing ? i18next.t('Edit {{name}}', { name: wiz.t.name }) : i18next.t('New template')) : i18next.t('HSM templates')}</div><div className="text-[12px] text-mute">{i18next.t('Pre-approved messages you can send when the contact has not written in the last 24 hours.')}</div></div>
          <button className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[12.5px] font-medium hover:bg-hover" onClick={onClose} aria-label={i18next.t('Back to the step')} data-testid="tpl-back"><Icon name="ArrowLeft" size={13} />{i18next.t('Back to the step')}</button>
        </div>
        {wiz ? (
          <Wizard start={wiz.t} editing={wiz.editing} onBack={() => setWiz(null)} onDone={(n) => { setWiz(null); setTab('mine'); setFilter('All'); setSel(n); }} />
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center gap-2 px-5 pt-3">
                <div className="inline-flex rounded-lg border border-line p-0.5">
                  {([['mine', i18next.t('Your templates ({{n}})', { n: templates.length })], ['library', i18next.t('Template library')]] as const).map(([id, label]) => <button key={id} className={`rounded-md px-3 py-1 text-[12.5px] ${tab === id ? 'bg-hover font-semibold text-brand' : 'text-mute'}`} onClick={() => setTab(id)} data-testid={`tpl-tab-${id}`}>{label}</button>)}
                </div>
                <span className="flex-1" />
                <Button size="sm" onPress={() => setWiz({ t: blank(), editing: false })} data-testid="tpl-new"><Icon name="Plus" size={14} />{i18next.t('New template')}</Button>
              </div>
              {tab === 'mine' ? (
                <>
                  <div className="flex gap-1 px-5 pt-2.5">{(['All', 'Approved', 'Pending', 'Rejected', 'Failed', 'Deleted'] as const).map((f) => <button key={f} className={`rounded-full px-2.5 py-0.5 text-[12px] ${filter === f ? 'bg-ink text-white' : 'bg-page text-mute'}`} onClick={() => setFilter(f)}>{f}{f !== 'All' ? ` ${templates.filter((t) => t.status === f).length}` : ''}</button>)}</div>
                  <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
                    {list.map((t) => (
                      <button key={t.name} className={`mb-1.5 block w-full rounded-xl border p-2.5 text-left ${sel === t.name ? 'border-brand bg-hover' : 'border-line hover:bg-page'} ${t.status === 'Deleted' ? 'opacity-60' : ''}`} onClick={() => setSel(t.name)} data-testid={`tpl-row-${t.name}`}>
                        <div className="flex items-center gap-2"><span className="font-mono text-[13px] font-semibold">{t.name}</span><span className="rounded bg-page px-1.5 py-px text-[10.5px] text-mute">{t.category}</span><span className="flex-1" /><StatusChip s={t.status} /></div>
                        <div className="mt-0.5 line-clamp-1 text-[12.5px] text-ink/80">{t.body}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] text-mute">{[t.language, ...t.langs.map((l) => `${l.lang}${l.status !== 'Approved' ? ` (${l.status.toLowerCase()})` : ''}`)].map((l) => <span key={l} className="rounded-full border border-line px-1.5">{l}</span>)}{kinds(t).map((k) => <span key={k} className="rounded-full bg-page px-1.5">{k}</span>)}</div>
                      </button>
                    ))}
                    {!list.length && <div className="p-6 text-center text-[13px] text-mute">{i18next.t('No templates with this status.')}</div>}
                  </div>
                </>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
                  <div className="mb-2 text-[12.5px] text-mute">{i18next.t('Ready-made')} <b>{i18next.t('Utility')}</b> {i18next.t('templates. Their wording follows WhatsApp’s rules, so they are usually approved quickly. Change the example values, keep the structure.')}</div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {LIBRARY.map((t) => (
                      <div key={t.name} className="rounded-xl border border-line p-2.5">
                        <div className="mb-1 flex items-center gap-2"><span className="font-mono text-[12.5px] font-semibold">{t.name}</span><span className="flex-1" />{kinds(t).slice(0, 2).map((k) => <span key={k} className="rounded-full bg-page px-1.5 text-[10.5px] text-mute">{k}</span>)}</div>
                        <TplPreview t={t} />
                        <button className="mt-2 rounded-lg border border-brand px-2.5 py-1 text-[12.5px] font-medium text-brand hover:bg-hover" onClick={() => setWiz({ t: { ...blank(), ...structuredClone(t), name: templates.some((x) => x.name === t.name) ? `${t.name}_2` : t.name }, editing: false })} data-testid={`tpl-lib-${t.name}`}>{i18next.t('Use this as a starting point')}</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {tab === 'mine' && sel && <Detail key={sel} name={sel} onUse={(n) => { onPick(n); onClose(); }} onEdit={(t) => setWiz({ t: structuredClone(t), editing: true })} />}
          </div>
        )}
      </div>
    </div>
  );
}
