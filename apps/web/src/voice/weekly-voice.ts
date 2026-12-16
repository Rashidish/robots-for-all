// Voice VO-d2b (docs/specs/voice.md §4.4): what the parent's inbox gets for the weekly question's
// voice note, and how it speaks one message: the reviewed clip of exactly its words when there is
// one (voice/weekly.ts), else the phone's own voice in the message's language. Nothing is sent.
import { browserSpeaker, type Speaker } from '../junior/one-voice';
import { clipSpeaker, type Clips } from './clip-speaker';
import { canPlayOpus } from './opus';
import { voiceText } from './text';

export interface WeeklyVoice extends Clips {
  /** A clip was made with AI: the inbox says so beside it. */
  ai: boolean;
}

/** True when the words have a reviewed recording. */
export const hasClip = (voice: WeeklyVoice, text: string): boolean =>
  voiceText(text) in voice.clips;

/** The speaker for a message in `lang`: its clip, else the phone. */
export const weeklySpeaker = (
  voice: WeeklyVoice,
  lang: string,
  phone: Speaker = browserSpeaker(lang)
): Speaker => clipSpeaker(phone, voice, canPlayOpus());
