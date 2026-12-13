// "Try this draft": four ways to try a flow before it is live. None needs a keyword, and none attaches anything to the flow.
import { useEffect, useMemo, useState } from 'react';
import { t } from 'i18next';
import { createTryCode, getTesters, inviteTesters, proposeScenarios, runScenarios, scenarioEndings, sendDraftToMyWhatsApp, waitForTester } from '../../../api';
import { PreviewAs } from '../../../components/UI/SavedInfo';
import { Dialog, Icon } from '../../../components/UI/UI';
import { uid } from '../../../common/FlowModel';
import { runScenario, type Scenario } from '../../../common/Publish';
import { useStore } from '../../../store/FlowStore';

type Option = 'editor' | 'whatsapp' | 'invite' | 'scenarios';

/** A stand-in for a QR code: the right look, made from the text, but it does not scan. */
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

function InEditor({ start }: { start: () => void }) {
  return (
    <div>
      <p className="mb-2 text-[13px]">{t('Chat with the draft beside the canvas. Each run starts with a clean sample contact, and the step the conversation is at is highlighted.')}</p>
      <PreviewAs className="mb-3" />
      <button className="btn-main" onClick={start} data-testid="try-start">{t('Start trying')}</button>
    </div>
  );
}

function OnWhatsApp({ start, web }: { start: () => void; web: () => void }) {
  const proto = useStore((s) => s.proto);
  const uuid = useStore((s) => s.flow.uuid);
  const [code, setCode] = useState<Awaited<ReturnType<typeof createTryCode>> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!proto.hasNumber && !proto.trial) void createTryCode(uuid).then(setCode); }, [proto.hasNumber, proto.trial, uuid]);
  if (proto.trial) return (
    <div>
      <p className="mb-3 text-[13px]">{t('Trial accounts try drafts in the web chat. It behaves the same as WhatsApp, and nothing is held back.')}</p>
      <button className="btn-main" onClick={web} data-testid="try-web">{t('Try on the web')}</button>
    </div>
  );
  if (proto.hasNumber) return (
    <div>
      <p className="mb-3 text-[13px]">{t('The draft starts on your own phone. Only you get it.')}</p>
      <button className="btn-main" disabled={busy} onClick={async () => { setBusy(true); await sendDraftToMyWhatsApp(uuid); start(); }} data-testid="try-send"><Icon name={busy ? 'LoaderCircle' : 'Send'} size={14} className={busy ? 'spin' : ''} />{t('Send it to +91 •••• 4821')}</button>
    </div>
  );
  return (
    <div className="flex gap-4">
      <div className="shrink-0 rounded-xl border border-line bg-white p-2"><SampleQr text={code?.link || 'try'} /></div>
      <div className="min-w-0 text-[13px]">
        <p>{t('Scan this with your phone, or open the link. It starts the draft with a one-time code:')}</p>
        <div className="my-1.5 w-fit rounded-lg bg-page px-2.5 py-1 font-mono text-[14px] font-semibold" data-testid="try-code">{code?.code || '…'}</div>
        <p className="text-[12.5px] text-mute">{t('Expires in 24 hours. This is not a keyword.')}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <button className="btn-quiet" onClick={() => code && navigator.clipboard?.writeText(code.link).catch(() => {})}><Icon name="Link" size={14} />{t('Copy link')}</button>
          <button className="btn-main" onClick={start} data-testid="try-scanned">{t('I have opened it')}</button>
        </div>
        <p className="mt-1.5 text-[11.5px] text-mute">{t('Sample code for the prototype. It does not scan; the phone is simulated beside the canvas.')}</p>
      </div>
    </div>
  );
}

function Invite({ done }: { done: () => void }) {
  const contacts = useStore((s) => s.sampleContacts);
  const [people, setPeople] = useState<Awaited<ReturnType<typeof getTesters>>>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [language, setLanguage] = useState('own');
  const [contactId, setContactId] = useState(contacts[0]?.id || '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const i18n = useStore((s) => s.flow.i18n);
  const langs = Object.keys(i18n);
  useEffect(() => { void getTesters().then(setPeople); }, []);
  const send = async () => {
    setBusy(true);
    const st = useStore.getState();
    const names = people.filter((p) => picked.includes(p.id)).map((p) => p.name);
    await inviteTesters(st.flow.uuid, { people: picked, language, contactId, days: 7, note });
    const id = st.addTry({ kind: 'invite', pathKeys: [], waiting: true, who: names.join(', '), language: language === 'own' ? undefined : language });
    st.notify(t('Invitations sent to {{who}}.', { who: names.join(', ') }));
    // the tester's run arrives later; it belongs to the draft as it was when they were invited
    void waitForTester(st.flow, st.assets).then((r) => {
      const now = useStore.getState();
      const rec = now.pub.tried.find((x) => x.id === id);
      if (!rec || rec.stopped) return;
      now.setPub({ tried: now.pub.tried.map((x) => (x.id === id ? { ...x, waiting: false, who: names[0], at: new Date().toISOString(), pathKeys: r.pathKeys, paths: r.pathKeys.length, notes: r.note ? [r.note] : [] } : x)) });
      now.notify(r.note ? t('{{who}} tried the draft and left a note.', { who: names[0] }) : t('{{who}} tried the draft.', { who: names[0] }));
    });
    done();
  };
  return (
    <div>
      <fieldset>
        <legend className="lbl">{t('Who should try it?')}</legend>
        <div className="grid gap-1.5 sm:grid-cols-3">
          {people.map((p) => (
            <label key={p.id} className="opt-card !items-center" aria-checked={picked.includes(p.id)}>
              <input type="checkbox" className="h-4 w-4 accent-[#0c7742]" checked={picked.includes(p.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} data-testid={`tester-${p.id}`} />
              <span className="min-w-0"><span className="block text-[13px] font-semibold">{p.name}</span><span className="block truncate text-[11.5px] text-mute">{p.role}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div><label className="lbl" htmlFor="inv-lang">{t('Language')}</label><select id="inv-lang" className="fld" value={language} onChange={(e) => setLanguage(e.target.value)}><option value="own">{t("The tester's own")}</option>{langs.map((l) => <option key={l}>{l}</option>)}</select></div>
        <div><label className="lbl" htmlFor="inv-as">{t('Start as')}</label><select id="inv-as" className="fld" value={contactId} onChange={(e) => setContactId(e.target.value)}>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.note}</option>)}</select></div>
      </div>
      <div className="mt-3"><label className="lbl" htmlFor="inv-note">{t('Note for the testers (optional)')}</label><input id="inv-note" className="fld" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('For example: please try answering in Marathi')} /></div>
      <p className="hlp">{t('The link is valid for 7 days. Testers leave notes on steps; you can stop access at any time.')}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button className="btn-main" disabled={!picked.length || busy} onClick={send} data-testid="send-invitations"><Icon name={busy ? 'LoaderCircle' : 'Send'} size={14} className={busy ? 'spin' : ''} />{t('Send invitations')}</button>
        <button className="btn-quiet" onClick={() => { navigator.clipboard?.writeText('https://glific.example/try/enrolment').catch(() => {}); setCopied(true); }}><Icon name="Link" size={14} />{copied ? t('Link copied') : t('Copy link')}</button>
      </div>
    </div>
  );
}

function Scenarios({ replay }: { replay: (s: Scenario) => void }) {
  const scenarios = useStore((s) => s.pub.scenarios);
  const setPub = useStore((s) => s.setPub);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const save = (next: Scenario[]) => setPub({ scenarios: next });
  useEffect(() => {
    if (scenarios.length) return;
    setLoading(true);
    const st = useStore.getState();
    void proposeScenarios(st.flow, st.assets).then((list) => { if (!useStore.getState().pub.scenarios.length) save(list); setLoading(false); });
  }, []); // eslint-disable-line
  const runAll = async () => {
    setRunning(true);
    const st = useStore.getState();
    const done = await runScenarios(st.flow, st.assets, st.pub.scenarios, st.sampleContacts[0]);
    save(done);
    st.addTry({ kind: 'scenarios', pathKeys: scenarioEndings(st.flow, st.assets, done) });
    setRunning(false);
  };
  const edit = (id: string, p: Partial<Scenario>) => save(scenarios.map((s) => (s.id === id ? { ...s, ...p, result: 'not_run', failedStepId: undefined } : s)));
  return (
    <div>
      <p className="mb-2 text-[13px]">{t('Scenarios are conversations saved with the flow. They run again after every change, so you find out at once if an edit breaks one.')}</p>
      {loading && <div className="flex items-center gap-2 py-3 text-[13px] text-mute"><Icon name="LoaderCircle" size={14} className="spin" />{t('The AI is proposing scenarios…')}</div>}
      <ul className="flex flex-col gap-1.5" data-testid="scenarios">
        {scenarios.map((s) => (
          <li key={s.id} className="card p-2" data-testid="scenario">
            <div className="flex items-center gap-2">
              <span className={`pill sm ${s.result === 'pass' ? 'green' : s.result === 'fail' ? 'red' : 'grey'}`} data-testid={`scenario-${s.result}`}><Icon name={s.result === 'pass' ? 'Check' : s.result === 'fail' ? 'X' : 'Minus'} size={12} />{s.result === 'pass' ? t('Passes') : s.result === 'fail' ? t('Fails') : t('Not run')}</span>
              <input className="fld min-w-0 flex-1" value={s.name} onChange={(e) => save(scenarios.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)))} aria-label={t('Scenario name')} />
              <button className="ib !h-11 !w-11" onClick={() => save(scenarios.filter((x) => x.id !== s.id))} aria-label={t('Remove scenario')}><Icon name="Trash2" size={15} /></button>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <label className="shrink-0 text-[11.5px] text-mute" htmlFor={`sc-${s.id}`}>{t('Replies, in order')}</label>
              <input id={`sc-${s.id}`} className="fld min-w-0 flex-1 !py-1 text-[12px]" value={s.replies.join(', ')} onChange={(e) => edit(s.id, { replies: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} placeholder={t('Yes, Other, Morning')} />
              {s.result === 'fail' && <button className="btn-quiet !min-h-9" onClick={() => replay(s)} data-testid="replay"><Icon name="Play" size={13} />{t('Replay')}</button>}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button className="btn-main" disabled={!scenarios.length || running} onClick={runAll} data-testid="run-all"><Icon name={running ? 'LoaderCircle' : 'ListChecks'} size={14} className={running ? 'spin' : ''} />{t('Run all')}</button>
        <button className="btn-quiet" onClick={() => save([...scenarios, { id: uid() + uid(), name: t('New scenario'), replies: [], result: 'not_run' }])} data-testid="add-scenario"><Icon name="Plus" size={14} />{t('Add scenario')}</button>
      </div>
    </div>
  );
}

export function TrySheet({ onClose }: { onClose: () => void }) {
  const arg = useStore((s) => s.sheetArg);
  const trial = useStore((s) => s.proto.trial);
  const [option, setOption] = useState<Option>(arg?.option || 'editor');
  const start = (kind: 'editor' | 'whatsapp' | 'web') => useStore.getState().set({ tryRun: { kind }, sheet: null, side: null });
  const replay = (s: Scenario) => {
    const st = useStore.getState();
    const run = runScenario(st.flow, st.assets, s, st.sampleContacts[0]);
    st.set({ tryRun: { kind: 'editor', replay: run.sent }, sheet: null });
    if (run.failedStepId) st.select(run.failedStepId, true);
  };
  const options: [Option, string, string, string][] = [
    ['editor', 'MonitorPlay', t('Here in the editor'), t('Chat with the draft next to the canvas')],
    ['whatsapp', trial ? 'Globe' : 'Smartphone', trial ? t('Try on the web') : t('On my WhatsApp'), trial ? t('The web chat, for trial accounts') : t('See it on a real phone screen')],
    ['invite', 'UserPlus', t('Invite others'), t('Ask teammates to try it and leave notes')],
    ['scenarios', 'ListChecks', t('Run scenarios'), t('Saved conversations, run for you')],
  ];
  return (
    <Dialog open onClose={onClose} wide title={t('Try this draft')} footer={<button className="btn-quiet" onClick={onClose}>{t('Close')}</button>}>
      <p className="mb-3 text-[13px] text-ink/80" data-testid="try-subtitle">{t('No keyword, no going live, no copy of the flow. Nothing here reaches real contacts.')}</p>
      <div className="grid gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t('How to try it')}>
        {options.map(([id, icon, title, sub]) => (
          <button key={id} role="radio" aria-checked={option === id} className="opt-card flex-col !gap-1" onClick={() => setOption(id)} data-testid={`try-${id}`}>
            <Icon name={icon} size={18} color="#0c7742" /><span className="text-[13px] font-semibold">{title}</span><span className="text-[11.5px] leading-snug text-mute">{sub}</span>
          </button>
        ))}
      </div>
      <div className="mt-4" data-testid="try-detail">
        {option === 'editor' && <InEditor start={() => start('editor')} />}
        {option === 'whatsapp' && <OnWhatsApp start={() => start('whatsapp')} web={() => start('web')} />}
        {option === 'invite' && <Invite done={onClose} />}
        {option === 'scenarios' && <Scenarios replay={replay} />}
      </div>
    </Dialog>
  );
}
