// Loading and saving flows, and making them live, in Glific flow JSON.
// Today: sample flow files from src/fixtures, and a save that is kept only until the page reloads.
import { blankFlow } from '../common/FlowModel';
import { seedAssets } from '../fixtures/assets';
import { enrolmentFlow } from '../fixtures/enrolment';
import largeSurvey from '../fixtures/flows/large-survey.json';
import registration from '../fixtures/flows/registration.json';
import { toGlific } from '../services/GlificFlowJson';
import { emptyAssets, type GlificFlowFile, type PublishResult, type SampleFlowId } from './types';

const saved = new Map<string, GlificFlowFile>();

/** One of the sample flows, as a Glific flow file. */
export async function getFlow(id: SampleFlowId): Promise<GlificFlowFile> {
  if (id === 'enrolment' || id === 'enrolment-ready' || id === 'enrolment-pending') { const f = enrolmentFlow(id === 'enrolment' ? 'seed' : id === 'enrolment-ready' ? 'ready' : 'pending'); return { flows: [{ definition: toGlific(f, seedAssets()), keywords: f.keywords.split(',').map((k) => k.trim()) }] }; }
  if (id === 'empty') return { flows: [{ definition: toGlific(blankFlow('Untitled flow', ''), emptyAssets()), keywords: [] }] };
  return structuredClone(id === 'registration' ? registration : largeSurvey) as unknown as GlificFlowFile;
}

/** Save the flow being edited. Called a moment after every change. */
export async function saveFlow(file: GlificFlowFile): Promise<{ uuid: string }> {
  const uuid = file.flows[0].definition.uuid;
  saved.set(uuid, file);
  return { uuid };
}

/** Make the saved flow the live one. */
export async function publishFlow(uuid: string): Promise<PublishResult> {
  void uuid;
  return { success: true, errors: [] };
}
