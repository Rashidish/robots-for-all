// Voice VO-c1 (docs/specs/voice.md VO-7, VO-9): a speaker for Junior's "one voice at a time" desk
// (junior/one-voice.ts) that plays a phrase's reviewed recording when there is one and otherwise
// lets the phone's own voice say it. The recording is an ordinary file on our domain, so the
// service worker keeps it once played. Nothing else changes: the desk still waits for silence.
import type { Speaker } from '../junior/one-voice';
import { voiceText } from './text';

export interface Clips {
  clips: Record<string, { audio: string; mp3?: string }>;
}

export interface Player {
  play(): Promise<void>;
  pause(): void;
  onended: (() => void) | null;
  onerror: (() => void) | null;
}

/** The phone's audio element behind the small Player the speaker needs. */
function audioPlayer(src: string): Player {
  const audio = new Audio(src);
  const player: Player = {
    play: () => audio.play(),
    pause: () => audio.pause(),
    onended: null,
    onerror: null
  };
  audio.onended = () => player.onended?.();
  audio.onerror = () => player.onerror?.();
  return player;
}

export function clipSpeaker(
  phone: Speaker,
  phrases: Clips | null,
  opus: boolean,
  makePlayer: (src: string) => Player = audioPlayer
): Speaker {
  let playing: Player | null = null;
  let finish: (() => void) | null = null;
  // Stopping a clip ends its turn, as cancelling the phone's voice does.
  const stop = () => {
    const p = playing;
    const f = finish;
    playing = null;
    finish = null;
    if (p) {
      p.onended = null;
      p.onerror = null;
      p.pause();
    }
    f?.();
  };
  return {
    speak(text, done) {
      const clip = phrases?.clips[voiceText(text)];
      if (!clip) return phone.speak(text, done);
      stop();
      phone.cancel();
      const p = makePlayer(opus || !clip.mp3 ? clip.audio : clip.mp3);
      playing = p;
      let over = false;
      const end = () => {
        if (over) return;
        over = true;
        if (playing === p) {
          playing = null;
          finish = null;
        }
        done();
      };
      finish = end;
      // A clip that can't play (offline before it was kept) is said by the phone instead.
      const fallback = () => {
        if (over) return;
        over = true;
        if (playing === p) {
          playing = null;
          finish = null;
        }
        phone.speak(text, done);
      };
      p.onended = end;
      p.onerror = fallback;
      p.play().catch(fallback);
    },
    cancel() {
      stop();
      phone.cancel();
    },
    silent() {
      return playing === null && phone.silent();
    }
  };
}

/** What a Junior page hands its script (VO-c): the voice switch and its reviewed phrases. */
export interface PageVoice {
  on: boolean;
  phrases: (Clips & { ai: boolean }) | null;
}
