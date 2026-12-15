// Read to me (cyber spec CY-6 to CY-9): the pure parts of the read-along player. The page's text
// is split into pages (one per `##` section), each page into blocks (a heading, a paragraph, a
// list item), each block into words. The device's voice reads one sentence-sized piece at a time
// (long utterances stop early on some Android phones) and reports where it is as a character
// index; recorded narration (CY-7, CY-b2) reports a time instead. Both come back here as the
// word to light up.

/** Reading speeds: normal and Slower (CY-6). */
export const RATES = { normal: 1, slower: 0.7 } as const;

/**
 * Languages whose device voice is good enough to read our text (CY-8): a person listens before a
 * language is added. Other languages show the text without Read to me until narration exists.
 */
export const DEVICE_VOICE_LANGS: readonly string[] = ['en'];

/** The longest piece handed to the device voice in one go. */
export const PIECE_MAX = 220;

export interface Range {
  start: number;
  end: number;
}

/** Every word in `text` (a run of non-space characters), in order. */
export function splitWords(text: string): Range[] {
  const out: Range[] = [];
  for (const match of text.matchAll(/\S+/g)) {
    out.push({ start: match.index, end: match.index + match[0].length });
  }
  return out;
}

/**
 * The word to light up for a character index from the device voice: the last word that starts
 * at or before it (a boundary can land on the space before a word). -1 before the first word.
 */
export function wordAtChar(starts: readonly number[], charIndex: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if ((starts[mid] ?? Infinity) <= charIndex) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** A recorded narration's word timings (CY-b2): word `word` of the page starts at `at` seconds. */
export interface Timing {
  word: number;
  at: number;
}

/** The word to light up at `seconds` into a recording; -1 before the first word. */
export function wordAtTime(timings: readonly Timing[], seconds: number): number {
  const i = wordAtChar(
    timings.map((t) => t.at),
    seconds
  );
  return i < 0 ? -1 : (timings[i]?.word ?? -1);
}

/**
 * Cuts a block's text into pieces of at most `max` characters, at the end of a sentence where it
 * can, else at a space; a single longer word stays whole. Pieces cover the text with no gaps.
 */
export function pieces(text: string, max = PIECE_MAX): Range[] {
  const out: Range[] = [];
  let start = 0;
  while (start < text.length) {
    if (text.length - start <= max) {
      out.push({ start, end: text.length });
      break;
    }
    const window = text.slice(start, start + max + 1);
    let cut = -1;
    for (const match of window.matchAll(/[.!?…:;]["'”’)]*\s/g)) {
      cut = match.index + match[0].length;
    }
    if (cut <= 0) {
      const space = window.lastIndexOf(' ');
      cut = space > 0 ? space + 1 : -1;
    }
    if (cut <= 0) {
      const next = text.indexOf(' ', start + max);
      cut = next < 0 ? text.length - start : next + 1 - start;
    }
    out.push({ start, end: start + cut });
    start += cut;
  }
  return out;
}

/** True when the device voice may read text in `lang` (CY-8). */
export function deviceVoiceAllowed(lang: string): boolean {
  const base = lang.toLowerCase().split('-')[0] ?? '';
  return DEVICE_VOICE_LANGS.includes(base);
}

/** The best device voice for `lang`: an exact match, else the same language, else none. */
export function pickVoice<V extends { lang: string; localService?: boolean }>(
  voices: readonly V[],
  lang: string
): V | null {
  const want = lang.toLowerCase();
  const base = want.split('-')[0] ?? '';
  const same = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === base);
  // A voice on the phone works offline (CY-9); an online one only with a connection.
  const local = same.filter((v) => v.localService !== false);
  const pool = local.length > 0 ? local : same;
  const za = pool.find((v) => v.lang.toLowerCase().replace('_', '-') === `${base}-za`);
  return pool.find((v) => v.lang.toLowerCase() === want) ?? za ?? pool[0] ?? null;
}

/** Moving between pages: clamps to the first and last page. */
export function turn(page: number, by: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(total - 1, Math.max(0, page + by));
}
