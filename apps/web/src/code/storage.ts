// "My programs": saved in this browser only (M3 spec FR-9, §8). No accounts, nothing uploaded.
// Each entry keeps Blockly's own workspace JSON, so block positions and loose blocks come back
// exactly as the learner left them.

import type { RunCheck, Version } from '../submit/program';

export const STORAGE_KEY = 'rfa-code-v1';

/** Python pathway stages (python-pathway PY-2): 1 Read, 2 Edit, 3 Write, 4 Build. */
export type PythonStage = 1 | 2 | 3 | 4;

export interface SavedProgram {
  id: string;
  name: string;
  updated: number;
  workspace: unknown;
  /** Set when the learner switched this program to typed Python. */
  python?: string;
  /** Extensions added to this program, e.g. "neopixel". */
  extensions?: string[];
  /** Its AI Lab model (AI-4): numbers and group names only, checked again when loaded. */
  ai?: unknown;
  /** micro:bit 2's program, when the project has two micro:bits (sim-radio spec SR-6). */
  second?: { workspace: unknown; python?: string };
  /** The lesson it was opened from, when that lesson asks for code to be handed in (SUB-1b). */
  lesson?: string;
  /** The Python pathway stage of the lesson it came from (PY-2): sets the editor's mode. */
  stage?: PythonStage;
  /** The lesson's checks in the simulator (PY-5), as in the editor link: "runs.goal.number-1-6". */
  checks?: string;
  /** Its versions with times (submissions §3.1), kept only for a lesson's program. */
  history?: Version[];
  /** The last simulator run check (submissions §3.1). */
  ran?: RunCheck;
  /**
   * Opened from a lesson, a Nugget or a challenge (code editor redesign CE-3): the mission strip
   * shows, with the words keys its goal may be in (none: the program's name stands in).
   */
  mission?: { from: 'lesson' | 'nugget' | 'challenge'; goals: string[] };
  /** The lesson's own categories and blocks, shown first in the drawer (CE-6). */
  focus?: { categories: string[]; types: string[] };
}

export interface ProgramStore {
  current: string | null;
  programs: Record<string, SavedProgram>;
}

const empty = (): ProgramStore => ({ current: null, programs: {} });

/** Reads the store; anything unreadable counts as empty (storage can be blocked or cleared). */
export function loadStore(storage: Pick<Storage, 'getItem'> | undefined): ProgramStore {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return empty();
    const data = JSON.parse(raw) as ProgramStore;
    if (typeof data !== 'object' || data === null || typeof data.programs !== 'object')
      return empty();
    return {
      current: typeof data.current === 'string' ? data.current : null,
      programs: data.programs
    };
  } catch {
    return empty();
  }
}

/** Saves the store; returns false if the browser refused (full or blocked). */
export function saveStore(
  storage: Pick<Storage, 'setItem'> | undefined,
  store: ProgramStore
): boolean {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(store));
    return Boolean(storage);
  } catch {
    return false;
  }
}

export function newId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Programs, newest first. */
export function listPrograms(store: ProgramStore): SavedProgram[] {
  return Object.values(store.programs).sort((a, b) => b.updated - a.updated);
}
