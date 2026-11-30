// One voice at a time (junior-stories spec S-10, owner review 2026-11-30): the helper voice that
// gives directions and advice never talks over a character. While a story plays, or a character's
// recorded line, ready-made sound or voice preview is still sounding, helper messages wait; they
// play only after the last character sound has finished, plus a short pause. Only the newest
// message of each kind is kept. A character starting to speak stops a helper message that is still
// talking. The same desk serves the Junior grid page (the robot's beep is its "character").

/** The pause after the last character sound before a waiting helper message plays. */
export const PAUSE_MS = 500;

export interface Speaker {
  /** Speaks; calls `done` when finished (or failed). */
  speak(text: string, done: () => void): void;
  cancel(): void;
}

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

/** Who is sounding, for tests that check two never sound at once. */
export type VoiceEvent = { who: 'helper' | 'character'; at: 'start' | 'end'; t: number };

export function oneVoice(speaker: Speaker, clock: Clock, log?: (e: VoiceEvent) => void) {
  let characters = 0;
  let playing = false;
  let talking = 0; // the helper message now talking (0: none)
  let lastCharacterEnd = -Infinity;
  let timer: unknown = null;
  let nextTalk = 1;
  const queue = new Map<string, string>();
  const note = (who: VoiceEvent['who'], at: VoiceEvent['at']) => log?.({ who, at, t: clock.now() });

  const quiet = () => characters === 0 && !playing;
  const stopTalking = () => {
    if (!talking) return;
    talking = 0;
    speaker.cancel();
    note('helper', 'end');
  };
  const talk = (text: string) => {
    stopTalking();
    const id = nextTalk++;
    talking = id;
    note('helper', 'start');
    speaker.speak(text, () => {
      if (talking !== id) return;
      talking = 0;
      note('helper', 'end');
      kick();
    });
  };
  /** Plays the next waiting message once all is quiet and the pause has passed. */
  function kick() {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
    if (!quiet() || talking || queue.size === 0) return;
    const wait = Math.max(0, lastCharacterEnd + PAUSE_MS - clock.now());
    timer = clock.setTimeout(() => {
      timer = null;
      if (!quiet() || talking) return;
      const first = queue.entries().next().value as [string, string] | undefined;
      if (!first) return;
      queue.delete(first[0]);
      talk(first[1]);
    }, wait);
  }

  return {
    /**
     * A helper message. When all is quiet it speaks now (replacing an earlier helper message, so
     * quick taps stay snappy); otherwise it waits, and replaces any waiting message of its kind.
     */
    helper(text: string, kind = 'other'): void {
      queue.delete(kind);
      if (quiet() && clock.now() >= lastCharacterEnd + PAUSE_MS) {
        talk(text);
        return;
      }
      queue.set(kind, text);
      kick();
    },
    /** A character starts sounding; call the returned function when it ends. */
    character(): () => void {
      characters++;
      stopTalking();
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
      note('character', 'start');
      let ended = false;
      return () => {
        if (ended) return;
        ended = true;
        characters--;
        lastCharacterEnd = clock.now();
        note('character', 'end');
        kick();
      };
    },
    /** A story or program is playing: helper messages wait until it ends. */
    setPlaying(on: boolean): void {
      playing = on;
      if (!on) kick();
    },
    /** ▶ again, Stop or leaving: waiting messages are dropped (and a talking one stops). */
    clear(): void {
      queue.clear();
      if (timer !== null) clock.clearTimeout(timer);
      timer = null;
      stopTalking();
    },
    get waiting(): string[] {
      return [...queue.values()];
    }
  };
}

export type OneVoice = ReturnType<typeof oneVoice>;

/**
 * The browser's speech, with a safety end: some phones never say an utterance has finished, so
 * it counts as finished after a time that fits its length.
 */
export function browserSpeaker(lang: string): Speaker {
  return {
    speak(text, done) {
      let finished = false;
      const end = () => {
        if (!finished) {
          finished = true;
          done();
        }
      };
      setTimeout(end, Math.max(1500, text.length * 90));
      if (!('speechSynthesis' in window)) return end();
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        u.onend = end;
        u.onerror = end;
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
      } catch {
        end();
      }
    },
    cancel() {
      try {
        speechSynthesis.cancel();
      } catch {
        // No voice on this phone.
      }
    }
  };
}

/** The real clock, and the log a browser test can switch on with window.rfaVoiceLog = []. */
export const browserClock: Clock = {
  now: () => performance.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>)
};
export const browserLog = (e: VoiceEvent): void => {
  (window as unknown as { rfaVoiceLog?: VoiceEvent[] }).rfaVoiceLog?.push(e);
};
