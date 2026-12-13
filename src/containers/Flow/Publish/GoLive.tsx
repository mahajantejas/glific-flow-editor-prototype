// First launch: the go-live sheet, and the launch actions that follow it ("Share and start").
import { useEffect, useState } from 'react';
import { t } from 'i18next';
import { estimateSend, getLiveKeywords } from '../../../api';
import { Dialog, Icon } from '../../../components/UI/UI';
import { advisoriesOf, blockersOf, currentTries, keywordsOf, proposalCount, type FlowSettings } from '../../../common/Publish';
import { goLiveNow, goLiveWhenApproved } from '../../../services/Journey';
import { useStore } from '../../../store/FlowStore';
import { SampleQr } from './TrySheet';
import { useJourney } from './useJourney';

const Part = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <section className="mb-5">
    <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0c7742] text-[12px] text-white">{n}</span>{title}</h3>
    {children}
  </section>
);
const Choice = <T extends string>({ label, value, onChange, options, name }: { label: string; value: T; onChange: (v: T) => void; options: [T, string][]; name: string }) => (
  <fieldset className="mb-3">
    <legend className="lbl">{label}</legend>
    <div className="flex flex-wrap gap-1.5" role="radiogroup">
      {options.map(([id, text]) => <button key={id} role="radio" aria-checked={value === id} className="opt-card !items-center text-[13px]" onClick={() => onChange(id)} data-testid={`${name}-${id}`}><span className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${value === id ? 'border-[#0c7742] bg-[#0c7742] shadow-[inset_0_0_0_2px_#fff]' : 'border-mute/60'}`} />{text}</button>)}
    </div>
  </fieldset>
);

/** Every keyword in the account and the flow it starts. */
export function KeywordList() {
  const [all, setAll] = useState<{ keyword: string; flow: string }[]>([]);
  const keywords = useStore((s) => s.flow.keywords);
  const own = keywords.split(',').map((k) => k.trim()).filter(Boolean);
  const name = useStore((s) => s.flow.name);
  useEffect(() => { void getLiveKeywords().then(setAll); }, []);
  return (
    <div className="card mt-2 max-h-44 overflow-auto text-[12.5px]" data-testid="keyword-list">
      {[...own.map((keyword) => ({ keyword, flow: `${name} (${t('this flow')})` })), ...all].map((k, i) => <div key={i} className="flex justify-between gap-3 border-b border-line px-2.5 py-1.5 last:border-0"><span className="font-mono">{k.keyword}</span><span className="text-mute">{k.flow}</span></div>)}
    </div>
  );
}

/** Keywords typed one after another, each checked against the other live flows as it is typed. */
export function KeywordInput() {
  const flow = useStore((s) => s.flow);
  const live = useStore((s) => s.liveKeywords);
  const commit = useStore((s) => s.commit);
  const [showAll, setShowAll] = useState(false);
  const clashes = keywordsOf(flow).map((kw) => ({ kw, hit: live.find((o) => o.keyword.toLowerCase() === kw.toLowerCase()) })).filter((x) => x.hit);
  return (
    <div>
      <label className="lbl" htmlFor="kw">{t('Words that start this flow, separated by commas')}</label>
      <input id="kw" className="fld" value={flow.keywords} onChange={(e) => commit('Edited flow settings', (f) => void (f.keywords = e.target.value))} placeholder={t('For example: enrol, join')} data-testid="keyword-input" />
      {clashes.map(({ kw, hit }) => (
        <div key={kw} className="mt-1 flex items-start gap-1.5 text-[12.5px] text-[#b42318]" role="alert" data-testid="keyword-clash"><Icon name="OctagonAlert" size={14} className="mt-0.5 shrink-0" /><span>{t("'{{kw}}' already starts {{flow}} (live). Choose another word, or open that flow.", { kw, flow: hit!.flow })}</span></div>
      ))}
      <button className="btn-plain !px-0" onClick={() => setShowAll(!showAll)} aria-expanded={showAll} data-testid="see-keywords">{t('See all keywords')}</button>
      {showAll && <KeywordList />}
    </div>
  );
}

export function GoLiveSheet({ onClose }: { onClose: () => void }) {
  const { readiness, pub, flow } = useJourney();
  const { setPub, set, commit } = useStore.getState();
  const proto = useStore((s) => s.proto);
  const [settings, setSettings] = useState<FlowSettings>(pub.settings ?? { onOtherKeyword: 'switch', runInBackground: false });
  const [confirm, setConfirm] = useState(false);
  const [when, setWhen] = useState<'now' | 'approved'>('approved');
  const [busy, setBusy] = useState(false);
  const starts = pub.starts;
  const blockers = blockersOf(readiness).length;
  const tried = currentTries(readiness, pub.rev);
  const proposals = proposalCount(flow);
  const pending = advisoriesOf(readiness).filter((f) => f.code === 'template_pending');
  const ran = pub.scenarios.filter((s) => s.result !== 'not_run');
  const langs = Object.keys(flow.i18n);
  const missing = advisoriesOf(readiness).filter((f) => f.code === 'translation_missing');
  const blocked = blockers > 0 ? t('Fix what is under ‘Must fix’ first.') : proposals ? t('Apply or discard the proposed changes on the canvas first.') : !tried.length && proto.requireTest ? t('Your organisation requires a test run before going live.') : '';
  const toggle = (k: keyof typeof starts) => setPub({ starts: { ...starts, [k]: !starts[k] } });
  const go = async () => {
    setBusy(true);
    if (!starts.word && flow.keywords) commit('Edited flow settings', (f) => void (f.keywords = ''));
    commit('Edited flow settings', (f) => { f.settings.ignoreKeywords = settings.onOtherKeyword === 'ignore'; f.settings.background = settings.runInBackground; });
    setPub({ settings });
    if (pending.length && when === 'approved') return goLiveWhenApproved();
    await goLiveNow(t('First launch'));
  };
  const item = (ok: boolean | null, text: string, link?: [string, () => void]) => (
    <li className="flex min-h-9 items-start gap-2 py-1 text-[13px]">
      <Icon name={ok === true ? 'CircleCheck' : ok === false ? 'TriangleAlert' : 'Circle'} size={15} color={ok === true ? '#0c7742' : ok === false ? '#b45309' : '#6b7280'} className="mt-0.5 shrink-0" />
      <span className="flex-1">{text}</span>
      {link && <button className="font-semibold text-[#0c7742] underline" onClick={link[1]}>{link[0]}</button>}
    </li>
  );
  const open = (sheet: 'try' | 'translate', option?: string) => set({ sheet, sheetArg: option ? { option } : null });
  const goLabel = pending.length && when === 'approved' ? t('Go live when approved') : tried.length ? t('Go live') : t('Go live without trying');
  return (
    <Dialog open onClose={onClose} wide title={t('Go live')}
      footer={confirm ? (
        <><span className="mr-auto text-[13px] font-medium text-[#92400e]" role="alert">{t('Nobody has tried this version. Go live anyway?')}</span><button className="btn-quiet" onClick={() => setConfirm(false)}>{t('Not yet')}</button><button className="btn-main warn" disabled={busy} onClick={go} data-testid="go-live-confirm-untried">{t('Yes, go live')}</button></>
      ) : (
        <>{blocked && <span className="mr-auto text-[12.5px] text-[#b42318]" data-testid="go-live-blocked">{blocked}</span>}
          <button className="btn-quiet" onClick={onClose}>{t('Not yet')}</button>
          {!tried.length && <button className="btn-quiet" onClick={() => open('try')} data-testid="try-first">{t('Try it first')}</button>}
          <button className="btn-main" disabled={!!blocked || busy} onClick={() => (tried.length ? go() : setConfirm(true))} data-testid="go-live-confirm">{goLabel}</button></>
      )}>
      <Part n={1} title={t('How people start this flow')}>
        <div className="flex flex-col gap-1.5">
          <label className="opt-card" aria-checked={starts.word}><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#0c7742]" checked={starts.word} onChange={() => toggle('word')} data-testid="start-word" /><span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold">{t('They send a word')}</span>{starts.word && <span className="mt-1.5 block"><KeywordInput /></span>}</span></label>
          <label className="opt-card" aria-checked={starts.send}><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#0c7742]" checked={starts.send} onChange={() => toggle('send')} data-testid="start-send" /><span><span className="block text-[13px] font-semibold">{t('We send it to them')}</span><span className="block text-[12px] text-mute">{t('To a collection, now or on a schedule. Set up after going live.')}</span></span></label>
          <label className="opt-card" aria-checked={starts.flow}><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#0c7742]" checked={starts.flow} onChange={() => toggle('flow')} data-testid="start-flow" /><span><span className="block text-[13px] font-semibold">{t('Another flow starts it')}</span><span className="block text-[12px] text-mute">{t('Add it as a step in that flow after going live.')}</span></span></label>
        </div>
        {!starts.word && <p className="hlp">{t('A flow with no keyword is fine. People reach it when you send it, or from another flow.')}</p>}
      </Part>
      {!pub.settings && (
        <Part n={2} title={t('How it behaves')}>
          <Choice name="other-keyword" label={t('If someone types another keyword while in this flow')} value={settings.onOtherKeyword} onChange={(v) => setSettings({ ...settings, onOtherKeyword: v })} options={[['switch', t('Switch to that flow')], ['ignore', t('Ignore it and stay here')]]} />
          <Choice name="background" label={t('Run quietly in the background')} value={settings.runInBackground ? 'yes' : 'no'} onChange={(v) => setSettings({ ...settings, runInBackground: v === 'yes' })} options={[['no', t('No')], ['yes', t('Yes')]]} />
          <p className="hlp">{t('Asked once. Change later from the flow menu.')}</p>
        </Part>
      )}
      <Part n={pub.settings ? 2 : 3} title={t('Before you go live')}>
        <ul className={`card px-3 py-1.5 ${tried.length ? '' : '!border-[#f0cf9a] !bg-[#fdf3e3]'}`} data-testid="before-summary">
          {item(blockers === 0, blockers ? t('{{n}} to fix', { n: blockers }) : advisoriesOf(readiness).length ? t('Nothing to fix. {{n}} worth a look.', { n: advisoriesOf(readiness).length }) : t('Nothing to fix.'), blockers || advisoriesOf(readiness).length ? [t('Open the list'), () => set({ sheet: null, side: 'readiness' })] : undefined)}
          {item(tried.length ? true : false, tried.length ? t('Tried by {{who}}: {{n}} of {{m}} paths.', { who: [...new Set(tried.map((r) => r.who))].join(', '), n: readiness.pathsTried, m: readiness.pathsTotal }) : t('Nobody has tried this version yet.'), tried.length ? undefined : [t('Try it now'), () => open('try')])}
          {item(ran.length ? ran.every((s) => s.result === 'pass') : null, ran.length ? t('{{n}} of {{m}} scenarios pass.', { n: ran.filter((s) => s.result === 'pass').length, m: ran.length }) : t('No scenarios have been run.'), ran.length && ran.every((s) => s.result === 'pass') ? undefined : [t('Run scenarios'), () => open('try', 'scenarios')])}
          {item(readiness.aiReview ? true : null, readiness.aiReview ? t('AI review done: {{a}} applied, {{b}} set aside.', { a: readiness.aiReview.applied, b: readiness.aiReview.setAside }) : t('No AI review yet.'), readiness.aiReview ? undefined : [t('Ask AI to review'), () => { set({ sheet: null, side: 'readiness' }); setTimeout(() => document.querySelector('[data-testid=ai-review]')?.scrollIntoView({ block: 'start' }), 80); }])}
          {item(missing.length ? false : true, !langs.length ? t('One language. No translations to check.') : missing.length ? missing.map((f) => f.title).join('. ') + '.' : t('{{langs}}: complete.', { langs: langs.join(', ') }), missing.length ? [t('Translate'), () => open('translate')] : undefined)}
        </ul>
        {pending.length > 0 && (
          <div className="mt-3" data-testid="pending-choice">
            <Choice name="when" label={t('A template this flow uses is still waiting for WhatsApp')} value={when} onChange={setWhen} options={[['approved', t('Go live automatically when WhatsApp approves')], ['now', t('Go live now. That message is not delivered until then.')]]} />
          </div>
        )}
      </Part>
    </Dialog>
  );
}

/** Copy link, QR code, send to a collection, add to another flow. Shown right after going live, and kept under "Share and start". */
export function ShareSheet({ onClose }: { onClose: () => void }) {
  const flow = useStore((s) => s.flow);
  const arg = useStore((s) => s.sheetArg);
  const assets = useStore((s) => s.assets);
  const { notify, makeChanges, set } = useStore.getState();
  const kw = keywordsOf(flow)[0];
  const link = kw ? `https://wa.me/919876543210?text=${encodeURIComponent(kw)}` : '';
  const [done, setDone] = useState('');
  const [mode, setMode] = useState<'qr' | 'send' | 'flow' | null>(null);
  const [collection, setCollection] = useState(assets.collections[0] || '');
  const [parent, setParent] = useState(assets.flows.find((f) => f !== flow.name) || '');
  const [cost, setCost] = useState<{ people: number; rupees: number } | null>(null);
  useEffect(() => { if (mode === 'send' && collection) void estimateSend(collection).then(setCost); }, [mode, collection]);
  const download = () => {
    const svg = document.querySelector('[data-testid=share-qr] svg')?.outerHTML;
    if (!svg) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    a.download = `${flow.name.replace(/\s+/g, '_')}_qr.svg`;
    a.click();
    setDone(t('QR code downloaded.'));
  };
  const card = (id: string, icon: string, title: string, sub: string, onClick: () => void, disabled?: boolean) => (
    <button className="opt-card" disabled={disabled} aria-pressed={mode === id} style={disabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined} onClick={onClick} data-testid={`share-${id}`}>
      <Icon name={icon} size={18} color="#0c7742" className="mt-0.5 shrink-0" /><span><span className="block text-[13px] font-semibold">{title}</span><span className="block text-[12px] leading-snug text-mute">{sub}</span></span>
    </button>
  );
  return (
    <Dialog open onClose={onClose} wide title={arg?.justLive ? t('{{flow}} is live. What next?', { flow: flow.name }) : t('Share and start')} footer={<button className="btn-main" onClick={onClose} data-testid="share-done">{t('Done')}</button>}>
      {!kw && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#f0cf9a] bg-[#fdf3e3] px-3 py-2 text-[13px] text-[#92400e]" data-testid="no-keyword">
          <span className="flex-1">{t('This flow has no keyword, so there is no link or QR code for it. Start it by sending it to a collection, or from another flow.')}</span>
          <button className="btn-quiet !min-h-9" onClick={() => { makeChanges(); set({ sheet: 'settings' }); }}>{t('Add a keyword')}</button>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {card('copy', 'Link', t('Copy link'), kw ? t('Opens WhatsApp with “{{kw}}” ready to send', { kw }) : t('Needs a keyword'), () => { navigator.clipboard?.writeText(link).catch(() => {}); setDone(t('Link copied.')); }, !kw)}
        {card('qr', 'QrCode', t('Download QR code'), kw ? t('For posters and handouts') : t('Needs a keyword'), () => setMode('qr'), !kw)}
        {card('send', 'Send', t('Send to a collection'), t('Start the flow for a group of people now'), () => setMode('send'))}
        {card('flow', 'Workflow', t('Add to another flow'), t('Start it as a step of a flow you already have'), () => setMode('flow'))}
      </div>
      {mode === 'qr' && kw && (
        <div className="card mt-3 flex items-center gap-4 p-3">
          <div data-testid="share-qr"><SampleQr text={link} size={110} /></div>
          <div className="text-[13px]"><p>{t('Scanning it opens WhatsApp with “{{kw}}” ready to send.', { kw })}</p><p className="mt-1 text-[11.5px] text-mute">{t('Sample code for the prototype. It does not scan.')}</p><button className="btn-quiet mt-2" onClick={download}><Icon name="Download" size={14} />{t('Download')}</button></div>
        </div>
      )}
      {mode === 'send' && (
        <div className="card mt-3 p-3">
          <label className="lbl" htmlFor="share-col">{t('Collection')}</label>
          <select id="share-col" className="fld" value={collection} onChange={(e) => { setCost(null); setCollection(e.target.value); }}>{assets.collections.map((c) => <option key={c}>{c}</option>)}</select>
          <p className="mt-2 text-[13px]" data-testid="send-estimate">{cost ? t('{{n}} people. About ₹{{rupees}} for the first message.', { n: cost.people, rupees: cost.rupees }) : t('Counting…')}</p>
          <button className="btn-main mt-2" disabled={!cost} onClick={() => { notify(t('{{flow}} is being sent to {{collection}} ({{n}} people).', { flow: flow.name, collection, n: cost!.people })); setMode(null); setDone(t('Sending started.')); }} data-testid="send-now">{t('Send now')}</button>
        </div>
      )}
      {mode === 'flow' && (
        <div className="card mt-3 p-3">
          <label className="lbl" htmlFor="share-flow">{t('Flow')}</label>
          <select id="share-flow" className="fld" value={parent} onChange={(e) => setParent(e.target.value)}>{assets.flows.filter((f) => f !== flow.name).map((f) => <option key={f}>{f}</option>)}</select>
          <p className="hlp">{t('Opens that flow with a “Start another flow” step ready to place. In the prototype it only confirms.')}</p>
          <button className="btn-main mt-2" onClick={() => { notify(t('Open {{parent}} and place the step that starts {{flow}}.', { parent, flow: flow.name })); setMode(null); }}>{t('Add the step')}</button>
        </div>
      )}
      {done && <p className="mt-2 text-[13px] font-medium text-[#0b5c34]" role="status" data-testid="share-status">{done}</p>}
    </Dialog>
  );
}
