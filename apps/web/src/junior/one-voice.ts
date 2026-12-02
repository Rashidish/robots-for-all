// One voice at a time (junior-stories spec S-10, owner review and retest 2026-11-30): the helper
// voice that gives directions and advice never talks over a character. While a story plays, or a
// character's recorded line, ready-made sound or voice preview is still sounding, helper messages
// wait; they play only after the last character sound has finished, plus a short pause. Only the
// newest waiting message is spoken (S-10 f). A character's turn is reserved before anything loads
// (b); it stops a helper message that is still talking and waits for the phone's speech engine to
// go silent before its sound starts (e). The helper counts as talking until the speech engine
// reports silence, not a time guessed from the message's length (d). The same desk serves the
// Junior grid page (the robot's beep is its "character").

/** The pause after the last character sound before a waiting helper message plays. */
export const PAUSE_MS = 500;
/** After cancelling the helper, a character waits at most this long for the speech engine (e). */
export const SILENCE_WAIT_MS = 300;
/** How often the speech engine is asked whether it is still speaking (d). */
export const POLL_MS = 100;
/** A helper message counts as finished after this long, whatever the speech engine says (d). */
export const MAX_TALK_MS = 10_000;

export interface Speaker {
  /** Speaks; calls `done` when the speech engine is silent again (or failed). */
  speak(text: string, done: () => void): void;
  cancel(): void;
  /** True when the speech engine has nothing to say (no engine: always true). */
  silent(): boolean;
}

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}

/**
 * Who is sounding, for tests that check two never sound at once. A character "starts" when its
 * turn is reserved; "sound" is when its sound really begins, after the speech engine is silent.
 */
export type VoiceEvent = { who: 'helper' | 'character'; at: 'start' | 'sound' | 'end'; t: number };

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
     * quick taps stay snappy); otherwise it waits, replacing any message already waiting: only
     * the newest is spoken when all is quiet (S-10 f). `kind` is kept for the callers' sake.
     */
    helper(text: string, kind = 'other'): void {
      queue.clear();
      if (quiet() && clock.now() >= lastCharacterEnd + PAUSE_MS) {
        talk(text);
        return;
      }
      queue.set(kind, text);
      kick();
    },
    /**
     * A character's turn, reserved now, before its line loads (S-10 b): helper messages wait from
     * this moment. Call the returned function when its sound has ended.
     */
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
    /**
     * Resolves when the speech engine is silent, or after SILENCE_WAIT_MS: a character calls this
     * after reserving its turn and before its sound starts (S-10 e).
     */
    ready(): Promise<void> {
      const start = clock.now();
      return new Promise((resolve) => {
        const check = () => {
          if (speaker.silent() || clock.now() - start >= SILENCE_WAIT_MS) {
            note('character', 'sound');
            resolve();
          } else clock.setTimeout(check, 25);
        };
        check();
      });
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

/** The part of the browser's speech engine the speaker uses (a fake in tests). */
export interface SpeechEngine {
  readonly speaking: boolean;
  readonly pending: boolean;
  speak(u: SpeechSynthesisUtterance): void;
  cancel(): void;
}

/**
 * The browser's speech. A message is finished when the engine reports silence, checked every
 * POLL_MS, at most MAX_TALK_MS (S-10 d): some phones say an utterance ended while still talking,
 * or never say so at all.
 */
export function browserSpeaker(
  lang: string,
  engine: () => SpeechEngine | undefined = () =>
    'speechSynthesis' in globalThis ? globalThis.speechSynthesis : undefined,
  clock: Clock = browserClock,
  utterance: (text: string) => SpeechSynthesisUtterance = (text) =>
    new SpeechSynthesisUtterance(text)
): Speaker {
  return {
    speak(text, done) {
      const synth = engine();
      if (!synth) return done();
      let finished = false;
      const end = () => {
        if (!finished) {
          finished = true;
          done();
        }
      };
      const start = clock.now();
      // The engine may not have started yet on the first check: wait for one poll first.
      const check = () => {
        if (finished) return;
        const quiet = !synth.speaking && !synth.pending;
        if ((quiet && clock.now() - start >= POLL_MS) || clock.now() - start >= MAX_TALK_MS)
          return end();
        clock.setTimeout(check, POLL_MS);
      };
      try {
        const u = utterance(text);
        u.lang = lang;
        // An error ends it at once; "end" only once the engine is really silent.
        u.onerror = end;
        u.onend = () => {
          if (!synth.speaking && !synth.pending) end();
        };
        synth.cancel();
        synth.speak(u);
      } catch {
        return end();
      }
      clock.setTimeout(check, POLL_MS);
    },
    cancel() {
      try {
        engine()?.cancel();
      } catch {
        // No voice on this phone.
      }
    },
    silent() {
      try {
        const synth = engine();
        return !synth || (!synth.speaking && !synth.pending);
      } catch {
        return true;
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
