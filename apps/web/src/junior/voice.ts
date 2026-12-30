// The Junior tab's voice (junior-tab JT-4, JT-5): a reviewed recording of exactly the words when
// the page carries one, else the phone's voice (Voice VO-8, VO-9). Nothing is said when voice is
// off for the site, the organisation or this person, or when the phone can say nothing. Nothing
// is sent anywhere.
import { browserSpeaker } from './one-voice';
import { clipFor, hasSpeech } from '../guides/read-aloud';
import { clipSpeaker, type PageVoice } from '../voice/clip-speaker';
import { voiceOffForMe } from '../voice/module';
import { canPlayOpus } from '../voice/opus';

export interface JuniorVoice {
  /** True when these words can be said on this phone now. */
  canSay(words: string): boolean;
  /**
   * Says the words (stopping anything said before); does nothing when they can't be said. `done`
   * is called when they end, or at once when nothing is said (Bona stops talking, JT-d).
   */
  say(words: string, done?: () => void): void;
  cancel(): void;
}

/** The voice for an element carrying data-lang and data-voice (a PageVoice as JSON). */
export function juniorVoice(el: HTMLElement): JuniorVoice {
  const lang = el.dataset['lang'] ?? 'en';
  let voice: PageVoice | null = null;
  try {
    voice = JSON.parse(el.dataset['voice'] ?? 'null') as PageVoice | null;
  } catch {
    voice = null;
  }
  let offForMe = false;
  if (voice?.on) {
    try {
      voiceOffForMe(window.localStorage, window.sessionStorage, fetch, (off) => {
        offForMe = off;
      });
    } catch {
      // Storage blocked: nothing kept about the person, so the voice stays.
    }
  }
  const speech = hasSpeech();
  const speaker = clipSpeaker(browserSpeaker(lang), voice?.phrases ?? null, canPlayOpus());
  const canSay = (words: string) =>
    !!words && !!voice?.on && !offForMe && (speech || clipFor(voice, words) !== undefined);
  return {
    canSay,
    say(words, done) {
      if (!canSay(words)) {
        done?.();
        return;
      }
      speaker.cancel();
      speaker.speak(words, () => done?.());
    },
    cancel: () => speaker.cancel()
  };
}
