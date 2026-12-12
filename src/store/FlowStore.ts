import { create } from 'zustand';
import { DEFS, msgType, replyInfo } from '../common/StepRegistry';
import { seedAssets, sampleFlow, type Assets } from '../seed';
import { translatables } from '../common/FlowEngine';

export type Exit = { id: string; name: string; to: string | null };
export type AiMark = { kind: 'added' | 'changed' | 'removed'; prev?: { type: string; config: Record<string, any>; exits: Exit[] } };
export type FlowNode = {
  id: string;
  type: string;
  config: Record<string, any>;
  x: number;
  y: number;
  exits: Exit[];
  ai?: AiMark;
};
export type Sticky = { id: string; x: number; y: number; title: string; body: string; color: string };
export type Flow = {
  id: string;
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
const clone = <T,>(v: T): T => structuredClone(v);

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

type State = {
  flow: Flow;
  past: Flow[];
  future: Flow[];
  revisions: Revision[];
  published: Flow | null;
  selectedId: string | null;
  lang: string;
  side: 'assistant' | 'issues' | null;
  askTick: number; // bumped to move the cursor into the assistant's box
  phone: boolean;
  assets: Assets;
  chat: ChatMsg[];
  focusTick: number;
  editing: { id: string; isNew?: boolean } | null;
  publishedAt: number | null;
  set: (p: Partial<State>) => void;
  commit: (label: string, fn: (f: Flow) => void) => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null, focus?: boolean) => void;
  addNode: (type: string, x: number, y: number, config?: Record<string, any>, link?: { from: string; exit: string }) => string;
  insertAfter: (fromId: string, exitId: string, type: string) => string;
  saveNode: (id: string, type: string, config: Record<string, any>) => void;
  paste: (nodes: FlowNode[], x: number, y: number) => void;
  connect: (from: string, exitId: string, to: string | null) => void;
  removeNode: (id: string) => void;
  applyAi: (ops: AiOp[], label: string) => void;
  resolveAi: (id: string | 'all', accept: boolean) => void;
  say: (m: Omit<ChatMsg, 'id'>) => void;
  setI18n: (lang: string, key: string, value: string) => void;
  markFresh: (lang: string, keys: string[]) => void;
  addAsset: (kind: keyof Assets, item: any) => void;
  mutAssets: (fn: (a: Assets) => void) => void;
  restore: (rev: Revision) => void;
  publish: () => void;
};

const get1 = (f: Flow, id: string) => f.nodes.find((n) => n.id === id)!;

/** A message with buttons, or a saved interactive message, gets a "Wait for Response" step with one path per button. */
function followUp(f: Flow, n: FlowNode, assets: Assets) {
  if (n.type !== 'send_msg' && n.type !== 'send_interactive_msg') return;
  const { mode, options: opts } = replyInfo(n.config, assets);
  const loc = mode === 'location';
  const sheet = mode === 'sheet'; // options are only known when the flow runs, so there are no paths to pre-build
  if (mode === 'none' || (!opts.length && !sheet)) return;
  const next = f.nodes.find((x) => x.id === n.exits[0]?.to);
  const mk = () => (sheet ? [] : loc ? [{ id: uid(), op: 'has_location', value: '', category: 'Location shared' }] : opts.map((o) => ({ id: uid(), op: 'has_only_phrase', value: o, category: o })));
  if (!next) {
    const w = makeNode('wait_for_response', n.x, n.y + 220, { rules: mk(), resultName: loc ? 'location' : 'choice' });
    w.config.auto = n.id;
    syncExits(w);
    f.nodes.push(w);
    n.exits[0].to = w.id;
  } else if (next.config.auto === n.id) {
    // keep the generated wait step in line with the buttons
    next.config.rules = loc || sheet ? mk() : opts.map((o) => next.config.rules.find((r: any) => r.value === o) || { id: uid(), op: 'has_only_phrase', value: o, category: o });
    syncExits(next);
  }
}

/** Note which default text the given translations belong to, so a later change to that text can be flagged. */
export function rememberSource(f: Flow, lang: string, keys: string[]) {
  const src: Record<string, string> = {};
  for (const n of f.nodes) for (const t of translatables(n)) src[t.key] = t.source;
  f.i18nSrc = f.i18nSrc || {};
  f.i18nSrc[lang] = f.i18nSrc[lang] || {};
  for (const k of keys) {
    if (f.i18n[lang]?.[k] && src[k] !== undefined) f.i18nSrc[lang][k] = src[k];
    else delete f.i18nSrc[lang][k];
  }
}

export const useStore = create<State>((set, get) => ({
  flow: sampleFlow(makeNode),
  past: [],
  future: [],
  revisions: [],
  published: null,
  selectedId: null,
  lang: 'base',
  side: 'assistant',
  askTick: 0,
  phone: false,
  assets: seedAssets(),
  chat: [],
  focusTick: 0,
  editing: null,
  publishedAt: null,
  set: (p) => set(p),
  commit: (label, fn) => {
    const s = get();
    const next = clone(s.flow);
    fn(next);
    const rev: Revision = { id: uid(), at: Date.now(), label, by: 'You', flow: next };
    // typing in a field should be one undo step and one revision, not one per keystroke
    const top = s.revisions[0];
    if (top && label.startsWith('Edited') && top.label === label && Date.now() - top.at < 1500 && s.past.length) {
      set({ flow: next, future: [], revisions: [rev, ...s.revisions.slice(1)] });
      return;
    }
    set({ flow: next, past: [...s.past.slice(-60), s.flow], future: [], revisions: [rev, ...s.revisions].slice(0, 40) });
  },
  undo: () => {
    const s = get();
    if (!s.past.length) return;
    set({ flow: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.flow, ...s.future] });
  },
  redo: () => {
    const s = get();
    if (!s.future.length) return;
    set({ flow: s.future[0], future: s.future.slice(1), past: [...s.past, s.flow] });
  },
  select: (id, focus) => set((s) => ({ selectedId: id, focusTick: focus ? s.focusTick + 1 : s.focusTick })),
  addNode: (type, x, y, config, link) => {
    const n = makeNode(type, x, y, config);
    get().commit(`Added ${DEFS[type].title}`, (f) => {
      f.nodes.push(n);
      if (!f.startId) f.startId = n.id;
      if (link) {
        const e = get1(f, link.from)?.exits.find((e) => e.id === link.exit);
        if (e) e.to = n.id;
      }
    });
    set({ selectedId: n.id, editing: { id: n.id, isNew: true } });
    return n.id;
  },
  insertAfter: (fromId, exitId, type) => {
    const n = makeNode(type);
    get().commit(`Inserted ${DEFS[type].title}`, (f) => {
      const from = get1(f, fromId);
      const e = from.exits.find((e) => e.id === exitId)!;
      n.x = from.x;
      n.y = from.y + 190;
      n.exits[0].to = e.to;
      e.to = n.id;
      f.nodes.push(n);
    });
    set({ selectedId: n.id });
    return n.id;
  },
  saveNode: (id, type, config) =>
    get().commit(`Saved ${DEFS[type].title}`, (f) => {
      const n = get1(f, id);
      if (!n) return;
      n.type = type === 'send_msg' || type === 'send_interactive_msg' ? msgType(config) : type;
      n.config = clone(config);
      syncExits(n);
      followUp(f, n, get().assets);
    }),
  paste: (nodes, x, y) => {
    if (!nodes.length) return;
    const map: Record<string, string> = Object.fromEntries(nodes.map((n) => [n.id, uid()]));
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const copies = nodes.map((n) => ({ ...clone(n), id: map[n.id], x: n.x - minX + x, y: n.y - minY + y, ai: undefined, exits: n.exits.map((e) => ({ id: uid(), name: e.name, to: e.to && map[e.to] ? map[e.to] : null })) }));
    get().commit(`Pasted ${copies.length} step${copies.length > 1 ? 's' : ''}`, (f) => {
      f.nodes.push(...copies);
      if (!f.startId) f.startId = copies[0].id;
    });
    set({ selectedId: copies[0].id });
  },
  connect: (from, exitId, to) =>
    get().commit(to ? 'Connected steps' : 'Disconnected steps', (f) => {
      const e = get1(f, from)?.exits.find((e) => e.id === exitId);
      if (e && to !== from) e.to = to;
    }),
  removeNode: (id) => {
    get().commit('Deleted step', (f) => {
      const n = get1(f, id);
      if (!n) return;
      const next = n.exits[0]?.to ?? null;
      f.nodes = f.nodes.filter((x) => x.id !== id);
      for (const x of f.nodes) for (const e of x.exits) if (e.to === id) e.to = next === x.id ? null : next;
      if (f.startId === id) f.startId = next ?? f.nodes[0]?.id ?? null;
    });
    if (get().selectedId === id) set({ selectedId: null });
  },
  applyAi: (ops, label) =>
    get().commit(label, (f) => {
      for (const o of ops) {
        if (o.op === 'add') {
          const n = clone(o.node);
          n.ai = { kind: 'added' };
          f.nodes.push(n);
          if (!f.startId) f.startId = n.id;
        } else if (o.op === 'update') {
          const n = get1(f, o.id);
          if (!n) continue;
          if (!n.ai) n.ai = { kind: 'changed', prev: { type: n.type, config: clone(n.config), exits: clone(n.exits) } };
          Object.assign(n.config, o.config);
          syncExits(n);
        } else if (o.op === 'connect') {
          const n = get1(f, o.from);
          const e = n?.exits.find((e) => e.name === o.exit) || n?.exits[0];
          if (!n || !e) continue;
          if (!n.ai) n.ai = { kind: 'changed', prev: { type: n.type, config: clone(n.config), exits: clone(n.exits) } };
          e.to = o.to;
        } else if (o.op === 'remove') {
          const n = get1(f, o.id);
          if (n) n.ai = { kind: 'removed' };
        }
      }
    }),
  resolveAi: (id, accept) => {
    const ids = id === 'all' ? get().flow.nodes.filter((n) => n.ai).map((n) => n.id) : [id];
    get().commit(accept ? 'Kept AI changes' : 'Discarded AI changes', (f) => {
      for (const i of ids) {
        const n = get1(f, i);
        if (!n?.ai) continue;
        const k = n.ai.kind;
        const drop = (k === 'added' && !accept) || (k === 'removed' && accept);
        if (drop) {
          const next = k === 'removed' ? n.exits[0]?.to ?? null : null;
          f.nodes = f.nodes.filter((x) => x.id !== i);
          for (const x of f.nodes) for (const e of x.exits) if (e.to === i) e.to = next;
          if (f.startId === i) f.startId = next ?? f.nodes[0]?.id ?? null;
        } else {
          if (k === 'changed' && !accept && n.ai.prev) Object.assign(n, n.ai.prev);
          delete n.ai;
        }
      }
    });
  },
  say: (m) => set((s) => ({ chat: [...s.chat, { ...m, id: uid() }] })),
  setI18n: (lang, key, value) =>
    get().commit('Edited translation', (f) => {
      f.i18n[lang] = f.i18n[lang] || {};
      if (value) f.i18n[lang][key] = value;
      else delete f.i18n[lang][key];
      rememberSource(f, lang, [key]);
    }),
  markFresh: (lang, keys) => get().commit('Confirmed translation', (f) => rememberSource(f, lang, keys)),
  mutAssets: (fn) => set((s) => { const a = clone(s.assets); fn(a); return { assets: a }; }),
  addAsset: (kind, item) => set((s) => ({ assets: { ...s.assets, [kind]: [...(s.assets[kind] as any[]), item] } })),
  restore: (rev) => {
    const s = get();
    set({ flow: clone(rev.flow), past: [...s.past, s.flow], future: [] });
  },
  publish: () => set((s) => ({ published: s.flow, publishedAt: Date.now() })),
}));

export const nodeOf = (f: Flow, id: string | null) => f.nodes.find((n) => n.id === id);
