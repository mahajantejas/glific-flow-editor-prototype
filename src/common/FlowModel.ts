// The editor's working model of a flow: steps, exits, notes and translations.
import { DEFS } from './StepRegistry';

export type Exit = { id: string; name: string; to: string | null };
export type AiMark = { kind: 'added' | 'changed' | 'removed'; prev?: { type: string; config: Record<string, any>; exits: Exit[] } };
/** Ids and leftovers from the Glific flow file a step was loaded from, so saving writes the same ids back. Exits and categories are keyed by path name, cases by rule id. */
export type GlificIds = { node?: string; action?: string; templating?: string; exits?: Record<string, string>; categories?: Record<string, string>; cases?: Record<string, string>; caseList?: string[]; timeoutSeconds?: number; labels?: any[]; before?: any[]; after?: any[]; placeholder?: boolean };
export type FlowNode = {
  id: string;
  type: string;
  config: Record<string, any>;
  x: number;
  y: number;
  exits: Exit[];
  ai?: AiMark;
  glific?: GlificIds;
};
export type Sticky = { id: string; x: number; y: number; title: string; body: string; color: string };
export type Flow = {
  id: string;
  /** The flow's uuid in Glific. */
  uuid?: string;
  name: string;
  keywords: string;
  description: string;
  channel: 'WhatsApp' | 'Web';
  settings: Record<string, boolean>;
  startId: string | null;
  nodes: FlowNode[];
  stickies: Sticky[];
  i18n: Record<string, Record<string, string>>;
  /** The default-language text each translation was made from. When it no longer matches, the translation is out of date. */
  i18nSrc?: Record<string, Record<string, string>>;
};
export type ChatMsg = { id: string; from: 'ai' | 'user'; text?: string; card?: any; ctx?: string };
export type Revision = { id: string; at: number; label: string; by: string; flow: Flow };

export const uid = () => Math.random().toString(16).slice(2, 6);
export const clone = <T,>(v: T): T => structuredClone(v);

/** Recompute a node's exits from its config, keeping existing connections. */
export function syncExits(n: FlowNode) {
  const names = DEFS[n.type].exits(n.config);
  const old = n.exits || [];
  const sameLen = old.length === names.length;
  n.exits = names.map((name, i) => {
    const hit = old.find((e) => e.name === name) || (sameLen ? old[i] : undefined);
    return { id: hit?.id || uid(), name, to: hit?.to ?? null };
  });
}

export function makeNode(type: string, x = 0, y = 0, config: Record<string, any> = {}): FlowNode {
  const n: FlowNode = { id: uid(), type, config: { ...clone(DEFS[type].defaults || {}), ...config }, x, y, exits: [] };
  syncExits(n);
  return n;
}

export type AiOp =
  | { op: 'add'; node: FlowNode }
  | { op: 'update'; id: string; config: Record<string, any> }
  | { op: 'connect'; from: string; exit: string; to: string }
  | { op: 'remove'; id: string };

export const blankFlow = (name: string, keywords: string): Flow => ({
  id: 'f-' + Math.random().toString(16).slice(2, 8), uuid: crypto.randomUUID(), name, keywords, description: '', channel: 'WhatsApp',
  settings: { active: true, pinned: false, ignoreKeywords: false, background: false, skipValidation: false },
  startId: null, nodes: [], stickies: [], i18n: {},
});
