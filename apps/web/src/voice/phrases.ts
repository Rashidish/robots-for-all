// Voice VO-c1 (docs/specs/voice.md VO-5, VO-7, §4.1): recordings of short fixed phrases, such as
// Junior's directions and praise, made once and reviewed. One phrase list per language:
// `content/voice/phrases/<lang>.json` with the audio files beside it. Each clip names the exact
// words it says; the phone plays a clip when the words it would speak match (whitespace aside),
// else the phone's own voice says them. An edited phrase no longer matches, so its old clip is
// never heard (VO-5). Only a list a person has listened to in full (`reviewed_by`) reaches the
// site, and a voice made with AI says so. Build time only.
import { NARRATION_AUDIO, type NarrationVoice } from '../read/narration';
import { voiceText } from './text';

/** The largest clip: a phrase is a few seconds (about 25 KB at 24 kbit/s). */
export const PHRASE_AUDIO_MAX_BYTES = 120 * 1024;

export interface PhraseClip {
  /** The words it says, exactly as the page has them. */
  text: string;
  /** The audio file beside the list, e.g. "well-done.opus". */
  audio: string;
  /** An MP3 for phones that can't play Opus (VO-7). */
  mp3?: string;
}

export interface PhraseList {
  voice: NarrationVoice;
  credit: string;
  reviewed_by: string | null;
  clips: PhraseClip[];
}

/** What a page gets: the voice and, per phrase (normalised words), its audio on our domain. */
export interface PagePhrases {
  ai: boolean;
  credit: string;
  clips: Record<string, { audio: string; mp3?: string }>;
}

const AUDIO_NAME = new RegExp(`^[a-z0-9]+(-[a-z0-9]+)*\\.(${NARRATION_AUDIO.join('|')})$`);

/** Problems with a phrase list, as sentences; `present` lists the files beside it. */
export function phraseProblems(data: unknown, present: ReadonlySet<string>): string[] {
  if (!data || typeof data !== 'object') return ['is not an object'];
  const p = data as Partial<PhraseList>;
  const out: string[] = [];
  if (p.voice !== 'recorded' && p.voice !== 'ai') out.push('voice must be "recorded" or "ai"');
  if (typeof p.credit !== 'string' || !p.credit.trim()) out.push('credit is required');
  if (p.reviewed_by !== null && (typeof p.reviewed_by !== 'string' || !p.reviewed_by.trim())) {
    out.push('reviewed_by must be a name or null');
  }
  if (!Array.isArray(p.clips) || p.clips.length === 0) {
    out.push('clips must list at least one clip');
    return out;
  }
  const seen = new Set<string>();
  p.clips.forEach((c, i) => {
    const at = `clip ${i + 1}`;
    const words = typeof c?.text === 'string' ? voiceText(c.text) : '';
    if (!words) out.push(`${at}: text is required`);
    else if (seen.has(words)) out.push(`${at}: "${words}" is listed twice`);
    seen.add(words);
    for (const [field, name] of [
      ['audio', c?.audio],
      ['mp3', c?.mp3]
    ] as const) {
      if (field === 'mp3' && name === undefined) continue;
      if (typeof name !== 'string' || !AUDIO_NAME.test(name)) {
        out.push(`${at}: ${field} must be a file name ending in ${NARRATION_AUDIO.join(', ')}`);
      } else if (field === 'mp3' && !name.endsWith('.mp3')) {
        out.push(`${at}: mp3 must end in .mp3`);
      } else if (!present.has(name)) {
        out.push(`${at}: ${name} is missing`);
      }
    }
  });
  return out;
}

const lists = import.meta.glob<unknown>('../../../../content/voice/phrases/*.json', {
  eager: true,
  import: 'default'
});
const audio = import.meta.glob<string>('../../../../content/voice/phrases/*.{opus,ogg,mp3,m4a}', {
  eager: true,
  query: '?url',
  import: 'default'
});
const FOLDER = '../../../../content/voice/phrases/';

/**
 * A phrase list as a page gets it (only once reviewed), its audio as built URLs; null when absent
 * or unreviewed. A list with problems fails the build. Shared with the weekly questions (VO-d2b).
 */
export function pagePhrases(
  name: string,
  data: unknown,
  audio: Record<string, string>,
  folder: string
): PagePhrases | null {
  if (data === undefined) return null;
  const present = new Set(Object.keys(audio).map((p) => p.slice(folder.length)));
  const problems = phraseProblems(data, present);
  if (problems.length > 0) throw new Error(`${name}: ${problems.join('; ')}`);
  const list = data as PhraseList;
  if (!list.reviewed_by) return null;
  const clips: PagePhrases['clips'] = {};
  for (const c of list.clips) {
    clips[voiceText(c.text)] = {
      audio: audio[`${folder}${c.audio}`] ?? '',
      ...(c.mp3 ? { mp3: audio[`${folder}${c.mp3}`] ?? '' } : {})
    };
  }
  return { ai: list.voice === 'ai', credit: list.credit, clips };
}

/** The reviewed phrases in a language for a page, or null. A list with problems fails the build. */
export const phrasesFor = (lang: string): PagePhrases | null =>
  pagePhrases(`content/voice/phrases/${lang}.json`, lists[`${FOLDER}${lang}.json`], audio, FOLDER);
