// Sample data for the journey to live: other flows in the account, staff who can test, and the scripted AI review.
// Everything here is fictional. Only the mock layer in src/api may import this file.

/** Another flow in the account, as the flows list shows it. `sample` rows can be opened in the prototype. */
export type FlowRow = { name: string; keywords: string[]; status: 'not_live' | 'waiting' | 'live' | 'off'; hasDraft?: boolean; toFix?: number; lastEditedBy: string; lastEditedAt: string; sample?: 'registration' | 'large-survey' };

export const otherFlows = (): FlowRow[] => [
  { name: 'Weekly nutrition tip', keywords: ['tips', 'tip'], status: 'live', lastEditedBy: 'Lata', lastEditedAt: '2 days ago' },
  { name: 'Help', keywords: ['help'], status: 'live', hasDraft: true, lastEditedBy: 'Avantika', lastEditedAt: 'Yesterday' },
  { name: 'Opt out', keywords: ['stop'], status: 'live', lastEditedBy: 'Arman', lastEditedAt: '3 weeks ago' },
  { name: 'Registration', keywords: ['join', 'start'], status: 'not_live', toFix: 0, lastEditedBy: 'Lata', lastEditedAt: 'Last week', sample: 'registration' },
  { name: 'Feedback survey (large)', keywords: ['survey'], status: 'not_live', toFix: 0, lastEditedBy: 'Arman', lastEditedAt: 'Last month', sample: 'large-survey' },
  { name: 'Language change', keywords: ['language'], status: 'off', lastEditedBy: 'Avantika', lastEditedAt: '2 months ago' },
];

export const testers = () => [
  { id: 'lata', name: 'Lata', role: 'Programme lead', language: 'Hindi' },
  { id: 'arman', name: 'Arman', role: 'Field coordinator', language: 'Marathi' },
  { id: 'avantika', name: 'Avantika', role: 'Support', language: 'English' },
];

/** What each AI review pass says about a flow. `step` picks the step it is about by position among the message steps (or the wait steps). */
export type ScriptedSuggestion = { title: string; why: string; step: { kind: 'message' | 'wait' | 'template'; index: number }; /** Text to put in place of the step's message when applied. */ rewrite?: (text: string) => string };
export const REVIEW_SCRIPT: Record<string, ScriptedSuggestion[]> = {
  job: [
    { title: 'The last message does not say how to stop the tips', why: 'People who change their mind later have no way out, so they block the number instead.', step: { kind: 'message', index: -1 }, rewrite: (s) => `${s} Reply STOP at any time to stop the tips.` },
    { title: 'People who say No are not told how to come back', why: 'Some will want to enrol later and will not know which word to send.', step: { kind: 'wait', index: 0 } },
  ],
  clear: [
    { title: 'The first message says two things before it asks', why: 'On a small screen the question is below the fold, so fewer people answer it.', step: { kind: 'message', index: 0 }, rewrite: () => 'Namaste @contact.name! Would you like weekly nutrition tips from Protsahan?' },
    { title: '“Enrol” is a hard word for many readers', why: 'Simpler words get more replies.', step: { kind: 'message', index: 1 }, rewrite: (s) => s.replace(/enrol/gi, 'join') },
    { title: 'Say what the baby-age answer is used for', why: 'People answer more readily when they know why they are asked.', step: { kind: 'message', index: 3 } },
  ],
  languages: [
    { title: 'A Hindi button is close to the 20-character limit', why: 'WhatsApp cuts longer buttons short, so the choice becomes hard to read.', step: { kind: 'message', index: 3 } },
    { title: 'The Marathi text here reads like a word-for-word translation', why: 'It is understandable but stiff. Ask a Marathi speaker to check it.', step: { kind: 'message', index: 0 } },
  ],
  whatsapp: [
    { title: 'This template is in the Marketing category', why: 'A Utility template for the same message costs less per send and is approved faster.', step: { kind: 'template', index: 0 } },
    { title: 'The thank-you and the first tip could be one message', why: 'One message instead of two halves the chance of the second one being missed.', step: { kind: 'message', index: -1 } },
  ],
  safe: [
    { title: 'The flow asks for the village without saying why', why: 'A village name can identify a person. People are more comfortable when told how it is used.', step: { kind: 'message', index: 2 }, rewrite: (s) => `${s} We ask so that we can tell you about health camps near you.` },
    { title: 'Nothing says who is sending these messages', why: 'People are wary of numbers they do not know.', step: { kind: 'message', index: 0 } },
  ],
  maintain: [
    { title: 'This answer is saved under a short name', why: 'A teammate opening the flow later will not know what it holds. A clearer name helps.', step: { kind: 'wait', index: 2 } },
    { title: 'There is no note saying what this part of the flow is for', why: 'Notes on the canvas make the flow easier to hand over.', step: { kind: 'message', index: 4 } },
  ],
};

/** The mocked "Since updating" card: the day after an update, compared with the version before. */
export const sinceStats = () => ({ started: 38, completed: 29, errors: 0, before: { started: 35, completed: 22, errors: 1 } });
