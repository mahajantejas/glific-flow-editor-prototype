import { create } from 'zustand';
import { DEFS, msgType, replyInfo } from '../common/StepRegistry';
import { emptyAssets, type Assets, type SampleContact } from '../api/types';
import { ownResults, renameResult, resultsOf, usersOf } from '../common/SavedInfo';
import { translatables } from '../common/FlowEngine';
import { blankFlow, clone, makeNode, syncExits, uid, type AiOp, type ChatMsg, type Flow, type FlowNode, type Revision } from '../common/FlowModel';
import { diffFlows, keywordsOf, testKeywordOf, type CheckEnv, type Finding, type FlowSettings, type FlowState, type Version } from '../common/Publish';
import { t } from 'i18next';

export * from '../common/FlowModel';

/** The one mock user. The prototype has no logins. */
export const ME = 'Tejas';

/** Where one flow stands: its numbered versions, which of them is the test version and which is live. With `flow` (always the draft, unless a numbered version is being viewed) this makes up FlowState. */
export type Journey = {
  testVersion: Version | null;
  liveVersion: Version | null;
  /** Every numbered version, newest first. */
  versions: Version[];
  testLinkEnabled: boolean;
  /** Asked once, at the first live publish. */
  settings: FlowSettings | null;
  /** Mock: people in the live flow now, and the steps some of them are at. */
  activeContacts: number;
  peopleAt: Record<string, number>;
  /** The numbered version the draft was last published as, or opened from. */
  base: number | null;
  savedAt: number;
  /** "Worth a look" findings marked "ignore this", with what each was about at the time. */
  ignored: Record<string, string>;
  /** The last AI test of this draft. Its scenarios, results and suggestions are in the Glific AI panel, not here. */
  aiTest: { ranAt: number; scenarios: number; suggestions: number } | null;
  /** A numbered version shown read-only on the canvas, and the draft kept aside meanwhile. */
  viewing: number | null;
  stash: Flow | null;
  lastEditedBy: string;
  lastEditedAt: number;
};
export const freshJourney = (): Journey => ({
  testVersion: null, liveVersion: null, versions: [], testLinkEnabled: false, settings: null, activeContacts: 0, peopleAt: {}, base: null, savedAt: Date.now(),
  ignored: {}, aiTest: null, viewing: null, stash: null, lastEditedBy: ME, lastEditedAt: Date.now(),
});

export type Sheet = 'publish_test' | 'publish_live' | 'share' | 'keywords' | 'settings' | 'delete' | 'translate' | 'import';
/** The preview is open. draft: Preview draft. test: the test link was opened, so the frozen test version runs. */
export type TryRun = { kind: 'draft' | 'test'; replay?: { text: string; timeout: boolean }[] };
export type Notice = { id: string; at: number; text: string; read?: boolean };

type State = {
  /** The draft. While `pub.viewing` is set, the numbered version on screen instead. */
  flow: Flow;
  pub: Journey;
  /** Keywords that already start another live flow. */
  liveKeywords: { keyword: string; flow: string }[];
  /** The dialog that is open, if any. One at a time, so any surface can open any of them. */
  sheet: Sheet | null;
  sheetArg: any;
  tryRun: TryRun | null;
  /** Steps outlined on the canvas because a Review row points at them. */
  highlight: { stepIds: string[]; level: Finding['level'] } | null;
  page: 'editor' | 'flows';
  toasts: Notice[];
  notifications: Notice[];
  past: Flow[];
  future: Flow[];
  revisions: Revision[];
  selectedId: string | null;
  lang: string;
  /** The panel beside the canvas: Glific AI, Review, or Version history. */
  side: 'assistant' | 'review' | 'publish' | 'versions' | null;
  /** Bumped to bring a block of the Review panel into view. */
  reviewFocus: { block: 'top' | 'ai' | 'publish' | 'test'; tick: number };
  askTick: number; // bumped to move the cursor into the assistant's box
  /** The template application form is open and Glific AI is drafting its wording. */
  tplDrafting: boolean;
  assets: Assets;
  chat: ChatMsg[];
  focusTick: number;
  editing: { id: string; isNew?: boolean } | null;
  /** Contacts a message can be previewed as, and the one currently chosen. */
  sampleContacts: SampleContact[];
  previewContactId: string | null;
  /** Answers given in the last preview run, used as sample values in the picker. */
  lastAnswers: Record<string, { value: string; category: string }>;
  /** The latest known response of each webhook step, by result name. */
  webhookSamples: Record<string, unknown>;
  /** A step the user asked to delete while other steps still use what it saves. */
  pendingRemove: string | null;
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
  /** Delete a step, asking first when other steps use what it saves. */
  requestRemove: (id: string) => void;
  applyAi: (ops: AiOp[], label: string) => void;
  resolveAi: (id: string | 'all', accept: boolean) => void;
  say: (m: Omit<ChatMsg, 'id'>) => string;
  setI18n: (lang: string, key: string, value: string) => void;
  markFresh: (lang: string, keys: string[]) => void;
  addAsset: (kind: keyof Assets, item: any) => void;
  mutAssets: (fn: (a: Assets) => void) => void;
  restore: (rev: Revision) => void;
  /** Change the journey state. */
  setPub: (p: Partial<Journey>) => void;
  /** Tell the user something happened: a toast now, and a line in the notification list. */
  notify: (text: string) => void;
  /** Show a numbered version read-only on the canvas, or go back to the draft (null). */
  view: (version: number | null) => void;
  /** Take a changed FlowState from one of the publish functions in common/Publish.ts. */
  adopt: (next: FlowState) => void;
};

/** The canvas can be edited: it is the draft that is showing. A numbered version is never edited. */
export const canEdit = (s: Pick<State, 'pub'>) => s.pub.viewing == null;
/** The draft, whatever the canvas is showing. */
export const draftOf = (s: Pick<State, 'flow' | 'pub'>): Flow => (s.pub.viewing != null && s.pub.stash ? s.pub.stash : s.flow);

let counted: { base: Flow; draft: Flow; n: number } | null = null;
/** How many changes the draft holds since the numbered version it started from. */
export function changesSinceBase(s: Pick<State, 'flow' | 'pub'>): number {
  const base = s.pub.versions.find((v) => v.number === s.pub.base)?.definition;
  const draft = draftOf(s);
  if (!base) return 0;
  if (!counted || counted.base !== base || counted.draft !== draft) counted = { base, draft, n: diffFlows(base, draft).length };
  return counted.n;
}

/** The flow's state in the shape the publish functions in common/Publish.ts work on. */
export function flowStateFrom(s: Pick<State, 'flow' | 'pub'>): FlowState {
  const p = s.pub;
  const definition = draftOf(s);
  return {
    name: definition.name, keywords: keywordsOf(definition), channel: definition.channel === 'Web' ? 'web' : 'whatsapp',
    draft: { definition, savedAt: new Date(p.savedAt).toISOString(), changesSinceBase: changesSinceBase(s), baseVersion: p.base },
    testVersion: p.testVersion, liveVersion: p.liveVersion, versions: p.versions, testLinkEnabled: p.testLinkEnabled,
    testKeyword: p.testVersion ? testKeywordOf(p.testVersion.definition) : null, settings: p.settings, activeContacts: p.activeContacts,
  };
}
export const checkEnvFrom = (s: Pick<State, 'assets' | 'liveKeywords' | 'editing'>): CheckEnv => ({ assets: s.assets, otherKeywords: s.liveKeywords, newStepId: s.editing?.isNew ? s.editing.id : null });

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
  // Filled in from the mock data layer before the first render (see src/index.tsx).
  flow: blankFlow('Untitled flow', ''),
  past: [],
  future: [],
  revisions: [],
  pub: freshJourney(),
  liveKeywords: [],
  sheet: null,
  sheetArg: null,
  tryRun: null,
  highlight: null,
  page: 'editor',
  toasts: [],
  notifications: [],
  selectedId: null,
  lang: 'base',
  side: 'assistant',
  reviewFocus: { block: 'top', tick: 0 },
  askTick: 0,
  tplDrafting: false,
  assets: emptyAssets(),
  chat: [],
  focusTick: 0,
  editing: null,
  sampleContacts: [],
  previewContactId: null,
  lastAnswers: {},
  webhookSamples: {},
  pendingRemove: null,
  set: (p) => set(p),
  commit: (label, fn) => {
    const s = get();
    // a numbered version is never edited: changes go to the draft
    if (!canEdit(s)) {
      if (!s.toasts.some((x) => x.id === 'read-only')) { set({ toasts: [...s.toasts, { id: 'read-only', at: Date.now(), text: t('You are looking at version {{n}}. Go back to the draft to make changes.', { n: s.pub.viewing }) }] }); setTimeout(() => set((x) => ({ toasts: x.toasts.filter((y) => y.id !== 'read-only') })), 4000); }
      return;
    }
    const edited = { savedAt: Date.now(), lastEditedBy: ME, lastEditedAt: Date.now() };
    const next = clone(s.flow);
    fn(next);
    const rev: Revision = { id: uid(), at: Date.now(), label, by: 'You', flow: next };
    // typing in a field should be one undo step and one revision, not one per keystroke
    const top = s.revisions[0];
    if (top && label.startsWith('Edited') && top.label === label && Date.now() - top.at < 1500 && s.past.length) {
      set({ flow: next, future: [], revisions: [rev, ...s.revisions.slice(1)], pub: { ...s.pub, ...edited } });
      return;
    }
    set({ flow: next, past: [...s.past.slice(-60), s.flow], future: [], revisions: [rev, ...s.revisions].slice(0, 40), pub: { ...s.pub, ...edited } });
  },
  undo: () => {
    const s = get();
    if (!s.past.length || !canEdit(s)) return;
    set({ flow: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.flow, ...s.future], pub: { ...s.pub, savedAt: Date.now() } });
  },
  redo: () => {
    const s = get();
    if (!s.future.length || !canEdit(s)) return;
    set({ flow: s.future[0], future: s.future.slice(1), past: [...s.past, s.flow], pub: { ...s.pub, savedAt: Date.now() } });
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
      const assets = get().assets;
      const before = ownResults(f, n, assets);
      n.type = type === 'send_msg' || type === 'send_interactive_msg' ? msgType(config) : type;
      n.config = clone(config);
      syncExits(n);
      // renaming what a step saves keeps every reference to it pointing at the new name, in the same undo step
      const after = resultsOf(n, assets).map((r) => r.name);
      if (before.length === 1 && after.length === 1) renameResult(f, before[0], after[0]);
      followUp(f, n, get().assets);
    }),
  paste: (nodes, x, y) => {
    if (!nodes.length) return;
    const map: Record<string, string> = Object.fromEntries(nodes.map((n) => [n.id, uid()]));
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const copies = nodes.map((n) => ({ ...clone(n), id: map[n.id], x: n.x - minX + x, y: n.y - minY + y, ai: undefined, glific: undefined, exits: n.exits.map((e) => ({ id: uid(), name: e.name, to: e.to && map[e.to] ? map[e.to] : null })) }));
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
  requestRemove: (id) => (usersOf(get().flow, id, get().assets).length ? set({ pendingRemove: id }) : get().removeNode(id)),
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
  say: (m) => { const id = uid() + uid(); set((s) => ({ chat: [...s.chat, { ...m, id }] })); return id; },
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
    if (!canEdit(s)) return;
    set({ flow: clone(rev.flow), past: [...s.past, s.flow], future: [], pub: { ...s.pub, savedAt: Date.now() } });
  },
  setPub: (p) => set((s) => ({ pub: { ...s.pub, ...p } })),
  notify: (text) => {
    const n: Notice = { id: uid() + uid(), at: Date.now(), text };
    set((s) => ({ toasts: [...s.toasts, n], notifications: [n, ...s.notifications].slice(0, 30) }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== n.id) })), 6000);
  },
  view: (version) => {
    const s = get();
    const draft = draftOf(s);
    if (version == null) return set({ flow: draft, selectedId: null, editing: null, highlight: null, pub: { ...s.pub, viewing: null, stash: null } });
    const v = s.pub.versions.find((x) => x.number === version);
    if (v) set({ flow: v.definition, selectedId: null, editing: null, highlight: null, tryRun: null, pub: { ...s.pub, viewing: version, stash: draft } });
  },
  adopt: (next) => {
    const s = get();
    const draft = draftOf(s);
    const reopened = next.draft.definition !== draft; // "Open as draft" put a numbered version in the draft's place
    set({
      flow: next.draft.definition, ...(reopened ? { past: [], future: [], revisions: [], selectedId: null, editing: null, highlight: null } : {}),
      pub: { ...s.pub, testVersion: next.testVersion, liveVersion: next.liveVersion, versions: next.versions, testLinkEnabled: next.testLinkEnabled, settings: next.settings, base: next.draft.baseVersion, viewing: null, stash: null,
        ...(reopened ? { savedAt: Date.now(), ignored: {}, aiTest: null } : {}) },
    });
  },
}));

export const nodeOf = (f: Flow, id: string | null) => f.nodes.find((n) => n.id === id);
