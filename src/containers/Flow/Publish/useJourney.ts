import { useMemo } from 'react';
import { t } from 'i18next';
import { mustFixOf, summaryLine } from '../../../common/Publish';
import { checkedAt, currentFindings } from '../../../services/Journey';
import { canEdit, draftOf, flowStateFrom, useStore } from '../../../store/FlowStore';

/** The draft's findings, the flow's state and its one-line summary. Every surface of the journey reads from here; none works these out for itself. */
export function useJourney() {
  const flow = useStore((s) => s.flow);
  const pub = useStore((s) => s.pub);
  const assets = useStore((s) => s.assets);
  const liveKeywords = useStore((s) => s.liveKeywords);
  const editing = useStore((s) => s.editing);
  return useMemo(() => {
    const s = { ...useStore.getState(), flow, pub, assets, liveKeywords, editing };
    const findings = currentFindings(s);
    const fs = flowStateFrom(s);
    return { findings, mustFix: mustFixOf(findings), checkedAt: checkedAt(s), fs, summary: summaryLine(fs), editable: canEdit(s), pub, draft: draftOf(s) };
  }, [flow, pub, assets, liveKeywords, editing]);
}

/** "just now", "12 min ago", "3 h ago", then the date. */
export function ago(at: number | string, now = Date.now()): string {
  const min = Math.round((now - new Date(at).getTime()) / 60000);
  if (!Number.isFinite(min) || min < 1) return t('just now');
  if (min < 60) return t('{{n}} min ago', { n: min });
  const h = Math.round(min / 60);
  if (h < 24) return t('{{n}} h ago', { n: h });
  return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
/** "4:10 pm" */
export const clockTime = (at: number | string) => new Date(at).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?(am|pm)/i, (_, m) => ` ${m.toLowerCase()}`);
/** "2 Dec 2026, 4:10 pm" */
export const stamp = (at: number | string) => `${new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${clockTime(at)}`;
