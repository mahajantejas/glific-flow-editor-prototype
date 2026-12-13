import { useEffect, useMemo } from 'react';
import { t } from 'i18next';
import { runScenarios } from '../../../api';
import { currentReadiness } from '../../../services/Journey';
import { canEdit, flowStateFrom, stageFrom, useStore } from '../../../store/FlowStore';

/** Readiness, the flow's state and the stage it is at. Every surface of the journey reads from here; none works these out for itself. */
export function useJourney() {
  const flow = useStore((s) => s.flow);
  const pub = useStore((s) => s.pub);
  const assets = useStore((s) => s.assets);
  const liveKeywords = useStore((s) => s.liveKeywords);
  const editing = useStore((s) => s.editing);
  return useMemo(() => {
    const s = { ...useStore.getState(), flow, pub, assets, liveKeywords, editing };
    const readiness = currentReadiness(s);
    return { readiness, fs: flowStateFrom(s, readiness), stage: stageFrom(s, readiness), editable: canEdit(s), pub, flow };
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

/** Saved scenarios run again in the background after every edit to the draft, so the panel can say how many still pass. */
export function useBackgroundScenarios() {
  const rev = useStore((s) => s.pub.rev);
  const flow = useStore((s) => s.flow);
  useEffect(() => {
    const s = useStore.getState();
    if (!s.pub.scenarios.length || !canEdit(s) || s.pub.scenarios.every((x) => x.result === 'not_run')) return;
    const timer = setTimeout(async () => {
      const now = useStore.getState();
      const scenarios = await runScenarios(now.flow, now.assets, now.pub.scenarios, now.sampleContacts[0]);
      if (useStore.getState().flow === now.flow) useStore.getState().setPub({ scenarios });
    }, 900);
    return () => clearTimeout(timer);
  }, [rev, flow]);
}
