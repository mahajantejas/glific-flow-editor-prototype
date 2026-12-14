// Sample data for the publish journey: other flows in the account and the scripted AI test.
// Everything here is fictional. Only the mock layer in src/api may import this file.

/** The organisation's channels, for links. */
export const ORG = { whatsappNumber: '919876543210', webChat: 'https://chat.protsahan.example' };

/** Another flow in the account, as the flows list shows it. `sample` rows can be opened in the prototype. */
export type FlowRow = { name: string; keywords: string[]; /** Version numbers, or null when there is none. */ live: number | null; test: number | null; /** Changes in the draft since its last numbered version. */ changes: number; lastEditedBy: string; lastEditedAt: string; sample?: 'registration' | 'large-survey' | 'web-clinic' };

export const otherFlows = (): FlowRow[] => [
  { name: 'Weekly nutrition tip', keywords: ['tips', 'tip'], live: 6, test: null, changes: 0, lastEditedBy: 'Lata', lastEditedAt: '2 days ago' },
  { name: 'Help', keywords: ['help'], live: 3, test: 4, changes: 2, lastEditedBy: 'Avantika', lastEditedAt: 'Yesterday' },
  { name: 'Volunteer sign-up', keywords: ['volunteer', 'seva'], live: 2, test: null, changes: 1, lastEditedBy: 'Arman', lastEditedAt: '4 days ago' },
  { name: 'Opt out', keywords: ['stop'], live: 1, test: null, changes: 0, lastEditedBy: 'Arman', lastEditedAt: '3 weeks ago' },
  { name: 'Clinic finder (web)', keywords: ['clinic'], live: null, test: null, changes: 0, lastEditedBy: 'Lata', lastEditedAt: 'Last week', sample: 'web-clinic' },
  { name: 'Registration', keywords: ['join', 'start'], live: null, test: null, changes: 0, lastEditedBy: 'Lata', lastEditedAt: 'Last week', sample: 'registration' },
  { name: 'Feedback survey (large)', keywords: ['survey'], live: null, test: null, changes: 0, lastEditedBy: 'Arman', lastEditedAt: 'Last month', sample: 'large-survey' },
];

/** What the AI test suggests after its run. `step` picks the step it is about by position among the message steps (or the wait steps). */
export type ScriptedSuggestion = { title: string; why: string; step: { kind: 'message' | 'wait'; index: number } };
export const AI_TEST_SCRIPT: ScriptedSuggestion[] = [
  { title: 'The first message says two things before it asks', why: 'On a small screen the question is below the fold, so fewer people answer it.', step: { kind: 'message', index: 0 } },
  { title: 'People who say No are not told how to come back', why: 'Some will want to join later and will not know which word to send.', step: { kind: 'wait', index: 0 } },
  { title: 'The last message does not say how to stop', why: 'People who change their mind later have no way out, so they block the number instead.', step: { kind: 'message', index: -1 } },
];
