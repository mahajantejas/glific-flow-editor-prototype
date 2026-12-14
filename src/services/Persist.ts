// Keeps the flow being edited, its undo history and its journey state across a reload, in the browser's local storage.
// A stand-in for the backend: a real draft is saved on the server, and its history with it.
// TODO(engineering): the cause of lost draft changes reported in research. People will only trust "Draft saved" if a
// reload, a second tab or a dropped connection never loses work; this file sidesteps all three.
import { useStore } from '../store/FlowStore';

// v2: templates gained categories changes, languages with every part translated, and WhatsApp forms; older saves lack them.
const KEY = 'glific-flow-editor:journey:v2';
const PICK = ['flow', 'past', 'future', 'pub', 'assets', 'proto', 'notifications'] as const;

/** What was saved by an earlier visit, or null. */
export function restore(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved?.flow?.nodes || !saved.pub) return false;
    useStore.setState(Object.fromEntries(PICK.filter((k) => saved[k] !== undefined).map((k) => [k, saved[k]])));
    return true;
  } catch {
    return false;
  }
}

export function forget() {
  try { localStorage.removeItem(KEY); } catch { /* storage is unavailable; nothing to forget */ }
}

/** Save a moment after each change. A long undo history that does not fit is shortened, oldest steps first. */
export function startPersisting(delay = 400) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return useStore.subscribe((state, before) => {
    if (PICK.every((k) => state[k] === before[k])) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const s = useStore.getState();
      for (const keep of [60, 20, 5, 0]) {
        try {
          localStorage.setItem(KEY, JSON.stringify({ flow: s.flow, past: keep ? s.past.slice(-keep) : [], future: s.future.slice(0, keep), pub: s.pub, assets: s.assets, proto: s.proto, notifications: s.notifications }));
          return;
        } catch { /* too big for local storage: try again with less history */ }
      }
    }, delay);
  });
}
