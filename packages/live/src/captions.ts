// Captions for replays of live session recordings (live sessions spec §4b, FR-33; LS-REC4b2c1;
// WCAG 2.2 1.2.1 and 1.2.2). A person adds a WebVTT file for a recording (migration 0518); before
// it is saved, and again before any page uses it, it is read here into cues (times and plain
// words only) and written out again, so styles, regions, notes, cue settings and markup never
// reach a page. The same cues give the transcript beside the player.

/** The most a captions file may hold (the database checks it again). */
export const CAPTIONS_MAX_CHARS = 200_000;
/** The most cues in one file: about one every two seconds for three hours. */
export const CAPTIONS_MAX_CUES = 6000;
/** The most words in one cue. */
export const CUE_MAX_CHARS = 500;

export interface Cue {
  startMs: number;
  endMs: number;
  text: string;
}

/** What can be wrong with a captions file; `at` is a time or the start of a line. */
export type ProblemCode =
  | 'too_long'
  | 'not_vtt'
  | 'no_cues'
  | 'too_many'
  | 'no_times'
  | 'cue_id'
  | 'bad_times'
  | 'backwards'
  | 'cue_too_long';

export interface Problem {
  code: ProblemCode;
  at: string;
}

export interface ParsedCaptions {
  cues: Cue[];
  problems: Problem[];
}

const WORDS: Record<ProblemCode, string> = {
  too_long: 'The captions file is too long (at most 200 000 characters).',
  not_vtt: 'The captions file must be WebVTT: its first line is WEBVTT.',
  no_cues: 'The captions file has no cues.',
  too_many: `More than ${CAPTIONS_MAX_CUES} cues.`,
  no_times: 'A block without times:',
  cue_id: 'A cue with more than one line before its times:',
  bad_times: "Times it can't read:",
  backwards: 'A cue that ends before it starts, at',
  cue_too_long: `A cue with more than ${CUE_MAX_CHARS} characters, at`
};

/** A problem in English words (the back office; the site has its own keys, live_replay_vtt_…). */
export function problemWords(p: Problem): string {
  return p.at ? `${WORDS[p.code]} ${p.at}` : WORDS[p.code];
}

const TIME = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/;

/** "hh:mm:ss.ttt" or "mm:ss.ttt" in milliseconds, or null. */
export function vttTime(s: string): number | null {
  const m = TIME.exec(s.trim());
  if (!m) return null;
  const [, h, mm, ss, ms] = m as unknown as [string, string | undefined, string, string, string];
  return ((Number(h ?? 0) * 60 + Number(mm)) * 60 + Number(ss)) * 1000 + Number(ms);
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': ' ',
  '&lrm;': '',
  '&rlm;': ''
};

/**
 * A cue's text without its WebVTT tags (voice, class, bold, timestamps): in WebVTT every "<"
 * starts a tag that runs to the next ">" (or the end), so one pass drops them. The words are
 * text, never HTML: pages show them as text.
 */
function withoutTags(s: string): string {
  let out = '';
  let inTag = false;
  for (const ch of s) {
    if (inTag) {
      if (ch === '>') inTag = false;
    } else if (ch === '<') inTag = true;
    else out += ch;
  }
  return out;
}

/** A cue's words without markup and with entities read. */
export function plainWords(s: string): string {
  return (
    withoutTags(s)
      .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (e) => ENTITIES[e] ?? '')
      // eslint-disable-next-line no-control-regex -- control characters are dropped on purpose
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
      .replace(/[ \t]+/g, ' ')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n')
  );
}

/** Reads a WebVTT file into cues; anything it can't use is a problem in plain words. */
export function parseCaptions(text: string): ParsedCaptions {
  const problems: Problem[] = [];
  const cues: Cue[] = [];
  if (text.length > CAPTIONS_MAX_CHARS) {
    return { cues, problems: [{ code: 'too_long', at: '' }] };
  }
  const lines = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  if (!/^WEBVTT(?:[ \t].*)?$/.test(lines[0] ?? '')) {
    return { cues, problems: [{ code: 'not_vtt', at: '' }] };
  }
  // Blocks are separated by blank lines; the header block is skipped.
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const line of lines.slice(1)) {
    if (line.trim() === '') {
      if (cur.length) blocks.push(cur);
      cur = [];
    } else cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  let header = true;
  for (const block of blocks) {
    const first = block[0] ?? '';
    const timingAt = block.findIndex((l) => l.includes('-->'));
    if (timingAt < 0) {
      // Header lines, NOTE, STYLE and REGION blocks: not cues, never kept.
      if (!header && !/^(NOTE|STYLE|REGION)\b/.test(first)) {
        problems.push({ code: 'no_times', at: first.slice(0, 40) });
      }
      continue;
    }
    header = false;
    if (timingAt > 1) {
      problems.push({ code: 'cue_id', at: first.slice(0, 40) });
      continue;
    }
    const [a = '', rest = ''] = (block[timingAt] ?? '').split('-->');
    const startMs = vttTime(a);
    const endMs = vttTime(rest.trim().split(/[ \t]+/)[0] ?? '');
    if (startMs === null || endMs === null) {
      problems.push({ code: 'bad_times', at: (block[timingAt] ?? '').slice(0, 60) });
      continue;
    }
    if (endMs <= startMs) {
      problems.push({ code: 'backwards', at: a.trim() });
      continue;
    }
    const words = plainWords(block.slice(timingAt + 1).join('\n'));
    if (!words) continue;
    if (words.length > CUE_MAX_CHARS) {
      problems.push({ code: 'cue_too_long', at: a.trim() });
      continue;
    }
    cues.push({ startMs, endMs, text: words });
    if (cues.length > CAPTIONS_MAX_CUES) {
      return { cues: [], problems: [{ code: 'too_many', at: '' }] };
    }
  }
  if (!cues.length && !problems.length) problems.push({ code: 'no_cues', at: '' });
  cues.sort((x, y) => x.startMs - y.startMs || x.endMs - y.endMs);
  return { cues, problems };
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Milliseconds as "hh:mm:ss.ttt". */
export function vttStamp(ms: number): string {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor((t % 3_600_000) / 60_000);
  const s = Math.floor((t % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(t % 1000, 3)}`;
}

/** A cue's words safe inside WebVTT: with every "<" and ">" written as an entity there is no
 *  markup and no arrow left, and no blank line. */
const cueText = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .split('\n')
    .filter((l) => l.trim())
    .join('\n');

/** Cues written out as a clean WebVTT file: times and words, nothing else. */
export function captionsFile(cues: Cue[]): string {
  return (
    'WEBVTT\n' +
    cues
      .map((c) => `\n${vttStamp(c.startMs)} --> ${vttStamp(c.endMs)}\n${cueText(c.text)}\n`)
      .join('')
  );
}

/** A file cleaned for saving, or its problems. */
export function cleanCaptions(text: string):
  | { ok: true; vtt: string; cues: number }
  | {
      ok: false;
      problems: Problem[];
    } {
  const { cues, problems } = parseCaptions(text);
  if (problems.length || !cues.length) return { ok: false, problems };
  return { ok: true, vtt: captionsFile(cues), cues: cues.length };
}
