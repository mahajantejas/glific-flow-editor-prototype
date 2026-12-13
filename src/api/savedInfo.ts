// Sample values behind the "Add saved info" picker and the previews.
// Each function stands in for a Glific backend call; docs/integration-notes.md lists which.
import { sampleContacts, sampleWebhookResponse } from '../fixtures/savedInfo';
import type { SampleContact } from './types';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Contacts to preview a message as. At least one has missing details, so empty values can be seen before publishing. */
export const getSampleContacts = async (): Promise<SampleContact[]> => sampleContacts();

/** The most recent response logged for a webhook step, or null when it has never run. */
export const getLatestWebhookResponse = async (_flowUuid: string | undefined, _resultName: string): Promise<Record<string, unknown> | null> => null;

/** Call the webhook once with sample data and return what it sent back. */
export async function runWebhookTest(_request: { url: string; method: string; body?: string }): Promise<Record<string, unknown>> {
  await pause(600);
  return sampleWebhookResponse();
}
