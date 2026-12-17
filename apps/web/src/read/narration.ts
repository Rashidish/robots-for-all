// Recorded narration for Read to me (cyber spec CY-7, CY-b2). A topic can have one narration per
// language, made once and reviewed: `content/<kind>/<id>/narration/<lang>.json` with one audio
// file per page (a `##` section) beside it. The JSON gives when each word of the page starts, so
// the player lights the words as the recording reaches them. Only narration a person has listened
// to in full (`reviewed_by` set) reaches the site; a voice made with AI says so in the player.
// Audio is served from our own domain, saved on the phone the first time it plays (never all at
// install), and no learner data reaches a voice provider: narration is made once, never live.

import { voiceTextHash } from '../voice/hash';

/** Audio a narration may use: small, compressed, played by phone browsers. */
export const NARRATION_AUDIO = ['opus', 'ogg', 'mp3', 'm4a'] as const;
/** The largest audio file for one page (CY-7: about 1 MB for a 5-minute chapter). */
export const PAGE_AUDIO_MAX_BYTES = 600 * 1024;

export type NarrationVoice = 'recorded' | 'ai';

export interface NarrationPage {
  /** The audio file in the same folder, e.g. "page-1.opus". */
  audio: string;
  /** An MP3 of the same page for phones that can't play Opus (VO-7), e.g. "page-1.mp3". */
  mp3?: string;
  /** When each word of the page starts, in seconds, in reading order. */
  starts: number[];
}

export interface NarrationFile {
  /** A person's recording, or a voice made with AI from the final text (labelled, CY-7). */
  voice: NarrationVoice;
  /** Who read it, or the AI voice and who made it, for the player and the credits. */
  credit: string;
  /** Who listened to it in full before publishing; null keeps it off the site. */
  reviewed_by: string | null;
  /** SHA-256 of the text it reads (voice/hash.ts, VO-5): an edited text leaves it out. */
  text_hash: string;
  pages: NarrationPage[];
}

/** What the page's player gets: audio URLs on our domain and the word timings. */
export interface PlayerNarration {
  voice: NarrationVoice;
  credit: string;
  pages: { audio: string; mp3?: string; starts: number[] }[];
}

const AUDIO_NAME = new RegExp(`^[a-z0-9]+(-[a-z0-9]+)*\\.(${NARRATION_AUDIO.join('|')})$`);

/** Problems with a narration file, as sentences; `present` lists the files beside it. */
export function narrationProblems(data: unknown, present: ReadonlySet<string>): string[] {
  const out: string[] = [];
  if (!data || typeof data !== 'object') return ['is not an object'];
  const n = data as Partial<NarrationFile>;
  if (n.voice !== 'recorded' && n.voice !== 'ai') out.push('voice must be "recorded" or "ai"');
  if (typeof n.credit !== 'string' || !n.credit.trim()) out.push('credit is required');
  if (n.reviewed_by !== null && (typeof n.reviewed_by !== 'string' || !n.reviewed_by.trim())) {
    out.push('reviewed_by must be a name or null');
  }
  if (typeof n.text_hash !== 'string' || !/^[0-9a-f]{64}$/.test(n.text_hash)) {
    out.push('text_hash must be the SHA-256 of the text it reads (voiceTextHash)');
  }
  if (!Array.isArray(n.pages) || n.pages.length === 0) {
    out.push('pages must list at least one page');
    return out;
  }
  n.pages.forEach((page, i) => {
    const at = `page ${i + 1}`;
    if (typeof page?.audio !== 'string' || !AUDIO_NAME.test(page.audio)) {
      out.push(`${at}: audio must be a file name ending in ${NARRATION_AUDIO.join(', ')}`);
    } else if (!present.has(page.audio)) {
      out.push(`${at}: ${page.audio} is missing`);
    }
    if (page?.mp3 !== undefined) {
      if (
        typeof page.mp3 !== 'string' ||
        !AUDIO_NAME.test(page.mp3) ||
        !page.mp3.endsWith('.mp3')
      ) {
        out.push(`${at}: mp3 must be a file name ending in .mp3`);
      } else if (!present.has(page.mp3)) {
        out.push(`${at}: ${page.mp3} is missing`);
      }
    }
    const starts = page?.starts;
    if (!Array.isArray(starts) || starts.length === 0) {
      out.push(`${at}: starts must give each word's start time`);
      return;
    }
    let last = -1;
    for (const t of starts) {
      if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t < last) {
        out.push(`${at}: starts must be seconds, never going back`);
        return;
      }
      last = t;
    }
  });
  return out;
}

// Teacher course modules live one folder deeper, in content/courses/modules/<id> (VO-d4).
const files = import.meta.glob<unknown>(
  [
    '../../../../content/*/*/narration/*.json',
    '../../../../content/courses/modules/*/narration/*.json'
  ],
  { eager: true, import: 'default' }
);
// Each audio file becomes a hashed file on our domain; the service worker keeps it once played.
const audio = import.meta.glob<string>(
  [
    '../../../../content/*/*/narration/*.{opus,ogg,mp3,m4a}',
    '../../../../content/courses/modules/*/narration/*.{opus,ogg,mp3,m4a}'
  ],
  { eager: true, query: '?url', import: 'default' }
);

/** The folder a kind's item lives in: a teacher course module is in content/courses/modules. */
export const narrationHome = (kind: string, id: string): string =>
  `content/${kind === 'courses' ? 'courses/modules' : kind}/${id}`;

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);

/**
 * The reviewed narration for a topic in a language, ready for the player, or null. A narration
 * file with problems fails the build. `text` is the text it reads: a recording of other words
 * (the text was edited since) is left out, so the phone's voice reads it (VO-5).
 */
export function narrationFor(
  kind: string,
  id: string,
  lang: string,
  text: string
): PlayerNarration | null {
  const path = `../../../../${narrationHome(kind, id)}/narration/${lang}.json`;
  const data = files[path];
  if (data === undefined) return null;
  const folder = folderOf(path);
  const present = new Set(
    Object.keys(audio)
      .filter((p) => folderOf(p) === folder)
      .map((p) => p.slice(folder.length))
  );
  const problems = narrationProblems(data, present);
  if (problems.length > 0) {
    throw new Error(`${narrationHome(kind, id)}/narration/${lang}.json: ${problems.join('; ')}`);
  }
  const n = data as NarrationFile;
  if (!n.reviewed_by || n.text_hash !== voiceTextHash(text)) return null;
  return {
    voice: n.voice,
    credit: n.credit,
    pages: n.pages.map((p) => ({
      audio: audio[`${folder}${p.audio}`] ?? '',
      ...(p.mp3 ? { mp3: audio[`${folder}${p.mp3}`] ?? '' } : {}),
      starts: p.starts
    }))
  };
}
