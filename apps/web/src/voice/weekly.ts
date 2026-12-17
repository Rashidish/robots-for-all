// Voice VO-d2b (docs/specs/voice.md §4.4): the weekly question for parents as a short voice note
// in the inbox, made once per question and reviewed. One list per language,
// `content/home/voice/<lang>.json` with the audio beside it, in the phrase list format (VO-c1): each
// clip names the exact words of a question; the inbox plays the clip when a message's words match
// (whitespace aside), else the phone's own voice reads it, so an edited question is never heard
// in its old recording (VO-5). Build time only.
import { pagePhrases, type PagePhrases } from './phrases';

const lists = import.meta.glob<unknown>('../../../../content/home/voice/*.json', {
  eager: true,
  import: 'default'
});
const audio = import.meta.glob<string>('../../../../content/home/voice/*.{opus,ogg,mp3,m4a}', {
  eager: true,
  query: '?url',
  import: 'default'
});
const FOLDER = '../../../../content/home/voice/';

/** The reviewed weekly question recordings in a language, or null. */
export const weeklyVoiceFor = (lang: string): PagePhrases | null =>
  pagePhrases(`content/home/voice/${lang}.json`, lists[`${FOLDER}${lang}.json`], audio, FOLDER);
