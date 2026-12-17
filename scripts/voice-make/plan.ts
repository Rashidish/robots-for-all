// Voice VO-a2a (docs/specs/voice.md VO-3, VO-5): the pure parts of making a narration file on our
// own machine. A topic's text is cut into the pages the Read to me player reads (one per `##`
// section), each page into the words the player lights up, the pronunciation list is applied to
// what the voice is given (never to what learners see), and the voice's word timings are matched
// back to the page's own words. No file, no voice and no network here: voice-make.ts does those.

/** One page as the player reads it: its plain words, in order. */
export interface PlanPage {
  words: string[];
}

/** A pronunciation from the back office's list (VO-6): whole words, matched without case. */
export interface Pronunciation {
  word: string;
  say_as: string;
}

/** A word the voice spoke and when it started, in seconds, as the voice reports it. */
export interface Timed {
  text: string;
  start: number;
}

/** Markdown to the plain text a phone shows: no marks, links as their words, no pictures. */
export function plainLine(line: string): string {
  return line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
    .replace(/^\s*>\s?/, '')
    .replace(/(\*\*|__|\*|_|`)/g, '');
}

/**
 * The pages of a topic body as the player finds them (read/player.ts findPages): a new page at
 * each `##` heading, text before the first heading on a page of its own, empty pages left out.
 */
export function pagesOf(body: string): PlanPage[] {
  const pages: PlanPage[] = [];
  let current: PlanPage | null = null;
  for (const raw of body.replace(/\r\n/g, '\n').split('\n')) {
    if (/^##\s/.test(raw) || !current) {
      current = { words: [] };
      pages.push(current);
    }
    current.words.push(...(plainLine(raw).match(/\S+/g) ?? []));
  }
  return pages.filter((p) => p.words.length > 0);
}

/** A word as the voice and the list compare it: lower case, letters and digits only. */
export function wordKey(word: string): string {
  return word
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** A spoken word and the page word it stands for. */
export interface Spoken {
  text: string;
  /** Index of the page word this comes from. */
  from: number;
}

/**
 * What the voice is given for a page: each word as written, or the list's spelling where a
 * pronunciation matches (whole words, longest first, any case; the page word's punctuation is
 * kept around it). Every spoken word remembers its page word, so timings come back to the page.
 */
export function spokenWords(words: readonly string[], list: readonly Pronunciation[]): Spoken[] {
  const entries = list
    .map((p) => ({ keys: p.word.split(/\s+/).map(wordKey).filter(Boolean), say: p.say_as }))
    .filter((e) => e.keys.length > 0 && e.say.trim())
    .sort((a, b) => b.keys.length - a.keys.length);
  const out: Spoken[] = [];
  for (let i = 0; i < words.length;) {
    const hit = entries.find((e) =>
      e.keys.every((k, j) => i + j < words.length && wordKey(words[i + j] ?? '') === k)
    );
    if (!hit) {
      out.push({ text: words[i] ?? '', from: i });
      i += 1;
      continue;
    }
    const first = words[i] ?? '';
    const last = words[i + hit.keys.length - 1] ?? '';
    const lead = /^[^\p{L}\p{N}]*/u.exec(first)?.[0] ?? '';
    const tail = /[^\p{L}\p{N}]*$/u.exec(last)?.[0] ?? '';
    const said = hit.say.trim().split(/\s+/);
    said.forEach((s, j) => {
      const text = `${j === 0 ? lead : ''}${s}${j === said.length - 1 ? tail : ''}`;
      // Every spoken word of a longer match starts the first page word; the rest follow it.
      out.push({ text, from: i });
    });
    for (let j = 1; j < hit.keys.length; j += 1) out.push({ text: '', from: i + j });
    i += hit.keys.length;
  }
  return out;
}

/**
 * When each page word starts, from the voice's timings of what it was given. The voice may split
 * or join words and drop punctuation, so its words are joined in order until they cover each
 * spoken word's letters. A word with no letters (a dash) starts with the last word spoken before it.
 * The result never goes back, so the player can light the words in order.
 */
export function pageStarts(
  spoken: readonly Spoken[],
  timed: readonly Timed[],
  count: number
): number[] {
  const voice = timed
    .map((t) => ({ key: wordKey(t.text), start: Math.max(0, t.start) }))
    .filter((t) => t.key);
  const starts: number[] = new Array<number>(count).fill(-1);
  let v = 0;
  let last = 0;
  for (const s of spoken) {
    const key = wordKey(s.text);
    let start = last;
    if (key && v < voice.length) {
      start = Math.max(last, voice[v]?.start ?? last);
      let covered = '';
      while (v < voice.length && covered.length < key.length) {
        covered += voice[v]?.key ?? '';
        v += 1;
      }
    }
    if ((starts[s.from] ?? -1) < 0) starts[s.from] = start;
    last = start;
  }
  let prev = 0;
  return starts.map((t) => (prev = t < 0 ? prev : Math.max(prev, t)));
}
