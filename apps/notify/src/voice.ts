// Voice VO-d2c (docs/specs/voice.md §4.4): the weekly question as a voice note on WhatsApp. A
// template can't carry audio, so the note goes only when the parent taps *Listen*: the database
// says what the message said (`notify_voice_note`, migration 0401), and the site's own list of
// reviewed recordings (`/home-voice.json`, built with the site) gives the recording of exactly
// those words. An edited question has no recording until a new one is reviewed (VO-5), and the
// parent is told there is none yet; the phone's own voice isn't available on WhatsApp.

interface Clip {
  audio: string;
  mp3?: string;
}
export interface VoiceManifest {
  languages: Record<string, { clips: Record<string, Clip> } | undefined>;
}

/** The text as a voice reads it (the same as the site's `voice/text.ts`). */
export const voiceText = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim();

/**
 * The full link to the recording of `body` in `language`, or null. Meta plays Ogg Opus, MP3 and
 * M4A; a bare `.opus` file goes as its MP3 when there is one.
 */
export function voiceNoteLink(
  manifest: VoiceManifest,
  body: string,
  language: string,
  site: string
): string | null {
  const clip = manifest.languages[language]?.clips[voiceText(body)];
  if (!clip?.audio) return null;
  const file = /\.opus$/.test(clip.audio) && clip.mp3 ? clip.mp3 : clip.audio;
  try {
    const url = new URL(file, `${site.replace(/\/$/, '')}/`);
    // Only our own domain (CLAUDE.md §2.2).
    return url.origin === new URL(site).origin ? url.toString() : null;
  } catch {
    return null;
  }
}
