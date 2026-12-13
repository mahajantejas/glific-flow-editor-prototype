// The top-bar part of the journey to live: the status pill, the one main button, and the bars and notices around the canvas.
import { useEffect, useState } from 'react';
import { t } from 'i18next';
import { Icon, Pop } from '../../../components/UI/UI';
import { diffFlows, proposalCount, type Stage } from '../../../common/Publish';
import { runStage } from '../../../services/Journey';
import { useStore } from '../../../store/FlowStore';
import { ago, useJourney } from './useJourney';

const TONE_ICON: Record<Stage['tone'], string> = { red: 'CircleAlert', green: 'CircleCheck', amber: 'Clock', solid: 'Radio', grey: 'CircleOff' };

/** The pill as a plain label, for lists. State is in the words and the icon, never in the colour alone. */
export const Pill = ({ tone, text }: { tone: Stage['tone']; text: string }) => <span className={`pill sm ${tone}`}><Icon name={TONE_ICON[tone]} size={13} />{text}</span>;

/** The status pill. It opens the readiness panel. */
export function StatusPill() {
  const { stage, pub } = useJourney();
  const side = useStore((s) => s.side);
  const set = useStore((s) => s.set);
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(i); }, []);
  const saved = pub.hasDraft ? t('Draft saved {{when}}', { when: ago(pub.savedAt) }) : pub.liveVersion ? t('Version {{n}}', { n: pub.liveVersion.number }) : '';
  return (
    <>
      <button className={`pill ${stage.tone}`} onClick={() => set({ side: side === 'readiness' ? null : 'readiness' })} aria-expanded={side === 'readiness'} aria-label={t('Status: {{status}}. Open the readiness panel.', { status: stage.pill })} data-testid="status">
        <Icon name={TONE_ICON[stage.tone]} size={15} />{stage.pill}
      </button>
      {stage.id !== 'blank' && <span className="shrink-0 text-[12px] text-mute" data-testid="save-indicator">{saved}</span>}
    </>
  );
}

/** The one main button, and Try beside it while there is a draft to try. */
export function MainButton() {
  const { stage, editable, flow } = useJourney();
  const set = useStore((s) => s.set);
  return (
    <>
      {editable && flow.nodes.length > 0 && stage.action !== 'try' && <button className="btn-quiet" onClick={() => set({ sheet: 'try', sheetArg: null })} data-testid="try-btn"><Icon name="Play" size={14} />{t('Try')}</button>}
      <button className={`btn-main ${stage.action === 'panel' ? 'warn' : ''}`} onClick={() => runStage(stage)} data-testid="main-btn">{stage.button}</button>
    </>
  );
}

/** The bar above the canvas that says which copy of the flow is on screen. */
export function LiveBar() {
  const { pub, fs } = useJourney();
  const { makeChanges, view, set, setPub } = useStore.getState();
  if (pub.status === 'not_live') return null;
  const live = pub.liveVersion;
  const previous = pub.versions[1];
  const bar = (tone: string, icon: string, text: string, actions: React.ReactNode) => (
    <div className={`flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1.5 text-[13px] ${tone}`} role="status" data-testid="live-bar">
      <Icon name={icon} size={15} /><span className="font-medium">{text}</span><span className="flex-1" />{actions}
    </div>
  );
  if (pub.status === 'waiting') return bar('border-[#f0cf9a] bg-[#fdf3e3] text-[#92400e]', 'Clock', t('Waiting for WhatsApp to approve a template. The flow goes live by itself when it does, and cannot be changed until then.'), <button className="btn-quiet !min-h-9" onClick={() => setPub({ status: 'not_live' })} data-testid="stop-waiting">{t('Stop waiting')}</button>);
  if (pub.status === 'off') return bar('border-[#cfd4d0] bg-[#eef0ee] text-[#4b5563]', 'CircleOff', t('This flow is turned off. Nobody can start it.'), null);
  if (!pub.hasDraft) return bar('border-[#a9d8bf] bg-[#e3f3ea] text-[#0b5c34]', 'Radio', fs.activeContacts === 1 ? t('This flow is live. 1 person is in it now.') : t('This flow is live. {{n}} people are in it now.', { n: fs.activeContacts }), <>
    {previous && <button className="btn-plain !min-h-9" onClick={() => set({ sheet: 'versions', sheetArg: { back: previous.number } })} data-testid="go-back">{t('Go back to version {{n}}', { n: previous.number })}</button>}
    <button className="btn-quiet !min-h-9" onClick={makeChanges} data-testid="make-changes"><Icon name="Pencil" size={13} />{t('Make changes')}</button>
  </>);
  const lost = live ? diffFlows(live.definition, pub.stash ?? fs.draft!.definition).length : 0;
  return bar('border-[#f0cf9a] bg-[#fdf3e3] text-[#92400e]', pub.viewing === 'live' ? 'Radio' : 'Pencil', pub.viewing === 'live' ? t('You are looking at the live version. It cannot be changed here.') : t('You are editing a draft. The live flow is not affected.'), <>
    <div className="flex rounded-full border border-[#f0cf9a] bg-white p-0.5" role="radiogroup" aria-label={t('Show the draft or the live version')}>
      {(['draft', 'live'] as const).map((v) => <button key={v} role="radio" aria-checked={pub.viewing === v} className={`min-h-9 rounded-full px-3.5 text-[12.5px] font-semibold ${pub.viewing === v ? 'bg-[#92400e] text-white' : 'text-[#92400e]'}`} onClick={() => view(v)} data-testid={`view-${v}`}>{v === 'draft' ? t('Draft') : t('Live')}</button>)}
    </div>
    <button className="btn-plain !min-h-9 !text-[#92400e]" onClick={() => set({ sheet: 'discard', sheetArg: { lost } })} data-testid="discard-draft">{t('Discard draft')}</button>
  </>);
}

/** Shown while AI changes are waiting on the canvas. Nothing has changed until they are applied. */
export function ProposalBar() {
  const n = useStore((s) => proposalCount(s.flow));
  const resolve = useStore((s) => s.resolveAi);
  const [oneByOne, setOneByOne] = useState(false);
  useEffect(() => { if (!n) setOneByOne(false); }, [n]);
  if (!n || oneByOne) return null;
  return (
    <div className="pop absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl border border-aiborder bg-white py-2 pr-2 pl-4 shadow-lg" role="status" data-testid="proposal-bar">
      <Icon name="Sparkles" size={15} color="#119656" />
      <span className="text-[13px] font-medium">{n === 1 ? t('1 change proposed. Nothing has changed yet.') : t('{{n}} changes proposed. Nothing has changed yet.', { n })}</span>
      <button className="btn-main" onClick={() => resolve('all', true)} data-testid="apply-all">{t('Apply all')}</button>
      <button className="btn-quiet" onClick={() => setOneByOne(true)} data-testid="one-by-one">{t('Review one by one')}</button>
      <button className="btn-plain" onClick={() => resolve('all', false)} data-testid="discard-all">{t('Discard')}</button>
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[4000] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite" data-testid="toasts">
      {toasts.map((n) => <div key={n.id} className="pop pointer-events-auto flex max-w-[460px] items-center gap-2 rounded-xl bg-ink px-3.5 py-2.5 text-[13px] text-white shadow-lg"><Icon name="Bell" size={14} color="#fff" />{n.text}</div>)}
    </div>
  );
}

/** The notification list behind the bell. */
export function NotificationList({ open, onClose }: { open: boolean; onClose: () => void }) {
  const list = useStore((s) => s.notifications);
  return (
    <Pop open={open} onClose={onClose} className="top-0 right-full mr-2 w-[320px]">
      <div className="mb-1 px-1 text-[13px] font-semibold">{t('Notifications')}</div>
      {!list.length && <div className="px-1 pb-1 text-[12.5px] text-mute">{t('Nothing yet. Template decisions, notes from testers and changes to live flows show up here.')}</div>}
      <div className="max-h-80 overflow-auto" data-testid="notification-list">
        {list.map((n) => <div key={n.id} className="border-t border-line px-1 py-2 text-[12.5px] first:border-0"><div>{n.text}</div><div className="text-[11px] text-mute">{ago(n.at)}</div></div>)}
      </div>
    </Pop>
  );
}
