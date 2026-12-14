// The dialogs of the publish journey: the small confirmation for "Publish as test version", the one sheet for
// "Publish as live version" (which turns into the share actions once the version is live), "Share and start",
// the keyword list, and deleting a flow.
import { useEffect, useMemo, useState } from 'react';
import { t } from 'i18next';
import { estimateSend, getLiveKeywords, shareLinkFor } from '../../../api';
import { Dialog, Icon } from '../../../components/UI/UI';
import { checkFlow, groupFindings, keywordsOf, livePlan, mustFixOf, nextNumber, settled, strandedBy, type FlowSettings, type Version } from '../../../common/Publish';
import { openReview, publishLive, publishTest, testKeywords } from '../../../services/Journey';
import { checkEnvFrom, useStore } from '../../../store/FlowStore';
import { useJourney } from './useJourney';

/** A picture that stands in for a QR code. It is drawn from the link, so a different link looks different, but it does not scan. */
export function SampleQr({ text, size = 132 }: { text: string; size?: number }) {
  const n = 25;
  const cells = useMemo(() => {
    let h = 2166136261;
    const bit = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) % 2 === 0; };
    for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const finder = (x: number, y: number) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
    const finderOn = (x: number, y: number) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => { const dx = x - fx, dy = y - fy; return dx >= 0 && dx < 7 && dy >= 0 && dy < 7 && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx > 1 && dx < 5 && dy > 1 && dy < 5)); });
    return Array.from({ length: n * n }, (_, i) => { const x = i % n, y = Math.floor(i / n); return finder(x, y) ? finderOn(x, y) : bit(); });
  }, [text]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label={t('Sample QR code')} shapeRendering="crispEdges" data-testid="sample-qr">
      <rect width={n} height={n} fill="#fff" />
      {cells.map((on, i) => on && <rect key={i} x={i % n} y={Math.floor(i / n)} width="1" height="1" fill="#073f24" />)}
    </svg>
  );
}

const Part = ({ title, children, testid }: { title: string; children: React.ReactNode; testid?: string }) => (
  <section className="mb-5" data-testid={testid}>
    <h3 className="mb-2 text-[14px] font-semibold">{title}</h3>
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

/** Every keyword in the account and the flow it starts. Test keywords are marked "Test", with whether their link is on. */
export function KeywordList() {
  const [all, setAll] = useState<{ keyword: string; flow: string }[]>([]);
  const [tests, setTests] = useState<{ keyword: string; flow: string; on: boolean }[]>([]);
  const { draft, pub } = useJourney();
  const own = keywordsOf(pub.liveVersion?.definition ?? draft);
  useEffect(() => { void getLiveKeywords().then(setAll); }, []);
  useEffect(() => { void testKeywords().then(setTests); }, [pub.testVersion, pub.testLinkEnabled]);
  const rows = [...own.map((keyword) => ({ keyword, flow: `${draft.name} (${t('this flow')})`, test: null as boolean | null })), ...tests.map((k) => ({ keyword: k.keyword, flow: k.flow === draft.name ? `${k.flow} (${t('this flow')})` : k.flow, test: k.on })), ...all.map((k) => ({ ...k, test: null }))];
  return (
    <div className="card mt-2 max-h-56 overflow-auto text-[12.5px]" data-testid="keyword-list">
      {rows.map((k, i) => (
        <div key={i} className="flex min-h-9 items-center gap-2 border-b border-line px-2.5 py-1.5 last:border-0" data-testid={k.test === null ? 'keyword-row' : 'test-keyword-row'}>
          <span className="font-mono">{k.keyword}</span>
          {k.test !== null && <span className="pill sm grey"><Icon name="FlaskConical" size={12} />{t('Test')} · {k.test ? t('link on') : t('link off')}</span>}
          <span className="flex-1 text-right text-mute">{k.flow}</span>
        </div>
      ))}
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
        <div key={kw} className="mt-1 flex items-start gap-1.5 text-[12.5px] text-[#b42318]" role="alert" data-testid="keyword-clash"><Icon name="OctagonAlert" size={14} className="mt-0.5 shrink-0" /><span>{t("'{{kw}}' already starts {{flow}} (live). Choose another word.", { kw, flow: hit!.flow })}</span></div>
      ))}
      <button className="btn-plain !px-0" onClick={() => setShowAll(!showAll)} aria-expanded={showAll} data-testid="see-keywords">{t('See all keywords')}</button>
      {showAll && <KeywordList />}
    </div>
  );
}

/** The small confirmation before a draft is frozen as the test version. */
export function PublishTestSheet({ onClose }: { onClose: () => void }) {
  const { fs, mustFix } = useJourney();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const number = nextNumber(fs);
  const blocked = groupFindings(mustFix).length;
  const go = async () => { setBusy(true); await publishTest(note.trim()); onClose(); openReview('test'); };
  return (
    <Dialog open onClose={onClose} title={t('Publish as test version')}
      footer={<>{blocked > 0 && <span className="mr-auto text-[12.5px] text-[#b42318]" role="alert">{blocked === 1 ? t('Fix 1 item before publishing') : t('Fix {{n}} items before publishing', { n: blocked })}</span>}<button className="btn-quiet" onClick={onClose}>{t('Cancel')}</button><button className="btn-main" disabled={busy || blocked > 0} onClick={go} data-testid="publish-test-confirm">{t('Publish as test version')}</button></>}>
      <p className="mb-3 text-[13.5px]" data-testid="publish-test-line">{t('Version {{n}} will be frozen for testing. End users are not affected.', { n: number })}{fs.testVersion && <> <span data-testid="replaces-test">{t('It replaces test version {{n}}.', { n: fs.testVersion.number })}</span></>}</p>
      <label className="lbl" htmlFor="test-note">{t('What changed? (optional)')}</label>
      <input id="test-note" className="fld" autoFocus value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && !blocked && go()} placeholder={t('For example: shorter welcome message')} data-testid="test-note" />
    </Dialog>
  );
}

/** Copy link, Download QR code, Send to a collection. Shown right after a version goes live, and kept under "Share and start". */
export function ShareActions({ stacked }: { stacked?: boolean } = {}) {
  const { pub, fs } = useJourney();
  const assets = useStore((s) => s.assets);
  const notify = useStore((s) => s.notify);
  const live = pub.liveVersion?.definition;
  const name = live?.name ?? fs.name;
  const kws = live ? keywordsOf(live) : [];
  const [picked, setPicked] = useState('');
  const kw: string | undefined = kws.includes(picked) ? picked : kws[0];
  const link = kw ? shareLinkFor(fs.channel, kw) : '';
  const [done, setDone] = useState('');
  const [mode, setMode] = useState<'qr' | 'send' | null>(null);
  const [collection, setCollection] = useState(assets.collections[0] || '');
  const [cost, setCost] = useState<{ people: number; rupees: number } | null>(null);
  useEffect(() => { if (mode === 'send' && collection) void estimateSend(collection).then(setCost); }, [mode, collection]);
  const download = () => {
    const svg = document.querySelector('[data-testid=share-qr] svg')?.outerHTML;
    if (!svg) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    a.download = `${name.replace(/\s+/g, '_')}_qr.svg`;
    a.click();
    setDone(t('QR code downloaded.'));
  };
  const card = (id: string, icon: string, title: string, sub: string, onClick: () => void, disabled?: boolean) => (
    <button className="opt-card" disabled={disabled} aria-pressed={mode === id} style={disabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined} onClick={onClick} data-testid={`share-${id}`}>
      <Icon name={icon} size={18} color="#0c7742" className="mt-0.5 shrink-0" /><span><span className="block text-[13px] font-semibold">{title}</span><span className="block text-[12px] leading-snug text-mute">{sub}</span></span>
    </button>
  );
  const opens = fs.channel === 'web' ? t('Opens the web chat and starts the flow') : t('Opens WhatsApp with “{{kw}}” ready to send', { kw });
  return (
    <div data-testid="share-actions">
      {!kw && <p className="mb-3 rounded-xl border border-[#f0cf9a] bg-[#fdf3e3] px-3 py-2 text-[13px] text-[#92400e]" data-testid="no-keyword">{t('This flow has no keyword, so there is no link or QR code for it. Start it by sending it to a collection.')}</p>}
      {kws.length > 1 && (
        <fieldset className="mb-2.5" data-testid="share-keywords">
          <legend className="lbl">{t('Keyword for the link and QR code')}</legend>
          <div className="flex flex-wrap gap-1.5" role="radiogroup">
            {kws.map((k) => (
              <label key={k} className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] px-3 text-[13px] font-medium ${k === kw ? 'border-[#0c7742] bg-[#f1f8f4] shadow-[inset_0_0_0_1px_#0c7742]' : 'border-[#cfd4d0] bg-white'}`}>
                <input type="radio" className="accent-[#0c7742]" name={`share-kw-${stacked ? 'panel' : 'sheet'}`} checked={k === kw} onChange={() => { setPicked(k); setDone(''); }} data-testid={`share-kw-${k}`} />{k}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className={`grid gap-2 ${stacked ? '' : 'sm:grid-cols-3'}`}>
        {card('copy', 'Link', t('Copy link'), kw ? opens : t('Needs a keyword'), () => { navigator.clipboard?.writeText(link).catch(() => {}); setDone(t('Link copied.')); }, !kw)}
        {card('qr', 'QrCode', t('Download QR code'), kw ? t('For posters and handouts') : t('Needs a keyword'), () => setMode('qr'), !kw)}
        {card('send', 'Send', t('Send to a collection'), t('Start the flow for a group of people now'), () => setMode('send'))}
      </div>
      {mode === 'qr' && kw && (
        <div className="card mt-3 flex items-center gap-4 p-3">
          <div data-testid="share-qr"><SampleQr text={link} size={110} /></div>
          <div className="text-[13px]"><p>{opens}</p><p className="mt-1 text-[11.5px] text-mute">{t('Sample code for the prototype. It does not scan.')}</p><button className="btn-quiet mt-2" onClick={download}><Icon name="Download" size={14} />{t('Download')}</button></div>
        </div>
      )}
      {mode === 'send' && (
        <div className="card mt-3 p-3">
          <label className="lbl" htmlFor="share-col">{t('Collection')}</label>
          <select id="share-col" className="fld" value={collection} onChange={(e) => { setCost(null); setCollection(e.target.value); }}>{assets.collections.map((c) => <option key={c}>{c}</option>)}</select>
          <p className="mt-2 text-[13px]" data-testid="send-estimate">{cost ? t('{{n}} people. About ₹{{rupees}} for the first message.', { n: cost.people, rupees: cost.rupees }) : t('Counting…')}</p>
          <button className="btn-main mt-2" disabled={!cost} onClick={() => { notify(t('{{flow}} is being sent to {{collection}} ({{n}} people).', { flow: name, collection, n: cost!.people })); setMode(null); setDone(t('Sending started.')); }} data-testid="send-now">{t('Send now')}</button>
        </div>
      )}
      {done && <p className="mt-2 text-[13px] font-medium text-[#0b5c34]" role="status" data-testid="share-status">{done}</p>}
    </div>
  );
}

/** "Share and start", from the flow menu and from the Live row of Version history. */
export function ShareSheet({ onClose }: { onClose: () => void }) {
  return <Dialog open onClose={onClose} wide title={t('Share and start')} footer={<button className="btn-main" onClick={onClose} data-testid="share-done">{t('Done')}</button>}><ShareActions /></Dialog>;
}

/**
 * The one sheet for "Publish as live version": first launch and every later change alike. It says which version goes
 * live, asks the two first-time questions once, and states how many people are in the flow now. No comparison of
 * changes, no choice for people mid-flow, no question about untested versions.
 */
export function PublishLiveSheet({ onClose }: { onClose: () => void }) {
  const { fs, pub, draft } = useJourney();
  const source = useStore((s) => (s.sheetArg?.source === 'test' ? 'test' as const : undefined));
  const env = checkEnvFrom(useStore.getState());
  const [settings, setSettings] = useState<FlowSettings>(pub.settings ?? { onOtherKeyword: 'switch', runInBackground: false });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Version | null>(null);
  if (done) return <Dialog open onClose={onClose} wide title={t('Version {{n}} is live. Share it with your users.', { n: done.number })} footer={<button className="btn-main" onClick={onClose} data-testid="share-done">{t('Done')}</button>}><ShareActions /></Dialog>;

  const plan = livePlan(fs, source);
  const first = !pub.settings;
  const definition = plan.from === 'test' ? fs.testVersion!.definition : settled(draft);
  const blocked = plan.from === 'none' ? 0 : groupFindings(mustFixOf(checkFlow(definition, env))).length;
  const stranded = pub.liveVersion ? strandedBy(definition, pub.peopleAt) : 0;
  const what = plan.from === 'test' ? t('This publishes test version {{n}} as the live version.', { n: plan.number })
    : plan.from === 'none' ? t('The draft is the same as the live version, so there is nothing to publish.')
    : plan.replacesTest != null ? t('This publishes your current draft as live version {{n}}. Test version {{m}} will be replaced.', { n: plan.number, m: plan.replacesTest })
    : t('This publishes your draft as live version {{n}}.', { n: plan.number });
  const go = async () => { setBusy(true); setDone(await publishLive({ source, ...(first ? { settings } : {}) })); };
  return (
    <Dialog open onClose={onClose} wide title={t('Publish as live version')}
      footer={<>{blocked > 0 && <span className="mr-auto text-[12.5px] text-[#b42318]" role="alert" data-testid="live-blocked">{blocked === 1 ? t('Fix 1 item before publishing') : t('Fix {{n}} items before publishing', { n: blocked })}</span>}<button className="btn-quiet" onClick={onClose}>{t('Cancel')}</button><button className="btn-main" disabled={busy || blocked > 0 || plan.from === 'none'} onClick={go} data-testid="publish-live-confirm">{t('Publish as live version')}</button></>}>
      <p className="mb-4 text-[13.5px]" data-testid="live-what">{what}</p>
      {first && (
        <>
          <Part title={t('How people start this flow')} testid="first-start">
            {source === 'test' ? (
              <p className="text-[13.5px]" data-testid="frozen-keywords">{keywordsOf(definition).length ? t('Keywords: {{keywords}}', { keywords: keywordsOf(definition).join(', ') }) : t('No keyword')}<span className="hlp block">{t('These were frozen with test version {{n}}. To use other words, change them in the draft and publish the draft.', { n: plan.number })}</span></p>
            ) : <KeywordInput />}
            <p className="hlp">{t('A flow with no keyword is fine. People reach it when you send it to a collection.')}</p>
          </Part>
          <Part title={t('How it behaves')} testid="first-behave">
            <Choice name="other-keyword" label={t('If someone types another keyword while in this flow')} value={settings.onOtherKeyword} onChange={(v) => setSettings({ ...settings, onOtherKeyword: v })} options={[['switch', t('Switch to that flow')], ['ignore', t('Ignore it')]]} />
            <Choice name="background" label={t('Run quietly in the background')} value={settings.runInBackground ? 'yes' : 'no'} onChange={(v) => setSettings({ ...settings, runInBackground: v === 'yes' })} options={[['no', t('No')], ['yes', t('Yes')]]} />
            <p className="hlp">{t('Asked once. Change later in Flow settings.')}</p>
          </Part>
        </>
      )}
      {pub.liveVersion && plan.from !== 'none' && (
        <Part title={t('People in the flow now')} testid="people-now">
          <p className="text-[13.5px]" data-testid="people-line">{pub.activeContacts === 1 ? t('1 person is in this flow now. They will move to version {{v}}.', { v: plan.number }) : t('{{n}} people are in this flow now. They will move to version {{v}}.', { n: pub.activeContacts, v: plan.number })}</p>
          {stranded > 0 && <p className="mt-1 text-[13.5px] font-medium text-[#92400e]" data-testid="stranded-line">{stranded === 1 ? t('1 of them is at a step that was removed. The flow will stop for them.') : t('{{n}} of them are at a step that was removed. The flow will stop for them.', { n: stranded })}</p>}
        </Part>
      )}
    </Dialog>
  );
}

export function DeleteSheet({ onClose }: { onClose: () => void }) {
  const { fs, pub } = useJourney();
  const { notify, set } = useStore.getState();
  const [typed, setTyped] = useState('');
  const name = fs.name;
  const live = !!pub.liveVersion;
  return (
    <Dialog open onClose={onClose} title={t('Delete {{flow}}?', { flow: name })} footer={<><button className="btn-quiet" onClick={onClose}>{t('Keep it')}</button><button className="btn-main warn" disabled={live || typed.trim().toLowerCase() !== name.toLowerCase()} onClick={() => { notify(t('In the real product {{flow}} would now be deleted. The prototype keeps it.', { flow: name })); set({ sheet: null, page: 'flows' }); }} data-testid="delete-confirm">{t('Delete flow')}</button></>}>
      {live ? <p className="rounded-xl bg-[#fdf3e3] px-3 py-2 text-[13px] text-[#92400e]" role="alert" data-testid="delete-live">{pub.activeContacts === 1 ? t('This flow is live and 1 person is in it now, so it cannot be deleted.') : t('This flow is live and {{n}} people are in it now, so it cannot be deleted.', { n: pub.activeContacts })}</p> : (
        <><p className="mb-2 text-[13px]">{t('The draft and every numbered version of this flow will be deleted.')}</p><label className="lbl" htmlFor="del-name">{t('Type the name of the flow to confirm')}</label><input id="del-name" className="fld" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={name} /></>
      )}
    </Dialog>
  );
}
