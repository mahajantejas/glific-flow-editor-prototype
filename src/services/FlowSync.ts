// Keeps the editor and the data layer in step: flows come in as Glific flow JSON and go back out the same way.
import { getFlow, saveFlow } from '../api';
import type { SampleFlowId } from '../api/types';
import type { Flow } from '../common/FlowModel';
import { useStore } from '../store/FlowStore';
import { fromGlific, toGlific } from './GlificFlowJson';

/** The flow as the Glific flow file that is saved and exported. */
export function flowFile(flow: Flow) {
  const assets = useStore.getState().assets;
  return { flows: [{ definition: toGlific(flow, assets), keywords: flow.keywords.split(',').map((k) => k.trim()).filter(Boolean) }] };
}

/** Fetch a flow and turn it into the editor's working model. */
export async function loadFlow(id: SampleFlowId): Promise<Flow> {
  return fromGlific(await getFlow(id), 0, useStore.getState().assets).flow;
}

/** Save a moment after each change, the way the current editor saves a revision as you work. */
export function startAutosave(delay = 800) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return useStore.subscribe((state, before) => {
    // only the draft is saved: a numbered version never changes
    if (state.flow === before.flow || state.pub.viewing != null) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        void saveFlow(flowFile(useStore.getState().flow));
      } catch (e) {
        console.warn('Could not save the flow', e);
      }
    }, delay);
  });
}
