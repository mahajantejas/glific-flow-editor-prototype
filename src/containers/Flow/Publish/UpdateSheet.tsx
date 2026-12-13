// Changing a live flow: review and update, version history and going back, turning off, discarding a draft, deleting.
import { useMemo, useState } from 'react';
import { t } from 'i18next';
import { Dialog, Icon } from '../../../components/UI/UI';
import { blockersOf, changeSummary, diffFlows, keywordsOf, proposalCount, removedKeywords, wordingOnly, type Change } from '../../../common/Publish';
import { makeLive } from '../../../services/FlowSync';
import { useStore } from '../../../store/FlowStore';
import { ago, useJourney } from './useJourney';

function ChangeLine({ c }: { c: Change }) {
  const [open, setOpen] = useState(false);
  const icon = { added: 'Plus', removed: 'Minus', reworded: 'PenLine', changed: 'Settings2', rerouted: 'Split', keywords: 'Key', translations: 'Languages', name: 'Type' }[c.kind];
  return (
    <li className="border-b border-line last:border-0" data-testid={`change-${c.kind}`}>
      <button className="row-btn !items-center text-[13px]" onClick={() => setOpen(!open)} aria-expanded={open}><Icon name={icon} size={14} className="shrink-0 text-mute" /><span className="flex-1">{c.text}</span><Icon name={open ? 'ChevronUp' : 'ChevronDown'} size={14} className="text-mute" /></button>
      {open && (
        <div className="grid gap-2 px-2 pb-2 sm:grid-cols-2">
          <div className="rounded-lg bg-[#fdecec] p-2 text-[12.5px] whitespace-pre-wrap"><div className="mb-0.5 text-[11px] font-semibold text-[#b42318]">{t('Before (live now)')}</div>{c.before}</div>
          <div className="rounded-lg bg-[#e3f3ea] p-2 text-[12.5px] whitespace-pre-wrap"><div className="mb-0.5 text-[11px] font-semibold text-[#0b5c34]">{t('After (your draft)')}</div>{c.after}</div>
        </div>
      )}
    </li>
  );
}

export function UpdateSheet({ onClose }: { onClose: () => void }) {
  const { readiness, pub, flow, fs } = useJourney();
  const { notify, set } = useStore.getState();
  const live = pub.liveVersion!.definition;
  const changes = useMemo(() => diffFlows(live, flow), [live, flow]);
  const [note, setNote] = useState(() => changeSummary(changes));
  const [mid, setMid] = useState<'finish' | 'move'>('finish');
  const [busy, setBusy] = useState(false);
  const ran = pub.scenarios.filter((s) => s.result !== 'not_run');
  const failing = ran.filter((s) => s.result === 'fail').length;
  const gone = removedKeywords(live, flow);
  const short = wordingOnly(changes) && !failing; // only wording changed and nothing that was checked broke: nothing more to decide
  const blocked = blockersOf(readiness).length ? t('Fix what is under ‘Must fix’ first.') : proposalCount(flow) ? t('Apply or discard the proposed changes on the canvas first.') : !changes.length ? t('The draft is the same as the live flow.') : '';
  const update = async () => {
    setBusy(true);
    // TODO(engineering): pass `mid` on. Today the prototype only records the choice in the version note.
    await makeLive(`${note || changeSummary(changes)}${mid === 'move' ? ` · ${t('people mid-flow moved to this version')}` : ''}`);
    const now = useStore.getState();
    notify(t('{{flow}} is now on version {{n}}. Other editors have been told.', { flow: flow.name, n: now.pub.liveVersion!.number }));
    set({ sheet: null, side: 'readiness' });
  };
  return (
    <Dialog open onClose={onClose} wide title={t('Review and update')}
      footer={<>{blocked && <span className="mr-auto text-[12.5px] text-[#b42318]">{blocked}</span>}<button className="btn-quiet" onClick={onClose}>{t('Not yet')}</button><button className="btn-main" disabled={!!blocked || busy} onClick={update} data-testid="update-confirm">{t('Update live flow')}</button></>}>
      <section className="mb-4" data-testid="what-changed">
        <h3 className="mb-1.5 text-[14px] font-semibold">{t('What changed')}</h3>
        {changes.length ? <ul className="card">{changes.map((c, i) => <ChangeLine key={i} c={c} />)}</ul> : <p className="text-[13px] text-mute">{t('Nothing yet. The draft is the same as the live flow.')}</p>}
        {short && <p className="hlp">{t('Only wording changed, so there is nothing else to decide.')}</p>}
      </section>
      {!short && (
        <>
          <section className="mb-4" data-testid="who-affected">
            <h3 className="mb-1.5 text-[14px] font-semibold">{t('Who and what is affected')}</h3>
            <ul className="card px-3 py-2 text-[13px] leading-relaxed">
              <li>{fs.activeContacts === 1 ? t('1 person is in this flow now') : t('{{n}} people are in this flow now', { n: fs.activeContacts })}</li>
              <li>{t('Used by {{k}} keywords, {{s}} scheduled sends, {{p}} parent flows', { k: keywordsOf(live).length, s: fs.usedBy.scheduledSends, p: fs.usedBy.parentFlows })}</li>
              <li>{!ran.length ? t('No scenarios have been run on this draft') : failing ? t('{{n}} of {{m}} scenarios fail', { n: failing, m: ran.length }) : t('{{n}} of {{m}} scenarios still pass', { n: ran.length, m: ran.length })}</li>
              {gone.map((k) => <li key={k} className="font-medium text-[#92400e]" data-testid="keyword-warning">{t('The keyword “{{k}}” is removed. People who send it will no longer start this flow.', { k })}</li>)}
            </ul>
          </section>
          <fieldset className="mb-4" data-testid="mid-flow">
            <legend className="mb-1.5 text-[14px] font-semibold">{t('People in the middle of the flow')}</legend>
            <div className="flex flex-col gap-1.5" role="radiogroup">
              {([['finish', t('Let them finish the version they started')], ['move', t('Move them to the new version now')]] as const).map(([id, text]) => (
                <button key={id} role="radio" aria-checked={mid === id} className="opt-card !items-center text-[13px]" onClick={() => setMid(id)} data-testid={`mid-${id}`}><span className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${mid === id ? 'border-[#0c7742] bg-[#0c7742] shadow-[inset_0_0_0_2px_#fff]' : 'border-mute/60'}`} />{text}</button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <label className="lbl" htmlFor="update-note">{t('What is this update for? (optional)')}</label>
      <input id="update-note" className="fld" value={note} onChange={(e) => setNote(e.target.value)} data-testid="update-note" />
    </Dialog>
  );
}

/** Every version that has been live, newest first, with a way back to each. */
export function VersionsSheet({ onClose }: { onClose: () => void }) {
  const pub = useStore((s) => s.pub);
  const arg = useStore((s) => s.sheetArg);
  const { goBackTo, notify, set } = useStore.getState();
  const [asking, setAsking] = useState<number | null>(arg?.back ?? null);
  const back = (n: number, as: 'live' | 'draft') => {
    goBackTo(n, as);
    notify(as === 'live' ? t('Version {{n}} is live again. The version it replaced is still in the history.', { n }) : t('Version {{n}} is open as a draft. The live flow is not affected.', { n }));
    set({ sheet: null });
  };
  return (
    <Dialog open onClose={onClose} wide title={t('Version history')} footer={<button className="btn-quiet" onClick={onClose}>{t('Close')}</button>}>
      {!pub.versions.length && <p className="text-[13px] text-mute">{t('This flow has not been live yet. Its first version is made when it goes live.')}</p>}
      <ul className="flex flex-col gap-2" data-testid="versions">
        {pub.versions.map((v) => {
          const isLive = pub.status !== 'not_live' && v.number === pub.liveVersion?.number;
          return (
            <li key={v.number} className="card p-3" data-testid={`version-${v.number}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold">{t('Version {{n}}', { n: v.number })}</span>
                {isLive && <span className="pill sm solid">{t('Live')}</span>}
                <span className="flex-1 text-[12.5px] text-mute">{v.author} · {ago(v.at)}</span>
                {!isLive && asking !== v.number && <button className="btn-quiet !min-h-9" onClick={() => setAsking(v.number)} data-testid={`back-${v.number}`}>{t('Go back to version {{n}}', { n: v.number })}</button>}
              </div>
              {v.note && <p className="mt-1 text-[13px]">{v.note}</p>}
              <p className="mt-0.5 text-[12px] text-mute">{t('{{steps}} steps · tried on {{n}} of {{m}} paths before it went live', { steps: v.definition.nodes.length, n: v.evidence.pathsTried, m: v.evidence.pathsTotal })}</p>
              {asking === v.number && (
                <div className="mt-2 rounded-xl bg-page p-2.5" role="group" aria-label={t('Go back to version {{n}}', { n: v.number })} data-testid="back-question">
                  <p className="mb-2 text-[13px] font-medium">{t('How do you want to go back to version {{n}}?', { n: v.number })}</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button className="btn-main" onClick={() => back(v.number, 'live')} data-testid="back-live">{t('Make version {{n}} live now', { n: v.number })}</button>
                    <button className="btn-quiet" onClick={() => back(v.number, 'draft')} data-testid="back-draft">{t('Open version {{n}} as a draft', { n: v.number })}</button>
                    <button className="btn-plain" onClick={() => setAsking(null)}>{t('Cancel')}</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

/** What depends on the flow, and how many people are in it, shown before it is turned off or deleted. */
function Depends() {
  const { fs, flow } = useJourney();
  const kws = keywordsOf(fs.liveVersion?.definition ?? flow);
  return (
    <ul className="card mb-2 px-3 py-2 text-[13px] leading-relaxed" data-testid="depends-list">
      <li>{fs.activeContacts === 1 ? t('1 person is in the middle of it') : t('{{n}} people are in the middle of it', { n: fs.activeContacts })}</li>
      <li>{kws.length ? t('Keywords that start it: {{list}}', { list: kws.join(', ') }) : t('No keyword starts it')}</li>
      <li>{fs.usedBy.scheduledSends === 1 ? t('1 scheduled send uses it') : t('{{n}} scheduled sends use it', { n: fs.usedBy.scheduledSends })}</li>
      <li>{fs.usedBy.parentFlows === 1 ? t('1 other flow starts it') : t('{{n}} other flows start it', { n: fs.usedBy.parentFlows })}</li>
    </ul>
  );
}

export function TurnOffSheet({ onClose }: { onClose: () => void }) {
  const arg = useStore((s) => s.sheetArg);
  const name = useStore((s) => s.flow.name);
  const { setPub, notify } = useStore.getState();
  const on = !!arg?.on;
  const go = () => { setPub({ status: on ? 'live' : 'off' }); notify(on ? t('{{flow}} is live again.', { flow: name }) : t('{{flow}} is turned off.', { flow: name })); onClose(); };
  return (
    <Dialog open onClose={onClose} title={on ? t('Turn {{flow}} on?', { flow: name }) : t('Turn {{flow}} off?', { flow: name })} footer={<><button className="btn-quiet" onClick={onClose}>{t('Not yet')}</button><button className={`btn-main ${on ? '' : 'warn'}`} onClick={go} data-testid="turn-confirm">{on ? t('Turn on') : t('Turn off')}</button></>}>
      <p className="mb-2 text-[13px]">{on ? t('People will be able to start it again, the same way as before:') : t('Nobody will be able to start it, and it stops for the people in it. This is what depends on it:')}</p>
      <Depends />
      {!on && <p className="hlp">{t('Nothing is deleted. Turn it on again at any time.')}</p>}
    </Dialog>
  );
}

export function DeleteSheet({ onClose }: { onClose: () => void }) {
  const name = useStore((s) => s.flow.name);
  const status = useStore((s) => s.pub.status);
  const { notify, set } = useStore.getState();
  const [typed, setTyped] = useState('');
  const live = status === 'live' || status === 'waiting';
  return (
    <Dialog open onClose={onClose} title={t('Delete {{flow}}?', { flow: name })} footer={<><button className="btn-quiet" onClick={onClose}>{t('Keep it')}</button><button className="btn-main warn" disabled={live || typed.trim().toLowerCase() !== name.toLowerCase()} onClick={() => { notify(t('In the real product {{flow}} would now be deleted. The prototype keeps it.', { flow: name })); set({ sheet: null, page: 'flows' }); }} data-testid="delete-confirm">{t('Delete flow')}</button></>}>
      <p className="mb-2 text-[13px]">{t('This is what depends on it:')}</p>
      <Depends />
      {live ? <p className="rounded-xl bg-[#fdf3e3] px-3 py-2 text-[13px] text-[#92400e]" role="alert" data-testid="delete-live">{t('A live flow cannot be deleted. Turn it off first.')}</p> : (
        <><label className="lbl" htmlFor="del-name">{t('Type the name of the flow to confirm')}</label><input id="del-name" className="fld" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={name} /></>
      )}
    </Dialog>
  );
}

export function DiscardSheet({ onClose }: { onClose: () => void }) {
  const arg = useStore((s) => s.sheetArg);
  const { discardDraft } = useStore.getState();
  const n = arg?.lost ?? 0;
  return (
    <Dialog open onClose={onClose} title={t('Discard this draft?')} footer={<><button className="btn-quiet" onClick={onClose}>{t('Keep the draft')}</button><button className="btn-main warn" onClick={() => { discardDraft(); onClose(); }} data-testid="discard-confirm">{t('Discard draft')}</button></>}>
      <p className="text-[13px]" data-testid="discard-count">{n === 0 ? t('The draft is the same as the live flow, so nothing is lost.') : n === 1 ? t('1 change will be lost. The live flow is not affected.') : t('{{n}} changes will be lost. The live flow is not affected.', { n })}</p>
    </Dialog>
  );
}
