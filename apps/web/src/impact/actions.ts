// Learning actions from the tools (impact reporting IR-8b, IR-38): a program run, a board
// flashed or connected, sensor readings shown, a simulator mission finished, a working circuit, an
// AI model trained. Each adds one anonymous event to the use queue (use.ts), sent signed out a
// little later so a burst of runs goes in one request. Only while the page carries UseCounts'
// marker (the site switch use_counts is on); nothing about the person is queued.
import { type LearningAction, noteAction, noteVisit, sendUse, type Tool } from './use';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** How long to wait before sending, so several actions go together. */
export const SEND_AFTER_MS = 30_000;

let timer: ReturnType<typeof setTimeout> | null = null;

const on = (): boolean =>
  typeof document !== 'undefined' && document.querySelector('[data-use-counts]') !== null;

function storage(): { store: Store | null; signedIn: boolean } {
  try {
    const store = window.localStorage;
    const signedIn = Boolean(
      window.sessionStorage.getItem('rfa-learner-now') || store.getItem('rfa-session')
    );
    return { store, signedIn };
  } catch {
    return { store: null, signedIn: false };
  }
}

function later(store: Store | null, signedIn: boolean): void {
  if (timer !== null || typeof window === 'undefined') return;
  timer = setTimeout(() => {
    timer = null;
    if (navigator.onLine) void sendUse(store, (...a) => fetch(...a), signedIn);
  }, SEND_AFTER_MS);
}

/** Counts one learning action. Returns whether it was queued. */
export function countAction(action: LearningAction): boolean {
  if (!on()) return false;
  const { store, signedIn } = storage();
  if (!store) return false;
  noteAction(store, action);
  later(store, signedIn);
  return true;
}

/** Counts a tool used inside another page (the simulator in the code editor), once a day. */
export function countTool(tool: Tool): boolean {
  if (!on()) return false;
  const { store, signedIn } = storage();
  const queued = noteVisit(store, { tool }, signedIn).length > 0;
  if (queued) later(store, signedIn);
  return queued;
}
