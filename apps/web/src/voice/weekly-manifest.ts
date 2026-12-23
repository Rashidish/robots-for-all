// Voice VO-d2c (docs/specs/voice.md §4.4): the weekly questions' reviewed recordings as one list
// for the notify service, built with the site as `/home-voice.json`: per language, each
// question's words (as a voice reads them) and its audio on our domain. When a parent taps
// *Listen* on the weekly question on WhatsApp, notify sends the recording of exactly the
// message's words, or says there is none yet. Empty while the voice module or its home
// sub-switch is off on the site.
import type { PagePhrases } from './phrases';

export interface WeeklyVoiceManifest {
  languages: Record<string, PagePhrases>;
}

export function weeklyVoiceManifest(
  on: boolean,
  languages: readonly string[],
  listFor: (lang: string) => PagePhrases | null
): WeeklyVoiceManifest {
  const out: WeeklyVoiceManifest = { languages: {} };
  if (!on) return out;
  for (const lang of languages) {
    const list = listFor(lang);
    if (list && Object.keys(list.clips).length > 0) out.languages[lang] = list;
  }
  return out;
}
