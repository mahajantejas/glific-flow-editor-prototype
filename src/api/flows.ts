// Loading flows. Today this hands out the sample flows from src/fixtures.
import { emptyFlow, bigFlow, sampleFlow } from '../fixtures/flows';
import type { Flow } from '../common/FlowModel';
import type { SampleFlowId } from './types';

export async function getSampleFlow(id: SampleFlowId): Promise<Flow> {
  return id === 'registration' ? sampleFlow() : id === 'large-survey' ? bigFlow() : emptyFlow();
}
