// Read aloud in the guides (guides spec GD-6, Voice VO-8, VO-9, VO-11): every step of a tour or
// How do I…? walkthrough, and a panel's hint line, can be read aloud in the page's language. A
// reviewed recording of exactly the step's words plays when the phrase list has one (the VO-c1
// phrase lists, content/voice/phrases/<lang>.json); otherwise the phone's own voice reads it.
// The button is hidden when the voice module is off (site switch `voice`, or the person's
// organisation switched it off) and when the phone has no voice and no recording of the words.
// Nothing is sent anywhere and nothing is counted. Browser-safe: no build-time imports.
import type { Speaker } from '../junior/one-voice';
import type { Clips, PageVoice } from '../voice/clip-speaker';
import { voiceText } from '../voice/text';

/** What a tool's page hands its guides: the voice switch, its reviewed phrases and the language. */
export interface GuideVoice extends PageVoice {
  lang: string;
}

/** The reviewed recording of exactly these words, if there is one. */
export function clipFor(
  voice: Pick<PageVoice, 'phrases'> | null,
  text: string
): Clips['clips'][string] | undefined {
  return voice?.phrases?.clips[voiceText(text)];
}

/**
 * Is the read-aloud button shown for these words? Only with the voice module on (and not switched
 * off for the person), and only when something can say them: the phone's voice or a recording.
 */
export function canRead(
  voice: GuideVoice | null,
  text: string,
  speech: boolean,
  offForMe: boolean
): boolean {
  if (!voice?.on || offForMe || !voiceText(text)) return false;
  return speech || clipFor(voice, text) !== undefined;
}

/** Which voice would read the words, for the label beside the button (VO-8, VO-9). */
export function readBy(voice: GuideVoice | null, text: string): 'ai' | 'recording' | 'phone' {
  if (!clipFor(voice, text)) return 'phone';
  return voice?.phrases?.ai ? 'ai' : 'recording';
}

/** Does this phone have a speech engine? */
export function hasSpeech(scope: object = globalThis): boolean {
  return 'speechSynthesis' in scope && 'SpeechSynthesisUtterance' in scope;
}

/**
 * Only the recordings of words the guides can say, so the page carries no other phrases. `texts`
 * are the steps, hints and the words a guide ends with, already in the page's language.
 */
export function guidePhrases(
  phrases: PageVoice['phrases'],
  texts: readonly string[]
): PageVoice['phrases'] {
  if (!phrases) return null;
  const wanted = new Set(texts.map(voiceText));
  const clips = Object.fromEntries(
    Object.entries(phrases.clips).filter(([words]) => wanted.has(words))
  );
  return Object.keys(clips).length ? { ai: phrases.ai, clips } : null;
}

/**
 * One reading at a time: reading new words, or stopping, ends the one before, and `done` is
 * called only for the reading still current (a step changed or a guide closed is not "done").
 */
export function stepReader(speaker: Speaker) {
  let current = 0;
  let next = 1;
  return {
    read(text: string, done: () => void): void {
      // The reading before ends without its `done` (it is no longer current when it stops).
      const was = current;
      current = 0;
      if (was) speaker.cancel();
      const id = next++;
      current = id;
      speaker.speak(text, () => {
        if (current !== id) return;
        current = 0;
        done();
      });
    },
    stop(): void {
      if (!current) return;
      current = 0;
      speaker.cancel();
    },
    get reading(): boolean {
      return current !== 0;
    }
  };
}

export type StepReader = ReturnType<typeof stepReader>;
