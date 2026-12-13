// What the step being edited can refer to, with sample values. One source for the picker, the chips and the previews.
import { createContext, useContext, useMemo } from 'react';
import { runWebhookTest } from '../../../api';
import { buildCatalogue, sampleLookup, resolveText, type ResolvedPart, type SavedInfoCatalogue, type SavedInfoGroup, type SavedInfoSamples } from '../../../common/SavedInfo';
import { useStore } from '../../../store/FlowStore';

/** Which step the inputs below belong to, so availability is worked out for that step. Set once by the step editor. */
export const SavedInfoScope = createContext<{ nodeId?: string }>({});

export function useSavedInfoSamples(): SavedInfoSamples {
  const contacts = useStore((s) => s.sampleContacts);
  const contactId = useStore((s) => s.previewContactId);
  const answers = useStore((s) => s.lastAnswers);
  const webhooks = useStore((s) => s.webhookSamples);
  return useMemo(() => ({ contact: contacts.find((c) => c.id === contactId) ?? contacts[0], answers, webhooks }), [contacts, contactId, answers, webhooks]);
}

export function useSavedInfo(): SavedInfoCatalogue {
  const { nodeId } = useContext(SavedInfoScope);
  const flow = useStore((s) => s.flow);
  const assets = useStore((s) => s.assets);
  const samples = useSavedInfoSamples();
  return useMemo(() => buildCatalogue(flow, assets, samples, nodeId), [flow, assets, samples, nodeId]);
}

/** Fill a text's saved info with the chosen sample contact's values, for "what the contact sees". */
export function usePreviewResolver(): (text: string) => ResolvedPart[] {
  const catalogue = useSavedInfo();
  return useMemo(() => { const lookup = sampleLookup(catalogue); return (text: string) => resolveText(text, catalogue, lookup); }, [catalogue]);
}

/** The two ways forward for a webhook nobody has run yet. */
export function useWebhookSampleActions() {
  return useMemo(() => ({
    /** Call the webhook once and remember what came back. */
    async runTest(group: SavedInfoGroup) {
      const { flow, webhookSamples, set } = useStore.getState();
      const node = flow.nodes.find((n) => n.id === group.sourceNodeId);
      if (!node || !group.resultName) return;
      const response = await runWebhookTest({ url: node.config.url || '', method: node.config.method || 'GET', body: node.config.body });
      set({ webhookSamples: { ...webhookSamples, [group.resultName]: response } });
    },
    /** Note the fields the webhook is expected to return, on the webhook step itself. */
    addFields(group: SavedInfoGroup, fields: string[]) {
      useStore.getState().commit('Added expected webhook fields', (f) => {
        const node = f.nodes.find((n) => n.id === group.sourceNodeId);
        if (node) node.config.expectedFields = [...new Set([...(node.config.expectedFields || []), ...fields])];
      });
    },
  }), []);
}
