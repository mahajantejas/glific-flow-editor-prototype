// The flows list. Each row says where the flow is with the same pill text as the editor, and who last touched it.
import { useEffect, useState } from 'react';
import { t } from 'i18next';
import type { FlowRow } from '../../api';
import { Icon } from '../../components/UI/UI';
import { keywordsOf, type Stage } from '../../common/Publish';
import { Pill } from '../Flow/Publish/StatusBar';
import { ago, useJourney } from '../Flow/Publish/useJourney';
import { flowRows, openSample, openShelved, shelved, shelvedNames } from '../../services/Journey';
import { readinessFrom, stageFrom, useStore } from '../../store/FlowStore';

type Line = { name: string; keywords: string[]; tone: Stage['tone']; pill: string; live: boolean; by: string; when: string; open: () => void };

/** The pill of a flow that is only listed, from the little the list knows about it. */
function listed(r: FlowRow): Pick<Line, 'tone' | 'pill'> {
  if (r.status === 'off') return { tone: 'grey', pill: t('Turned off') };
  if (r.status === 'waiting') return { tone: 'amber', pill: t('Waiting for WhatsApp') };
  if (r.status === 'live') return r.hasDraft ? { tone: 'amber', pill: t('Live · changes not live yet') } : { tone: 'solid', pill: t('Live') };
  return r.toFix ? { tone: 'red', pill: t('Not live yet · {{n}} to fix', { n: r.toFix }) } : { tone: 'green', pill: t('Not live yet · ready to try') };
}

export function FlowList() {
  const { stage, pub, flow } = useJourney();
  const { set, notify } = useStore.getState();
  const [rows, setRows] = useState<FlowRow[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => { void flowRows().then(setRows); }, [flow.name]);
  const base = useStore.getState();
  const kept: Line[] = shelvedNames().filter((n) => n !== flow.name).map((name) => {
    const k = shelved(name)!;
    const s = { ...base, flow: k.flow, pub: k.pub, editing: null };
    const st = stageFrom(s, readinessFrom(s));
    return { name, keywords: keywordsOf(k.flow), tone: st.tone, pill: st.pill, live: k.pub.status === 'live' || k.pub.status === 'waiting', by: k.pub.lastEditedBy, when: ago(k.pub.lastEditedAt), open: () => void openShelved(name) };
  });
  const lines: Line[] = [
    { name: flow.name, keywords: keywordsOf(flow), tone: stage.tone, pill: stage.pill, live: pub.status === 'live' || pub.status === 'waiting', by: pub.lastEditedBy, when: ago(pub.lastEditedAt), open: () => set({ page: 'editor' }) },
    ...kept,
    ...rows.filter((r) => !kept.some((k) => k.name === r.name)).map((r) => ({ name: r.name, keywords: r.keywords, ...listed(r), live: r.status === 'live' || r.status === 'waiting', by: r.lastEditedBy, when: r.lastEditedAt, open: () => (r.sample ? void openSample(r.sample) : notify(t('{{flow}} is only listed in this prototype. Open Enrolment, Registration or the feedback survey.', { flow: r.name }))) })),
  ];
  const liveOnes = lines.filter((l) => picked.includes(l.name) && l.live);
  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  return (
    <div className="min-h-0 flex-1 overflow-auto bg-page p-5" data-testid="flow-list">
      <div className="mx-auto max-w-[920px]">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="flex-1 text-[22px] font-semibold">{t('Flows')}</h1>
          {picked.length > 0 && (
            <button className="btn-quiet" disabled={liveOnes.length > 0} onClick={() => { notify(picked.length === 1 ? t('In the real product 1 flow would now be deleted. The prototype keeps it.') : t('In the real product {{n}} flows would now be deleted. The prototype keeps them.', { n: picked.length })); setPicked([]); }} data-testid="bulk-delete"><Icon name="Trash2" size={14} />{picked.length === 1 ? t('Delete 1 flow') : t('Delete {{n}} flows', { n: picked.length })}</button>
          )}
          <button className="btn-main" onClick={() => void openSample('empty')} data-testid="new-flow"><Icon name="Plus" size={15} color="#fff" />{t('New flow')}</button>
        </div>
        {liveOnes.length > 0 && <p className="mb-2 rounded-xl bg-[#fdf3e3] px-3 py-2 text-[13px] text-[#92400e]" role="alert" data-testid="bulk-blocked">{t('{{flow}} is live, so it cannot be deleted here. Turn it off first, or untick it.', { flow: liveOnes.map((l) => l.name).join(', ') })}</p>}
        <ul className="card">
          {lines.map((l) => (
            <li key={l.name} className="flex items-center gap-3 border-b border-line px-3 last:border-0" data-testid="flow-row">
              <input type="checkbox" className="h-4 w-4 accent-[#0c7742]" checked={picked.includes(l.name)} onChange={() => toggle(l.name)} aria-label={t('Select {{flow}}', { flow: l.name })} />
              <button className="flex min-h-[60px] min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-left" onClick={l.open} data-testid={`open-${l.name}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14.5px] font-semibold">{l.name}</span>
                  <span className="block truncate text-[12px] text-mute">{l.keywords.length ? t('Keywords: {{keywords}}', { keywords: l.keywords.join(', ') }) : t('No keyword')}</span>
                </span>
                <span data-testid="row-pill"><Pill tone={l.tone} text={l.pill} /></span>
                <span className="w-[210px] text-right text-[12px] text-mute" data-testid="row-edited">{t('Last edited by {{name}}, {{time}}', { name: l.by, time: l.when })}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
