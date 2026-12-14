// Loading and saving flows in Glific flow JSON. Publishing is in ./publish.
// Today: sample flow files from src/fixtures, and a save that is kept only until the page reloads.
import { blankFlow, type Flow } from '../common/FlowModel';
import { seedAssets } from '../fixtures/assets';
import { enrolmentFlow } from '../fixtures/enrolment';
import { webClinicFlow } from '../fixtures/webClinic';
import largeSurvey from '../fixtures/flows/large-survey.json';
import registration from '../fixtures/flows/registration.json';
import { toGlific } from '../services/GlificFlowJson';
import { emptyAssets, type GlificFlowFile, type SampleFlowId } from './types';

const saved = new Map<string, GlificFlowFile>();

/** One of the sample flows, as a Glific flow file. */
export async function getFlow(id: SampleFlowId): Promise<GlificFlowFile> {
  const file = (f: Flow): GlificFlowFile => ({ flows: [{ definition: toGlific(f, seedAssets()), keywords: f.keywords.split(',').map((k) => k.trim()).filter(Boolean) }] });
  if (id === 'enrolment' || id === 'enrolment-ready') return file(enrolmentFlow(id === 'enrolment' ? 'seed' : 'ready'));
  if (id === 'web-clinic') return file(webClinicFlow());
  if (id === 'empty') return { flows: [{ definition: toGlific(blankFlow('Untitled flow', ''), emptyAssets()), keywords: [] }] };
  return structuredClone(id === 'registration' ? registration : largeSurvey) as unknown as GlificFlowFile;
}

/** Save the flow being edited. Called a moment after every change. */
export async function saveFlow(file: GlificFlowFile): Promise<{ uuid: string }> {
  const uuid = file.flows[0].definition.uuid;
  saved.set(uuid, file);
  return { uuid };
}
