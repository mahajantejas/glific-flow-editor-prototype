// Shapes of everything the editor reads from, or writes to, the outside world.
// The mock layer in this folder returns these today; the Glific backend and Glific AI will later.
import type { AiOp } from '../common/FlowModel';

export type Interactive = { name: string; kind: 'Quick reply' | 'List'; body: string; options: string[] };
export type TplStatus = 'Approved' | 'Pending' | 'Rejected' | 'Failed' | 'Deleted';
export type TplButton = { kind: 'quick' | 'url' | 'phone'; text: string; value?: string };
export type Template = {
  name: string;
  category: 'Utility' | 'Marketing' | 'Authentication';
  language: string;
  status: TplStatus;
  reason?: string; // why it was rejected or failed
  header?: { kind: 'Text' | 'Image' | 'Video' | 'Document'; text?: string };
  body: string;
  footer?: string;
  buttons: TplButton[];
  samples: string[]; // example value for each {{n}}
  langs: { lang: string; body: string; status: TplStatus; reason?: string }[]; // extra languages, each approved separately
  submittedAt?: number;
  decidedAt?: number;
};
export type AiAssistant = { id: string; name: string; instructions: string; model: string; files: string[] };
export type Assets = {
  assistants: AiAssistant[];
  collections: string[];
  staff: string[];
  recipients: string[];
  templates: Template[];
  interactives: Interactive[];
  contactFields: string[];
  waGroupFields: string[];
  flows: string[];
  sheets: { name: string; url: string; tabs: { name: string; columns: string[] }[]; /** Glific's access to the sheet was taken away. */ noAccess?: boolean }[];
  classifiers: string[];
  topics: string[];
  functions: string[];
  languages: string[];
};

export const emptyAssets = (): Assets => ({ assistants: [], collections: [], staff: [], recipients: [], templates: [], interactives: [], contactFields: [], waGroupFields: [], flows: [], sheets: [], classifiers: [], topics: [], functions: [], languages: [] });

/** Asset lists that are plain names and can be added to by typing a new name in a picker. */
export type NamedAssetKind = 'collections' | 'contactFields' | 'waGroupFields' | 'flows' | 'topics' | 'classifiers' | 'staff' | 'recipients';

/* ---------- saved info ---------- */
/** A contact to preview messages as. `fields` is keyed by the contact field's name; a missing key means the contact has no value. */
export type SampleContact = { id: string; name: string; note: string; phone: string; language: string; fields: Record<string, string> };

/* ---------- AI ---------- */
export type MessageDraft = { text: string; buttons?: string[] };
export type ReviewItem = { text: string; nodeId: string };
export type ChatCard =
  | { kind: 'drafts'; drafts: MessageDraft[] }
  | { kind: 'review'; review: ReviewItem[] }
  | { kind: 'explain'; lines: string[] };
/** What the flow assistant sends back for one request. */
export type AssistantReply = {
  text: string;
  card?: ChatCard;
  /** Proposed changes to the flow, shown on the canvas for the user to keep or discard. */
  ops?: AiOp[];
  opsLabel?: string;
  /** Step to select once the changes are applied. */
  focusNodeId?: string;
  /** Open the readiness panel, which lists what the checks found. */
  openReadiness?: boolean;
  /** The assistant wants every missing text translated into this language, and the editor switched to it. */
  translateTo?: string;
};
/** The step a question is about: its id, type and the values typed so far (saved or not). */
export type StepContext = { id: string; type: string; config: Record<string, any> };
export type StepQuestion = { kind: 'out' | 'tips' | 'example' | 'write' } | { text: string };
export type StepAnswer = { text: string; write?: boolean };
export type FixProposal = { ops: AiOp[]; label: string; text: string };
export type SampleFlowId = 'enrolment' | 'enrolment-ready' | 'enrolment-pending' | 'registration' | 'large-survey' | 'empty';

/* ---------- Glific flow JSON: the format flows are stored and exchanged in ---------- */
export type GlificExit = { uuid: string; destination_uuid: string | null };
export type GlificCase = { uuid: string; type: string; arguments: string[]; category_uuid: string };
export type GlificCategory = { uuid: string; name: string; exit_uuid: string };
export type GlificRouter = { type: 'switch' | 'random'; operand?: string; cases?: GlificCase[]; categories: GlificCategory[]; default_category_uuid?: string; result_name?: string; wait?: { type: 'msg'; timeout?: { seconds: number; category_uuid: string } } };
/** One action. `type` says which; the other keys depend on it (see docs/integration-notes.md). */
export type GlificAction = { uuid: string; type: string; [key: string]: any };
export type GlificNode = { uuid: string; actions: GlificAction[]; exits: GlificExit[]; router?: GlificRouter };
export type GlificDefinition = {
  uuid: string;
  name: string;
  type: 'messaging';
  language: 'base';
  spec_version: string;
  expire_after_minutes: number;
  vars: string[];
  nodes: GlificNode[];
  /** Per language code, per uuid of the translated action, case or category. */
  localization: Record<string, Record<string, Record<string, string[]>>>;
  /** Layout. `editor` is this editor's own notes; Glific ignores it. */
  _ui: { nodes: Record<string, { type: string; position: { left: number; top: number }; config?: any }>; stickies?: Record<string, any>; editor?: any };
};
/** A flow file as Glific exports it. */
export type GlificFlowFile = { flows: { definition: GlificDefinition; keywords: string[] }[] };
/** What making a flow live answers with. Glific returns one entry per problem it found. */
export type PublishResult = { success: boolean; errors: { message: string; category?: string; blocking?: boolean; nodeUuid?: string }[] };
