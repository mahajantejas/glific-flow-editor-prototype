// The top-bar part of the publish journey: the save state beside the flow name, the four controls (Preview draft,
// Version history, Publish, Review), and the bars and notices around the canvas.
import { useEffect, useState } from 'react';
import { t } from 'i18next';
import { Icon, Pop } from '../../../components/UI/UI';
import { proposalCount } from '../../../common/Publish';
import { openReview, previewDraft } from '../../../services/Journey';
import { useStore } from '../../../store/FlowStore';
import { ago, useJourney } from './useJourney';

/** Beside the flow name: when the draft was last edited, or that it has not changed since its last numbered version. */
export function SaveState() {
  const { fs, pub } = useJourney();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(i); }, []);
  const unchanged = fs.draft.baseVersion != null && fs.draft.changesSinceBase === 0;
  return <span className="shrink-0 text-[12px] text-mute" data-testid="save-state">{unchanged ? t('No changes since version {{n}}', { n: fs.draft.baseVersion }) : t('edited {{when}}', { when: ago(pub.savedAt) })}</span>;
}

/** Preview draft, Version history, Publish, Review: always these four, in this order, with these labels. */
export function ActionBar() {
  const { summary } = useJourney();
  const side = useStore((s) => s.side);
  const tryRun = useStore((s) => s.tryRun);
  const set = useStore((s) => s.set);
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Publish journey')} data-testid="action-bar">
      <button className="btn-quiet" onClick={previewDraft} aria-pressed={tryRun?.kind === 'draft'} data-testid="preview-btn"><Icon name="Play" size={14} />{t('Preview draft')}</button>
      <button className="btn-quiet !font-medium" onClick={() => set({ side: side === 'versions' ? null : 'versions' })} aria-expanded={side === 'versions'} aria-label={t('Version history: {{summary}}', { summary })} data-testid="versions-btn"><Icon name="History" size={14} /><span data-testid="summary">{summary}</span></button>
      <button className="btn-quiet" onClick={() => (side === 'publish' ? set({ side: null }) : openReview('publish'))} aria-expanded={side === 'publish'} style={side === 'publish' ? { background: '#edf6f2', borderColor: '#119656' } : undefined} data-testid="publish-btn">{t('Publish')}</button>
      <button className="btn-main" onClick={() => openReview('top')} data-testid="review-btn">{t('Review')}</button>
    </div>
  );
}

/** Shown above the canvas while a numbered version is on screen instead of the draft. */
export function ViewingBar() {
  const pub = useStore((s) => s.pub);
  const view = useStore((s) => s.view);
  if (pub.viewing == null) return null;
  const what = pub.viewing === pub.liveVersion?.number ? t('the live version') : pub.viewing === pub.testVersion?.number ? t('the test version') : t('an earlier version');
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#f0cf9a] bg-[#fdf3e3] px-3 py-1.5 text-[13px] text-[#92400e]" role="status" data-testid="viewing-bar">
      <Icon name="Eye" size={15} /><span className="font-medium">{t('You are viewing version {{n}}, {{what}}. It cannot be changed.', { n: pub.viewing, what })}</span><span className="flex-1" />
      <button className="btn-quiet !min-h-11" onClick={() => view(null)} data-testid="back-to-draft"><Icon name="Pencil" size={13} />{t('Back to draft')}</button>
    </div>
  );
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
      {!list.length && <div className="px-1 pb-1 text-[12.5px] text-mute">{t('Nothing yet. Template decisions and changes to live flows show up here.')}</div>}
      <div className="max-h-80 overflow-auto" data-testid="notification-list">
        {list.map((n) => <div key={n.id} className="border-t border-line px-1 py-2 text-[12.5px] first:border-0"><div>{n.text}</div><div className="text-[11px] text-mute">{ago(n.at)}</div></div>)}
      </div>
    </Pop>
  );
}
