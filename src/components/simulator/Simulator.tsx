// Preview that really runs the draft flow: trying needs no keyword and attaches nothing to the flow.
// Two skins (a WhatsApp-style phone and a web-chat widget) and two views (what the contact sees, and a log of what the flow does behind it).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from 'i18next';
import { newSim, stepSim, waitLength, type Bubble, type Sim } from '../../common/FlowEngine';
import { nodeOf, useStore } from '../../store/FlowStore';
import { DEFS } from '../../common/StepRegistry';
import { Icon } from '../UI/UI';
import { PreviewAs } from '../UI/SavedInfo';

type Skin = 'wa' | 'web';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
/** WhatsApp formatting, with values that came out empty highlighted so they are noticed before the flow goes live. */
const rich = (s: string) => esc(s).replaceAll(esc(t('(empty)')), `<mark class="si-empty">${esc(t('(empty)'))}</mark>`).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/_([^_\n]+)_/g, '<i>$1</i>').replace(/~([^~\n]+)~/g, '<s>$1</s>');
const clock = (i: number) => { const m = 41 + Math.floor(i / 2); return `10:${String(m % 60).padStart(2, '0')}`; };

const Tabs = <T extends string>({ value, onChange, options, testid }: { value: T; onChange: (v: T) => void; options: [T, string, string][]; testid: string }) => (
  <div className="flex flex-1 rounded-lg bg-page p-0.5" role="tablist" data-testid={testid}>
    {options.map(([id, icon, label]) => (
      <button key={id} role="tab" aria-selected={value === id} className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[12px] whitespace-nowrap ${value === id ? 'bg-white font-semibold text-brand shadow-sm' : 'text-mute hover:text-ink'}`} onClick={() => onChange(id)} data-testid={`${testid}-${id}`}>
        <Icon name={icon} size={13} />{label}
      </button>
    ))}
  </div>
);

/* ---------- WhatsApp-style phone ---------- */
const WA_BG = { backgroundColor: '#efe7dd', backgroundImage: 'radial-gradient(#d9cfc2 1px, transparent 1.4px), radial-gradient(#e3dace 1px, transparent 1.4px)', backgroundSize: '22px 22px, 22px 22px', backgroundPosition: '0 0, 11px 11px' };

function PhoneSkin({ name, children, footer }: { name: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="mx-auto flex h-full max-h-[660px] w-full max-w-[310px] flex-col overflow-hidden rounded-[38px] border-[7px] border-[#16191d] bg-[#16191d] shadow-[0_14px_40px_-12px_rgba(0,0,0,.55)]" data-testid="skin-wa">
      <div className="relative flex h-7 shrink-0 items-center justify-between bg-[#075e54] px-5 text-[10.5px] font-semibold text-white">
        <span>10:41</span>
        <span className="absolute top-1 left-1/2 h-4 w-20 -translate-x-1/2 rounded-full bg-[#16191d]" />
        <span className="flex items-center gap-1"><Icon name="Signal" size={11} color="#fff" /><Icon name="Wifi" size={11} color="#fff" /><Icon name="BatteryMedium" size={13} color="#fff" /></span>
      </div>
      <div className="flex shrink-0 items-center gap-2 bg-[#075e54] px-2 pt-0.5 pb-2 text-white">
        <Icon name="ArrowLeft" size={17} color="#fff" />
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[13px] font-bold text-[#075e54]">{name[0]}</span>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1 truncate text-[13.5px] font-semibold">{name}<Icon name="BadgeCheck" size={13} color="#7ee0a5" /></div>
          <div className="text-[10.5px] text-white/75">{t('Business account')}</div>
        </div>
        <Icon name="Video" size={16} color="#fff" /><Icon name="Phone" size={15} color="#fff" /><Icon name="EllipsisVertical" size={16} color="#fff" />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2.5 py-2" style={WA_BG}>
        <div className="mx-auto mb-2 w-fit rounded-md bg-white/90 px-2 py-0.5 text-[10px] font-medium text-black/55 shadow-sm">{t('TODAY')}</div>
        <div className="mx-auto mb-2 max-w-[92%] rounded-md bg-[#fdf4c5] px-2 py-1 text-center text-[9.5px] leading-snug text-black/60">{t('🔒 Messages are end-to-end encrypted. This business uses a secure service to manage this chat.')}</div>
        {children}
      </div>
      {footer}
      <div className="flex h-4 shrink-0 items-center justify-center bg-[#efe7dd]"><span className="h-1 w-24 rounded-full bg-black/35" /></div>
    </div>
  );
}

/* ---------- web-chat widget on a page ---------- */
function WebSkin({ name, children, footer }: { name: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="mx-auto flex h-full max-h-[660px] w-full max-w-[330px] flex-col overflow-hidden rounded-xl border border-line bg-[#eef1ee] shadow-[0_14px_40px_-14px_rgba(0,0,0,.4)]" data-testid="skin-web">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-line bg-white px-2.5 py-1.5">
        <span className="h-2 w-2 rounded-full bg-[#f26b5e]" /><span className="h-2 w-2 rounded-full bg-[#f5bd4f]" /><span className="h-2 w-2 rounded-full bg-[#5fc454]" />
        <span className="ml-1.5 flex min-w-0 flex-1 items-center gap-1 truncate rounded-md bg-page px-2 py-0.5 text-[10.5px] text-mute"><Icon name="Lock" size={9} />{name.toLowerCase().replace(/[^a-z]+/g, '')}.org</span>
      </div>
      <div className="relative min-h-0 flex-1 p-2.5">
        {/* a stand-in for the organisation's own page behind the widget */}
        <div className="absolute inset-0 p-4 opacity-70" aria-hidden><div className="mb-3 h-3 w-24 rounded bg-black/10" /><div className="mb-2 h-16 rounded-lg bg-black/5" /><div className="mb-1.5 h-2 w-full rounded bg-black/5" /><div className="mb-1.5 h-2 w-5/6 rounded bg-black/5" /><div className="h-2 w-2/3 rounded bg-black/5" /></div>
        <div className="relative flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_8px_30px_-8px_rgba(0,0,0,.35)] ring-1 ring-black/5">
          <div className="flex shrink-0 items-center gap-2 bg-brand px-3 py-2.5 text-white">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20"><Icon name="Bot" size={17} color="#fff" /></span>
            <div className="min-w-0 flex-1 leading-tight"><div className="truncate text-[13.5px] font-semibold">{name}</div><div className="flex items-center gap-1 text-[10.5px] text-white/85"><span className="h-1.5 w-1.5 rounded-full bg-[#a6f0c4]" />{t('Online · replies instantly')}</div></div>
            <Icon name="Minus" size={16} color="#fff" /><Icon name="X" size={15} color="#fff" />
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-white px-3 py-2.5">{children}</div>
          {footer}
          <div className="shrink-0 pb-1.5 text-center text-[9.5px] text-mute">{t('Powered by Glific')}</div>
        </div>
      </div>
    </div>
  );
}

/** What the open preview has covered so far. Read when it closes, to record that the draft was tried. */
const progress = { ends: new Set<string>(), used: false, stale: false };

/** Close the preview. If the draft was really tried, record it, with the paths that were covered. */
export function endTry() {
  const st = useStore.getState();
  const run = st.tryRun;
  if (run && progress.used && !progress.stale && st.pub.hasDraft) st.addTry({ kind: run.kind === 'whatsapp' ? 'whatsapp' : 'editor', pathKeys: [...progress.ends], language: st.lang === 'base' ? undefined : st.lang });
  st.set({ tryRun: null });
}

type WebhookMode = NonNullable<Sim['webhook']>;

export function Phone({ onClose }: { onClose?: () => void }) {
  const flow = useStore((s) => s.flow);
  const assets = useStore((s) => s.assets);
  const select = useStore((s) => s.select);
  const run = useStore((s) => s.tryRun);
  const onWhatsApp = run?.kind === 'whatsapp';
  const contact = useStore((s) => s.sampleContacts.find((c) => c.id === s.previewContactId));
  const [webhook, setWebhook] = useState<WebhookMode>('real');
  // every run starts with a clean sample contact; a replay sends a saved conversation up to where it stopped
  const begin = (mode: WebhookMode = webhook) => (run?.replay || []).reduce((acc, r) => (acc.at ? stepSim(flow, acc, assets, r.text, r.timeout) : acc), stepSim(flow, { ...newSim(contact), webhook: mode, skipWaits: !!run?.replay }, assets));
  const [sim, setSim] = useState<Sim>(() => begin());
  const [text, setText] = useState('');
  const [stale, setStale] = useState(false);
  const [skin, setSkin] = useState<Skin>(run?.kind === 'web' || (flow.channel === 'Web' && !onWhatsApp) ? 'web' : 'wa');
  const [showLogs, setShowLogs] = useState(false);
  const logEnd = useRef<HTMLDivElement>(null);
  const startedWith = useRef(flow);
  const startedAs = useRef(contact);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (startedWith.current !== flow) { setStale(true); progress.stale = true; }
  }, [flow]);
  useEffect(() => { progress.ends.clear(); progress.used = false; progress.stale = false; }, []);
  useEffect(() => { if (sim.endKey) progress.ends.add(sim.endKey); if (sim.bubbles.some((b) => b.from === 'user') || (sim.ended && sim.bubbles.some((b) => b.from === 'bot'))) progress.used = true; }, [sim]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
    logEnd.current?.scrollIntoView({ block: 'end' });
    const last = [...sim.bubbles].reverse().find((b) => b.nodeId);
    if (sim.at) select(sim.at);
    else if (last?.nodeId) select(last.nodeId);
  }, [sim, showLogs, skin]); // eslint-disable-line
  const restart = (mode: WebhookMode = webhook) => {
    if (startedWith.current !== flow) { progress.ends.clear(); progress.used = false; }
    startedWith.current = flow;
    progress.stale = false;
    setStale(false);
    setSim(begin(mode));
  };
  // a different sample contact means a different conversation
  useEffect(() => { if (startedAs.current !== contact) { startedAs.current = contact; restart(); } }, [contact]); // eslint-disable-line
  useEffect(() => { if (run?.replay) restart(); }, [run?.replay]); // eslint-disable-line
  // answers given here become the sample values the picker shows
  useEffect(() => { useStore.setState({ lastAnswers: sim.results }); }, [sim.results]);
  const waiting = nodeOf(flow, sim.at);
  const timed = waiting?.type === 'wait_for_time'; // paused at a timed wait: nothing to type, only to jump ahead
  const send = (msg: string) => {
    if (!msg.trim() || !sim.at || timed) return;
    if (onWhatsApp && msg.trim().toUpperCase() === 'STOP TEST') return (onClose ?? endTry)();
    setSim(stepSim(flow, sim, assets, msg));
    setText('');
  };
  const canReply = !!sim.at && !timed;
  const hasWebhook = flow.nodes.some((n) => n.type === 'call_webhook');
  const name = 'Protsahan';
  // the conversation, plus one quiet line wherever the flow chose a path or stopped
  const intro: Bubble[] = onWhatsApp ? [{ from: 'bot', text: t('You are trying a draft of {{flow}}. Only you can see this. Send STOP TEST to leave.', { flow: flow.name }) }] : [];
  const chat = [...intro, ...sim.bubbles].map((b, i) => [b, i] as const).filter(([b]) => b.from !== 'sys' || b.route || (b.warn && !b.soft));
  const quiet = (b: Bubble, i: number, cls: string) => <div key={i} className={`mx-auto my-1 max-w-[92%] cursor-pointer text-center text-[10.5px] leading-snug italic ${b.warn ? 'font-medium text-[#92400e]' : cls}`} onClick={() => b.nodeId && select(b.nodeId, true)} data-testid={b.warn ? 'stop-line' : 'route-line'}>{b.text}</div>;
  const tap = (o: string) => (o.startsWith('↗') ? undefined : send(o.startsWith('📍') ? '[location]' : o));
  const placeholder = sim.ended ? t('Flow ended') : timed ? t('Waiting…') : sim.at ? (skin === 'wa' ? t('Message') : t('Type a message…')) : t('Flow ended');
  const input = (cls: string) => <input className={cls} placeholder={placeholder} disabled={!canReply} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send(text)} data-testid="phone-input" />;
  const media = (['image', 'audio', 'location'] as const).map((m) => [m, m === 'image' ? 'Camera' : m === 'audio' ? 'Mic' : 'MapPin', m === 'image' ? t('Send a photo') : m === 'audio' ? t('Send a voice note') : t('Share location')] as const);

  const waChat = chat.map(([b, i]) => b.from === 'sys' ? quiet(b, i, 'text-black/55') : (
    <div key={i} className={`my-1 flex ${b.from === 'user' ? 'justify-end' : ''}`} data-testid={`bubble-${b.from}`}>
      <div className="max-w-[86%]">
        <div className={`relative cursor-pointer px-2 pt-1 pb-[3px] text-[12.5px] leading-snug text-[#111b21] shadow-[0_1px_.5px_rgba(0,0,0,.18)] ${b.from === 'user' ? 'rounded-lg rounded-tr-none bg-[#d9fdd3]' : 'rounded-lg rounded-tl-none bg-white'}`} onClick={() => b.nodeId && select(b.nodeId, true)}>
          <span className="break-words whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: rich(b.text) }} />
          <span className="float-right mt-1.5 ml-2 flex items-center gap-0.5 text-[9.5px] text-black/45">{clock(i)}{b.from === 'user' && <Icon name="CheckCheck" size={12} color="#53bdeb" />}</span>
        </div>
        {b.buttons?.map((o) => (
          <button key={o} className="mt-[3px] flex w-full items-center justify-center gap-1 rounded-lg bg-white py-1.5 text-center text-[12.5px] font-medium text-[#027eb5] shadow-[0_1px_.5px_rgba(0,0,0,.18)] disabled:opacity-55" disabled={!canReply} onClick={() => tap(o)} data-testid="reply-button">{!/^[↗📍]/u.test(o) && <Icon name="Reply" size={12} />}{o}</button>
        ))}
      </div>
    </div>
  ));
  const waFooter = (
    <div className="flex shrink-0 items-center gap-1.5 bg-[#efe7dd] px-1.5 pt-1 pb-1">
      <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full bg-white py-1 pr-2 pl-2.5 shadow-sm">
        <Icon name="Smile" size={16} className="shrink-0 text-black/45" />
        {input('min-w-0 flex-1 bg-transparent px-1 py-0.5 text-[13px] text-black outline-none placeholder:text-black/40')}
        {media.filter(([m]) => m !== 'audio').map(([m, icon, tip]) => <button key={m} className="shrink-0 text-black/45 hover:text-[#075e54] disabled:opacity-40" disabled={!canReply} onClick={() => send(`[${m}]`)} data-tip={tip} aria-label={tip}><Icon name={icon} size={16} /></button>)}
      </div>
      <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#00a884] disabled:opacity-50" disabled={!canReply} onClick={() => (text.trim() ? send(text) : send('[audio]'))} aria-label={text.trim() ? t('Send') : t('Send a voice note')} data-tip={text.trim() ? undefined : t('Send a voice note')} data-testid="phone-send"><Icon name={text.trim() ? 'SendHorizontal' : 'Mic'} size={15} color="#fff" /></button>
    </div>
  );

  const webChat = chat.map(([b, i]) => b.from === 'sys' ? quiet(b, i, 'text-mute') : (
    <div key={i} className={`my-1.5 flex items-end gap-1.5 ${b.from === 'user' ? 'justify-end' : ''}`} data-testid={`bubble-${b.from}`}>
      {b.from === 'bot' && <span className="mb-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-hover"><Icon name="Bot" size={12} color="#119656" /></span>}
      <div className="max-w-[82%]">
        <div className={`cursor-pointer px-3 py-1.5 text-[12.5px] leading-snug break-words whitespace-pre-wrap ${b.from === 'user' ? 'rounded-2xl rounded-br-md bg-brand text-white' : 'rounded-2xl rounded-bl-md bg-[#f0f3f1] text-ink'}`} onClick={() => b.nodeId && select(b.nodeId, true)} dangerouslySetInnerHTML={{ __html: rich(b.text) }} />
        {b.buttons && <div className="mt-1.5 flex flex-wrap gap-1">{b.buttons.map((o) => <button key={o} className="rounded-full border border-brand bg-white px-2.5 py-1 text-[12px] font-medium text-brand hover:bg-hover disabled:opacity-50" disabled={!canReply} onClick={() => tap(o)} data-testid="reply-button">{o}</button>)}</div>}
      </div>
    </div>
  ));
  const webFooter = (
    <div className="mx-2.5 mb-1.5 flex shrink-0 items-center gap-1 rounded-full border border-line bg-white py-1 pr-1 pl-3 focus-within:border-brand">
      {input('min-w-0 flex-1 bg-transparent py-0.5 text-[13px] outline-none placeholder:text-mute')}
      <button className="shrink-0 p-1 text-mute hover:text-brand disabled:opacity-40" disabled={!canReply} onClick={() => send('[image]')} data-tip={t('Attach a file')} aria-label={t('Attach a file')}><Icon name="Paperclip" size={15} /></button>
      <button className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand disabled:opacity-40" disabled={!canReply || !text.trim()} onClick={() => send(text)} aria-label={t('Send')} data-testid="phone-send"><Icon name="ArrowUp" size={14} color="#fff" /></button>
    </div>
  );
  const ended = !sim.at && <div className={`mx-auto mt-2 w-fit rounded-md px-2 py-0.5 text-[10px] ${skin === 'wa' ? 'bg-white/90 text-black/55 shadow-sm' : 'bg-page text-mute'}`}>{t('The flow has ended here')}</div>;

  /* ---------- a short running log beside the chat: one line per thing the flow did ---------- */
  const title = (id?: string | null) => { const n = nodeOf(flow, id || null); return n ? DEFS[n.type].title : ''; };
  const line = (b: Bubble) => (b.from === 'bot' ? { icon: 'ArrowUpRight', c: '#119656', t: t('Sent') } : b.from === 'user' ? { icon: 'ArrowDownLeft', c: '#2563eb', t: t('Reply') } : b.warn ? { icon: 'TriangleAlert', c: '#d97706', t: '' } : { icon: 'Dot', c: '#6b7280', t: '' });
  const results = Object.entries(sim.results || {});
  const logs = (
    <div className="flex h-full w-[250px] shrink-0 flex-col border-l border-line bg-white" data-testid="logs">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <Icon name="ScrollText" size={14} />
        <div className="flex-1 text-[13px] font-semibold">{t('Logs')}</div>
        <button className="ib" onClick={() => setShowLogs(false)} aria-label={t('Hide logs')}><Icon name="X" size={14} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 py-2">
        {sim.bubbles.map((b, i) => {
          const k = line(b);
          const step = b.nodeId && nodeOf(flow, b.nodeId) ? b.nodeId : null;
          return (
            <button key={i} disabled={!step} className={`mb-0.5 flex w-full items-start gap-1.5 rounded-md px-1.5 py-1 text-left text-[11.5px] leading-snug ${step ? 'hover:bg-hover' : ''}`} onClick={() => step && select(step, true)} data-tip={step ? `${title(step)} #${step}` : undefined} data-testid="log-row">
              <Icon name={k.icon} size={12} color={k.c} className="mt-0.5 shrink-0" />
              <span className={`line-clamp-2 min-w-0 break-words ${b.warn ? 'text-amber' : b.from === 'sys' ? 'text-mute' : 'text-ink/90'}`}>{k.t && <b style={{ color: k.c }}>{k.t}: </b>}{b.text}</span>
            </button>
          );
        })}
        <div className="mt-1 flex items-center gap-1.5 px-1.5 py-1 text-[11.5px] font-medium"><span className={`h-1.5 w-1.5 rounded-full ${sim.at ? 'bg-amber' : 'bg-mute'}`} />{sim.at ? t('Waiting for a reply at {{title}}', { title: title(sim.at) }) : t('Flow ended')}</div>
        <div ref={logEnd} />
      </div>
      {results.length > 0 && (
        <div className="max-h-[32%] shrink-0 overflow-auto border-t border-line px-3 py-2" data-testid="log-vars">
          <div className="mb-1 text-[10.5px] font-semibold tracking-wider text-mute uppercase">{t('Saved so far')}</div>
          {results.map(([k, v]: [string, any]) => <div key={k} className="flex gap-2 py-0.5 text-[11.5px]"><span className="shrink-0 font-mono text-brand">{k}</span><span className="min-w-0 flex-1 truncate text-right">{String(v.value) || t('(empty)')}{v.category && v.category !== 'Other' ? <span className="text-mute"> · {v.category}</span> : null}</span></div>)}
        </div>
      )}
    </div>
  );

  return (
    <>
      {showLogs && logs}
      <div className="flex h-full w-[360px] shrink-0 flex-col border-l border-line bg-white" data-testid="phone">
        <div className="flex items-center gap-1.5 border-b border-line px-3 py-2">
          <Icon name="Play" size={14} />
          <div className="min-w-0 flex-1 text-[13px] font-semibold">{onWhatsApp ? t('On my WhatsApp') : t('Trying this draft')} <span className="font-normal text-mute">{onWhatsApp ? t('· simulated phone') : t('· nothing reaches real contacts')}</span></div>
          <button className={`ib !w-auto gap-1 px-1.5 text-[12px] ${showLogs ? '!bg-hover !text-brand' : ''}`} onClick={() => setShowLogs(!showLogs)} aria-pressed={showLogs} data-tip={showLogs ? undefined : t('See everything the flow does at each step')} data-testid="logs-toggle"><Icon name="ScrollText" size={13} />{showLogs ? t('Hide details') : t('Show details')}</button>
          <button className="ib !w-auto gap-1 px-1.5 text-[12px]" onClick={() => restart()} data-testid="phone-restart"><Icon name="RotateCcw" size={13} />{t('Start again')}</button>
          {onClose && <button className="ib" onClick={onClose} aria-label={t('Finish trying')} data-testid="phone-close"><Icon name="X" size={14} /></button>}
        </div>
        {onWhatsApp && <div className="border-b border-line bg-hover px-3 py-1.5 text-[11.5px] text-ink/80">{t('The editor follows along: the step the conversation is at is highlighted on the canvas.')}</div>}
        <PreviewAs className="border-b border-line px-3 py-1.5" />
        <div className="flex items-center gap-2 border-b border-line px-3 py-1.5"><span className="shrink-0 text-[11.5px] text-mute">{t('Show it on')}</span><Tabs value={skin} onChange={setSkin} testid="skin" options={[['wa', 'MessageCircle', t('WhatsApp')], ['web', 'Globe', t('Web chat')]]} /></div>
        {hasWebhook && (
          <label className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-[11.5px] text-mute">{t('Webhook steps')}
            <select className="fld !w-auto flex-1 !py-1 text-[12px]" value={webhook} onChange={(e) => { const m = e.target.value as WebhookMode; setWebhook(m); restart(m); }} data-testid="webhook-mode">
              <option value="real">{t('Use the real call')}</option><option value="ok">{t('Pretend it worked')}</option><option value="fail">{t('Pretend it failed')}</option>
            </select>
          </label>
        )}
        {stale && (
          <button className="bg-amber/10 px-3 py-1.5 text-left text-[12px] text-[#92400e]" onClick={() => restart()} data-testid="phone-stale">
            {t('The draft changed. Start again to try the latest.')}
          </button>
        )}
        <div className="min-h-0 flex-1 bg-[#e9ece8] p-3" data-testid="live">
          {skin === 'wa'
            ? <PhoneSkin name={name} footer={waFooter}>{waChat}{ended}<div ref={end} /></PhoneSkin>
            : <WebSkin name={name} footer={webFooter}>{webChat}{ended}<div ref={end} /></WebSkin>}
        </div>
        {timed && waiting && (
          <button className="btn-quiet m-2" onClick={() => setSim(stepSim(flow, sim, assets))} data-testid="jump-ahead"><Icon name="FastForward" size={14} />{t('Jump ahead {{duration}}', { duration: waitLength(waiting.config) })}</button>
        )}
        {!timed && waiting?.config.timeoutOn && (
          <button className="border-t border-line px-3 py-1.5 text-left text-[12px] text-brand hover:bg-hover" onClick={() => setSim(stepSim(flow, sim, assets, '', true))}>
            {t('Jump ahead: no reply for {{timeout}}', { timeout: waiting.config.timeout })}
          </button>
        )}
      </div>
    </>
  );
}
