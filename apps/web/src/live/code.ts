// Live code sharing (live sessions spec FR-11, §10.6; LS-6a). The coach edits in the usual code
// editor in another tab of the same browser; the editor hands the program to the studio tab over
// a BroadcastChannel (same origin, never the network), and the studio sends it to the session
// over the media server's data channel. Learners' pages accept it only from the coach or a
// co-host, and only after the same checks as an imported program file (size, shape, known
// blocks: `parseProgram`). Nothing runs on a learner's phone unless they copy it and press Run.
//
// The whole program goes each time it changes (a few KB at most), not Blockly's own change
// events: those can't be checked against the program's shape, and a learner who joins late
// needs the whole program anyway.
import { parseProgram, toBlockly, type Program } from '../../../../packages/blocks/src/index';
import { MAX_FILE_BYTES, MAX_PYTHON_CHARS } from '../code/files';
import { loadStore, newId, saveStore } from '../code/storage';

/** The data channel's topic for code. */
export const CODE_TOPIC = 'rfa-code';
/** The BroadcastChannel between the editor tab and the studio tab. */
export const CODE_CHANNEL = 'rfa-live-code';
/** How often the studio says it is listening while Show code is on. */
export const STUDIO_HELLO_MS = 2000;

/** The on-screen micro:bit's state (LS-6b): the 5 × 5 display as "#." rows joined by "/", and pins P0–P2. */
export type BoardMessage = { t: 'board'; display: string; pins: [number, number, number] };

export type CodeMessage =
  { t: 'code'; name: string; program: Program; python?: string } | { t: 'hide' } | BoardMessage;

/** Between the editor and the studio tabs. */
export type ChannelMessage =
  | { t: 'studio' }
  | { t: 'program'; name: string; program: unknown; python?: string }
  | { t: 'board'; display: unknown; pins: unknown };

/** How often, at most, the editor passes the micro:bit's state on (4 times a second). */
export const BOARD_EVERY_MS = 250;
const PICTURE = /^[#.]{5}(\/[#.]{5}){4}$/;

/** A board message from parts that came from elsewhere, checked; null when they don't pass. */
export function boardMessage(display: unknown, pins: unknown): BoardMessage | null {
  if (typeof display !== 'string' || !PICTURE.test(display)) return null;
  if (!Array.isArray(pins) || pins.length !== 3) return null;
  const clean = pins.map((v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100 ? v : null
  );
  if (clean.some((v) => v === null)) return null;
  return { t: 'board', display, pins: clean as [number, number, number] };
}

/** The display's 25 lights, row by row: true when lit. */
export const boardLights = (display: string): boolean[] =>
  display
    .split('/')
    .join('')
    .split('')
    .map((c) => c === '#');

export function encodeCode(m: CodeMessage): string {
  return JSON.stringify(m);
}

/** Reads a message from the data channel; null for anything that isn't a valid one. */
export function decodeCode(text: string): CodeMessage | null {
  if (text.length > MAX_FILE_BYTES) return null;
  try {
    const data = JSON.parse(text) as Record<string, unknown>;
    if (data['t'] === 'hide') return { t: 'hide' };
    if (data['t'] === 'board') return boardMessage(data['display'], data['pins']);
    if (data['t'] !== 'code') return null;
    return codeMessage(data['name'], data['program'], data['python']);
  } catch {
    return null;
  }
}

/** A code message from parts that came from elsewhere, checked; null when they don't pass. */
export function codeMessage(name: unknown, program: unknown, python: unknown): CodeMessage | null {
  try {
    const checked = parseProgram(program);
    if (python !== undefined && (typeof python !== 'string' || python.length > MAX_PYTHON_CHARS)) {
      return null;
    }
    const clean = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    return {
      t: 'code',
      name: clean,
      program: checked,
      ...(typeof python === 'string' ? { python } : {})
    };
  } catch {
    return null;
  }
}

/** Only the coach and co-hosts may show code (their tokens say so; LS-5b `roleOf`). */
export const mayShowCode = (role: string | null) => role === 'coach' || role === 'cohost';

/**
 * Copy to my programs: a new program in this browser's "My programs", never overwriting one.
 * Returns its id, or null when the browser refused to save.
 */
export function copyToMyPrograms(
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined,
  m: Extract<CodeMessage, { t: 'code' }>,
  fallbackName: string,
  now = Date.now()
): string | null {
  const store = loadStore(storage);
  const id = newId();
  store.programs[id] = {
    id,
    name: m.name || fallbackName,
    updated: now,
    workspace: toBlockly(m.program),
    ...(m.python === undefined ? {} : { python: m.python })
  };
  store.current = id;
  return saveStore(storage, store) ? id : null;
}
