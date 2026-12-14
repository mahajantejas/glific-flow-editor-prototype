// Organisation data the editor needs: collections, contact fields, templates, sheets and so on.
// Today every function answers from src/fixtures. Each one stands in for a Glific backend call;
// docs/integration-notes.md lists which.
import { seedAssets } from '../fixtures/assets';
import type { AiAssistant, Assets, Interactive, NamedAssetKind, Template } from './types';

const read = <K extends keyof Assets>(key: K) => async (): Promise<Assets[K]> => seedAssets()[key];

export const getCollections = read('collections');
export const getContactFields = read('contactFields');
export const getWaGroupFields = read('waGroupFields');
export const getTemplates = read('templates');
export const getWhatsAppForms = read('forms');
export const getInteractiveTemplates = read('interactives');
export const getSheets = read('sheets');
export const getStaff = read('staff');
export const getRecipients = read('recipients');
export const getTopics = read('topics');
export const getClassifiers = read('classifiers');
export const getFlowNames = read('flows');
export const getLanguages = read('languages');
export const getAssistants = read('assistants');
export const getWebhookFunctions = read('functions');

/** Everything above in one go, as the editor loads it on start. */
export async function getAssets(): Promise<Assets> {
  const [assistants, collections, staff, recipients, templates, forms, interactives, contactFields, waGroupFields, flows, sheets, classifiers, topics, functions, languages] = await Promise.all([
    getAssistants(), getCollections(), getStaff(), getRecipients(), getTemplates(), getWhatsAppForms(), getInteractiveTemplates(), getContactFields(), getWaGroupFields(), getFlowNames(), getSheets(), getClassifiers(), getTopics(), getWebhookFunctions(), getLanguages(),
  ]);
  return { assistants, collections, staff, recipients, templates, forms, interactives, contactFields, waGroupFields, flows, sheets, classifiers, topics, functions, languages };
}

// Writes. The editor updates its own copy first and then calls these, so the mock only has to accept the value.
// Nothing is kept between page loads.

/** A new collection, contact field or other plain name typed into a picker. */
export async function createNamedAsset(kind: NamedAssetKind, name: string): Promise<string> {
  void kind;
  return name;
}
export async function createInteractiveTemplate(item: Interactive): Promise<Interactive> {
  return item;
}
export async function createAssistant(item: AiAssistant): Promise<AiAssistant> {
  return item;
}
/** Create a template or submit a changed one for approval. */
export async function saveTemplate(item: Partial<Template> & Pick<Template, 'name'>): Promise<typeof item> {
  return item;
}
export async function deleteTemplate(name: string): Promise<string> {
  return name;
}
/** Ask WhatsApp (through the provider) for the latest status and category of every template. */
export async function syncTemplates(): Promise<{ checkedAt: number }> {
  return { checkedAt: Date.now() };
}
