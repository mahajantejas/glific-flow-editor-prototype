// Version history: which version is in which state, and every change made to the draft (there is no separate draft history).
// Live is pinned first, then the test version, then the draft,
// then earlier versions, newest first. It sits beside the canvas so a version can be viewed while the list stays open.
import { useState } from 'react';
import { t } from 'i18next';
import { testLinkFor } from '../../../api';
import { Icon } from '../../../components/UI/UI';
import type { Version } from '../../../common/Publish';
import { goBackTo, openVersionAsDraft } from '../../../services/Journey';
import { useStore } from '../../../store/FlowStore';
import { RevisionList } from '../FlowPanels/FlowPanels';
import { ago, stamp, useJourney } from './useJourney';

const CARD = 'rounded-xl border border-[#c9d3cc] bg-white p-3.5 shadow-[0_1px_3px_rgba(7,63,36,0.08)]';
const ON_CANVAS = '!border-[#0c7742] shadow-[inset_0_0_0_1px_#0c7742,0_1px_3px_rgba(7,63,36,0.08)]';
const Heading = ({ children }: { children: React.ReactNode }) => <h3 className="mt-1 px-0.5 text-[11.5px] font-semibold tracking-wide text-[#4b5a52] uppercase first:mt-0">{children}</h3>;
const Pin = ({ icon, text, tone }: { icon: string; text: string; tone: 'solid' | 'green' | 'grey' | 'amber' }) => <span className={`pill sm ${tone}`}><Icon name={icon} size={12} />{text}</span>;

export function VersionHistory() {
  const { fs, pub, summary } = useJourney();
  const { set, view } = useStore.getState();
  const [asking, setAsking] = useState<{ n: number; what: 'back' | 'draft' } | null>(null);
  const [copied, setCopied] = useState(false);
  const revCount = useStore((s) => s.revisions.length);
  const live = fs.liveVersion;
  const test = fs.testVersion;
  const earlier = fs.versions.filter((v) => v.number !== live?.number && v.number !== test?.number).sort((a, b) => b.number - a.number);
  const changes = fs.draft.changesSinceBase;
  const sheet = (id: 'share' | 'publish_live', arg: any = null) => { view(null); set({ sheet: id, sheetArg: arg }); };
  const viewBtn = (v: Version) => (pub.viewing === v.number
    ? <button className="btn-quiet" onClick={() => view(null)} data-testid={`unview-${v.number}`}><Icon name="Pencil" size={13} />{t('Back to draft')}</button>
    : <button className="btn-quiet" onClick={() => view(v.number)} data-testid={`view-${v.number}`}><Icon name="Eye" size={13} />{t('View')}</button>);
  const row = (v: Version, pin: React.ReactNode, when: string, actions: React.ReactNode, extra?: React.ReactNode) => (
    <li key={v.number} className={`${CARD} ${pub.viewing === v.number ? ON_CANVAS : ''}`} data-testid={`version-${v.number}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-[15px] font-semibold">{t('Version {{n}}', { n: v.number })}</span>{pin}
        {pub.viewing === v.number && <span className="text-[12px] font-medium text-[#0b5c34]">{t('On the canvas now')}</span>}
      </div>
      <p className="mt-1.5 text-[12.5px] text-ink/80" data-testid="version-when">{when} · {t('by {{name}}', { name: v.createdBy })}</p>
      {v.note && <p className="mt-0.5 text-[13px]">“{v.note}”</p>}
      {extra}
      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">{actions}</div>
      {asking?.n === v.number && (
        <div className="mt-2 rounded-xl bg-page p-2.5" role="group" data-testid="version-question">
          <p className="mb-2 text-[13px] font-medium">{asking.what === 'back' ? t('Publish version {{n}} as the live version now?', { n: v.number }) : changes === 1 ? t('Your draft has 1 change. Opening version {{n}} as the draft replaces it.', { n: v.number }) : t('Your draft has {{c}} changes. Opening version {{n}} as the draft replaces them.', { c: changes, n: v.number })}</p>
          <div className="flex flex-wrap gap-1.5">
            {asking.what === 'back'
              ? <button className="btn-main" onClick={() => { setAsking(null); void goBackTo(v.number); }} data-testid="back-confirm">{t('Go back to version {{n}}', { n: v.number })}</button>
              : <button className="btn-main" onClick={() => { setAsking(null); openVersionAsDraft(v.number); }} data-testid="open-draft-confirm">{t('Open as draft')}</button>}
            <button className="btn-plain" onClick={() => setAsking(null)}>{t('Cancel')}</button>
          </div>
        </div>
      )}
    </li>
  );
  return (
    <aside className="flex h-full w-[380px] shrink-0 flex-col border-l border-line bg-[#eef2ec]" aria-label={t('Version history')} data-testid="version-history">
      <div className="flex items-start gap-2 border-b border-line bg-white px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{t('Version history')}</h2>
          <div className="mt-0.5 text-[12px] leading-snug text-mute" data-testid="history-summary">{fs.name} · {summary}</div>
        </div>
        <button className="ib !h-11 !w-11" onClick={() => { view(null); set({ side: null }); }} aria-label={t('Close Version history')}><Icon name="X" size={16} /></button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto p-3" data-testid="versions">
        {(live || test) && <Heading>{t('Published')}</Heading>}
        <ul className="contents">
        {live && row(live, <Pin icon="Radio" text={t('Live')} tone="solid" />, t('published {{when}}', { when: stamp(live.madeLiveAt!) }), <>
          {viewBtn(live)}
          <button className="btn-quiet" onClick={() => sheet('share')} data-testid="row-share"><Icon name="Share2" size={13} />{t('Share')}</button>
        </>, <p className="mt-0.5 text-[12px] text-mute">{pub.activeContacts === 1 ? t('1 person is in it now') : t('{{n}} people are in it now', { n: pub.activeContacts })}</p>)}
        {test && row(test, <Pin icon="FlaskConical" text={t('Test version')} tone="green" />, t('published {{when}}', { when: stamp(test.createdAt) }), <>
          {viewBtn(test)}
          <button className="btn-quiet" disabled={!fs.testLinkEnabled} onClick={() => { navigator.clipboard?.writeText(testLinkFor(fs.channel, fs.testKeyword!)).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1600); }} data-testid="copy-test-link"><Icon name={copied ? 'Check' : 'Link'} size={13} />{copied ? t('Copied') : t('Copy test link')}</button>
          <button className="btn-main" onClick={() => sheet('publish_live', { source: 'test' })} data-testid="row-publish-live">{t('Publish as live version')}</button>
        </>, <p className="mt-0.5 text-[12px] text-mute" data-testid="row-test-link">{fs.testLinkEnabled ? t('Test link on · keyword {{kw}}', { kw: fs.testKeyword }) : t('Test link off · keyword {{kw}} does not respond', { kw: fs.testKeyword })}</p>)}
        </ul>
        <Heading>{t('Being edited')}</Heading>
        <div className={`${CARD} ${pub.viewing == null ? ON_CANVAS : ''}`} data-testid="version-draft">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-[15px] font-semibold">{t('Draft')}</span><Pin icon="Pencil" text={t('Only you')} tone="grey" />{pub.viewing == null && <span className="text-[12px] font-medium text-[#0b5c34]">{t('On the canvas now')}</span>}</div>
          <p className="mt-1.5 text-[12.5px] text-ink/80" data-testid="draft-line">
            {fs.draft.baseVersion == null ? t('Not published yet') : changes === 0 ? t('No changes since version {{n}}', { n: fs.draft.baseVersion }) : changes === 1 ? t('1 change since version {{n}}', { n: fs.draft.baseVersion }) : t('{{c}} changes since version {{n}}', { c: changes, n: fs.draft.baseVersion })} · {t('edited {{when}}', { when: ago(pub.savedAt) })}
          </p>
          <p className="mt-0.5 text-[12px] text-mute">{t('Saved as you work. Only you see it, through Preview draft.')}</p>
          {pub.viewing != null && <div className="mt-3 border-t border-line pt-3"><button className="btn-quiet" onClick={() => view(null)} data-testid="draft-back"><Icon name="Pencil" size={13} />{t('Back to draft')}</button></div>}
          <details className="mt-3 border-t border-line pt-1" data-testid="draft-changes">
            <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 text-[13px] font-medium"><Icon name="History" size={14} />{t('Changes to this draft')}<span className="rounded-full bg-line/80 px-1.5 text-[11px] text-ink/70">{revCount}</span></summary>
            <p className="hlp !mt-0 mb-1">{t('Every change is saved with what changed and who made it. Restore takes the draft back to that point.')}</p>
            <RevisionList />
          </details>
        </div>
        {earlier.length > 0 && <Heading>{t('Earlier versions')}</Heading>}
        <ul className="contents">
        {earlier.map((v) => row(v, <Pin icon="Archive" text={v.madeLiveAt ? t('Earlier') : t('Earlier · never live')} tone="grey" />,
          v.madeLiveAt ? t('live {{from}} to {{to}}', { from: stamp(v.madeLiveAt), to: v.liveUntil ? stamp(v.liveUntil) : t('now') }) : t('test version, published {{when}}', { when: stamp(v.createdAt) }), <>
            {viewBtn(v)}
            <button className="btn-quiet" onClick={() => (changes > 0 ? setAsking({ n: v.number, what: 'draft' }) : openVersionAsDraft(v.number))} data-testid={`open-draft-${v.number}`}>{t('Open as draft')}</button>
            <button className="btn-quiet" onClick={() => setAsking({ n: v.number, what: 'back' })} data-testid={`back-${v.number}`}>{t('Go back to this version')}</button>
          </>))}
        </ul>
        {!fs.versions.length && <p className="px-1 text-[12.5px] text-[#4b5a52]">{t('No numbered versions yet. A version gets its number when the draft is published, as a test version or as the live version.')}</p>}
      </div>
    </aside>
  );
}
