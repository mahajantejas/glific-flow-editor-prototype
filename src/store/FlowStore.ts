import { create } from 'zustand';
import { DEFS, msgType, replyInfo } from '../common/StepRegistry';
import { emptyAssets, type Assets, type SampleContact } from '../api/types';
import { ownResults, renameResult, resultsOf, usersOf } from '../common/SavedInfo';
import { translatables } from '../common/FlowEngine';
import { blankFlow, clone, makeNode, syncExits, uid, type AiOp, type ChatMsg, type Flow, type FlowNode, type Revision } from '../common/FlowModel';
import { goBack, goLive, keywordsOf, readinessOf, settled, stageOf, type Finding, type FlowSettings, type FlowState, type FlowStatus, type Readiness, type Scenario, type TryRecord, type Version } from '../common/Publish';
import { t } from 'i18next';

export * from '../common/FlowModel';

/** The one mock user. The prototype has no logins. */
export const ME = 'Tejas';

/** Where one flow is on its way to live. With `flow` (the draft, or the live version when there is no draft) this makes up FlowState. */
export type Journey = {
  status: FlowStatus;
  liveVersion: Version | null;
  versions: Version[];
  settings: FlowSettings | null;
  purpose: string;
  scenarios: Scenario[];
  activeContacts: number;
  usedBy: FlowState['usedBy'];
  /** There is an editable copy. Always true before the first go-live. */
  hasDraft: boolean;
  savedAt: number;
  /** Counts edits to the draft. A try record made on an earlier count is stale. */
  rev: number;
  tried: TryRecord[];
  aiReview: Readiness['aiReview'];
  suggestions: Finding[];
  /** Advisories marked "This is intended", with what they were about at the time. */
  setAside: Record<string, { note: string; sig: string }>;
  /** AI suggestions marked "Not needed", remembered until the step changes. */
  dismissed: Record<string, string>;
  /** While a draft exists, which of the two the canvas shows. */
  viewing: 'draft' | 'live';
  /** The draft, kept aside while the canvas shows the live version. */
  stash: Flow | null;
  /** How people start this flow, as ticked on the go-live sheet. */
  starts: { word: boolean; send: boolean; flow: boolean };
  /** When the live flow was last updated, for the "Since updating" card. */
  updatedAt: number | null;
  lastEditedBy: string;
  lastEditedAt: number;
};
export const freshJourney = (): Journey => ({
  status: 'not_live', liveVersion: null, versions: [], settings: null, purpose: '', scenarios: [], activeContacts: 0, usedBy: { keywords: 0, scheduledSends: 0, parentFlows: 0 },
  hasDraft: true, savedAt: Date.now(), rev: 0, tried: [], aiReview: null, suggestions: [], setAside: {}, dismissed: {}, viewing: 'draft', stash: null,
  starts: { word: true, send: false, flow: false }, updatedAt: null, lastEditedBy: ME, lastEditedAt: Date.now(),
});

export type Sheet = 'try' | 'go_live' | 'update' | 'share' | 'turn_off' | 'versions' | 'keywords' | 'settings' | 'delete' | 'discard' | 'translate' | 'import';
export type TryRun = { kind: 'editor' | 'whatsapp' | 'web'; replay?: { text: string; timeout: boolean }[] };
export type Notice = { id: string; at: number; text: string; read?: boolean };

type State = {
  flow: Flow;
  pub: Journey;
  /** Keywords that already start another live flow. */
  liveKeywords: { keyword: string; flow: string }[];
  /** The dialog that is open, if any. One at a time, so any surface can open any of them. */
  sheet: Sheet | null;
  sheetArg: any;
  /** A draft being tried: the preview is open in this mode. */
  tryRun: TryRun | null;
  /** Steps outlined on the canvas because a readiness row points at them. */
  highlight: { stepIds: string[]; level: Finding['level'] } | null;
  page: 'editor' | 'flows';
  toasts: Notice[];
  notifications: Notice[];
  /** Prototype-only switches, set from the prototype menu. */
  proto: { requireTest: boolean; trial: boolean; hasNumber: boolean };
  past: Flow[];
  future: Flow[];
  revisions: Revision[];
  selectedId: string | null;
  lang: string;
  side: 'assistant' | 'readiness' | null;
  askTick: number; // bumped to move the cursor into the assistant's box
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
  say: (m: Omit<ChatMsg, 'id'>) => void;
  setI18n: (lang: string, key: string, value: string) => void;
  markFresh: (lang: string, keys: string[]) => void;
  addAsset: (kind: keyof Assets, item: any) => void;
  mutAssets: (fn: (a: Assets) => void) => void;
  restore: (rev: Revision) => void;
  /** Change the journey state. */
  setPub: (p: Partial<Journey>) => void;
  /** Tell the user something happened: a toast now, and a line in the notification list. */
  notify: (text: string) => void;
  /** Record that the draft was tried, or add to the record of the same kind made on this draft. */
  addTry: (r: Pick<TryRecord, 'kind' | 'pathKeys'> & Partial<TryRecord>) => string;
  /** Start a draft of the live flow, or reopen the one there is. */
  makeChanges: () => void;
  discardDraft: () => void;
  /** Show the draft or the live version on the canvas. */
  view: (which: 'draft' | 'live') => void;
  /** Make the draft the live flow: version 1 on first launch, the next version on an update. */
  goLive: (note: string) => void;
  goBackTo: (version: number, as: 'live' | 'draft') => void;
};

/** The canvas can be edited: there is a draft, and it is the draft that is showing. */
export const canEdit = (s: Pick<State, 'pub'>) => s.pub.hasDraft && s.pub.viewing === 'draft' && s.pub.status !== 'waiting';

/** The one readiness object for the flow on screen. The pill, the panel and the sheets all read this, and nothing else runs checks. */
export const readinessFrom = (s: Pick<State, 'flow' | 'pub' | 'assets' | 'liveKeywords' | 'editing'>): Readiness => {
  const flow = s.pub.viewing === 'live' && s.pub.stash ? s.pub.stash : s.flow;
  return readinessOf({ flow, env: { assets: s.assets, otherKeywords: s.liveKeywords, newStepId: s.editing?.isNew ? s.editing.id : null }, rev: s.pub.rev, tried: s.pub.tried, aiReview: s.pub.aiReview, suggestions: s.pub.suggestions, setAside: s.pub.setAside, dismissed: s.pub.dismissed });
};
/** The flow's state in the shape the stage functions in common/Publish.ts work on. */
export function flowStateFrom(s: Pick<State, 'flow' | 'pub'>, readiness: Readiness): FlowState {
  const p = s.pub;
  const definition = p.viewing === 'live' && p.stash ? p.stash : s.flow;
  return {
    status: p.status,
    liveVersion: p.liveVersion && !p.hasDraft ? { ...p.liveVersion, evidence: readiness } : p.liveVersion,
    draft: p.hasDraft ? { definition, savedAt: new Date(p.savedAt).toISOString(), readiness } : null,
    versions: p.versions, settings: p.settings, keywords: keywordsOf(definition), purpose: p.purpose, scenarios: p.scenarios, activeContacts: p.activeContacts, usedBy: p.usedBy,
  };
}
export const stageFrom = (s: Pick<State, 'flow' | 'pub'>, readiness: Readiness) => stageOf(flowStateFrom(s, readiness), s.pub.rev);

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
  proto: { requireTest: false, trial: false, hasNumber: true },
  selectedId: null,
  lang: 'base',
  side: 'assistant',
  askTick: 0,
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
    // a live flow is never edited directly: changes go to a draft
    if (!canEdit(s)) {
      if (!s.toasts.some((x) => x.id === 'read-only')) { set({ toasts: [...s.toasts, { id: 'read-only', at: Date.now(), text: s.pub.status === 'waiting' ? t('This flow is waiting for WhatsApp. Stop waiting to change it.') : s.pub.viewing === 'live' && s.pub.hasDraft ? t('You are looking at the live version. Switch to Draft to make changes.') : t('This flow is live. Choose Make changes to edit a draft of it.') }] }); setTimeout(() => set((x) => ({ toasts: x.toasts.filter((y) => y.id !== 'read-only') })), 4000); }
      return;
    }
    // the name, keywords and description do not change what a conversation does, so what was tried still counts
    const edited = { rev: s.pub.rev + (label === 'Edited flow settings' ? 0 : 1), savedAt: Date.now(), lastEditedBy: ME, lastEditedAt: Date.now() };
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
    set({ flow: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.flow, ...s.future], pub: { ...s.pub, rev: s.pub.rev + 1, savedAt: Date.now() } });
  },
  redo: () => {
    const s = get();
    if (!s.future.length || !canEdit(s)) return;
    set({ flow: s.future[0], future: s.future.slice(1), past: [...s.past, s.flow], pub: { ...s.pub, rev: s.pub.rev + 1, savedAt: Date.now() } });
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
    if (!canEdit(s)) return;
    set({ flow: clone(rev.flow), past: [...s.past, s.flow], future: [], pub: { ...s.pub, rev: s.pub.rev + 1, savedAt: Date.now() } });
  },
  setPub: (p) => set((s) => ({ pub: { ...s.pub, ...p } })),
  notify: (text) => {
    const n: Notice = { id: uid() + uid(), at: Date.now(), text };
    set((s) => ({ toasts: [...s.toasts, n], notifications: [n, ...s.notifications].slice(0, 30) }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== n.id) })), 6000);
  },
  addTry: (r) => {
    const s = get();
    const same = s.pub.tried.find((x) => x.kind === r.kind && x.rev === s.pub.rev && r.kind !== 'invite');
    const id = same?.id ?? uid() + uid();
    const pathKeys = [...new Set([...(same?.pathKeys || []), ...r.pathKeys])];
    const rec: TryRecord = { who: ME, ...same, ...r, id, at: new Date().toISOString(), rev: s.pub.rev, pathKeys, paths: pathKeys.length };
    set({ pub: { ...s.pub, tried: [rec, ...s.pub.tried.filter((x) => x.id !== id)] } });
    return id;
  },
  makeChanges: () => {
    const s = get();
    if (s.pub.hasDraft) return set({ pub: { ...s.pub, viewing: 'draft' }, flow: s.pub.stash ?? s.flow });
    // the draft starts as a copy of the live version; nothing tried on an earlier draft carries over
    set({ flow: clone(s.flow), past: [], future: [], revisions: [], pub: { ...s.pub, hasDraft: true, viewing: 'draft', stash: null, rev: 0, savedAt: Date.now(), tried: [], aiReview: null, suggestions: [], dismissed: {} } });
  },
  discardDraft: () => {
    const s = get();
    if (!s.pub.liveVersion) return;
    set({ flow: clone(s.pub.liveVersion.definition), past: [], future: [], revisions: [], selectedId: null, editing: null, highlight: null, pub: { ...s.pub, hasDraft: false, viewing: 'draft', stash: null, tried: [], aiReview: null, suggestions: [] } });
  },
  view: (which) => {
    const s = get();
    if (!s.pub.hasDraft || !s.pub.liveVersion || which === s.pub.viewing) return;
    if (which === 'live') set({ flow: s.pub.liveVersion.definition, selectedId: null, editing: null, pub: { ...s.pub, viewing: 'live', stash: s.flow } });
    else set({ flow: s.pub.stash ?? s.flow, selectedId: null, pub: { ...s.pub, viewing: 'draft', stash: null } });
  },
  goLive: (note) => {
    const s = get();
    const readiness = readinessFrom(s);
    const next = goLive(flowStateFrom(s, readiness), { author: ME, at: new Date().toISOString(), note });
    const first = !s.pub.liveVersion;
    // the numbers of people and uses are mocked: a real account reports them
    set({ flow: next.liveVersion!.definition, past: [], future: [], revisions: [], selectedId: null, editing: null, highlight: null,
      pub: { ...s.pub, status: 'live', liveVersion: next.liveVersion, versions: next.versions, hasDraft: false, viewing: 'draft', stash: null, tried: [], suggestions: [], aiReview: null,
        activeContacts: first ? 0 : s.pub.activeContacts, usedBy: { keywords: keywordsOf(settled(s.flow)).length, scheduledSends: s.pub.starts.send ? 1 : 0, parentFlows: s.pub.starts.flow ? 1 : 0 }, updatedAt: first ? null : Date.now() } });
  },
  goBackTo: (number, as) => {
    const s = get();
    const next = goBack(flowStateFrom(s, readinessFrom(s)), number, as, { author: ME, at: new Date().toISOString() });
    if (as === 'draft') set({ flow: next.draft!.definition, past: [], future: [], revisions: [], selectedId: null, editing: null, pub: { ...s.pub, hasDraft: true, viewing: 'draft', stash: null, rev: 0, savedAt: Date.now(), tried: [], aiReview: null, suggestions: [] } });
    else set({ flow: next.liveVersion!.definition, past: [], future: [], revisions: [], selectedId: null, editing: null, pub: { ...s.pub, status: 'live', liveVersion: next.liveVersion!, versions: next.versions!, hasDraft: false, viewing: 'draft', stash: null, tried: [], updatedAt: Date.now() } });
  },
}));

export const nodeOf = (f: Flow, id: string | null) => f.nodes.find((n) => n.id === id);
