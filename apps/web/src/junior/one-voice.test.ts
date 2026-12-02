import { describe, expect, it } from 'vitest';
import {
  browserSpeaker,
  MAX_TALK_MS,
  oneVoice,
  PAUSE_MS,
  POLL_MS,
  SILENCE_WAIT_MS,
  type SpeechEngine,
  type VoiceEvent
} from './one-voice';

function makeClock() {
  let now = 0;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  const clock = {
    now: () => now,
    setTimeout: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.push({ at: now + ms, fn, id });
      return id;
    },
    clearTimeout: (id: unknown) => {
      const i = timers.findIndex((x) => x.id === id);
      if (i >= 0) timers.splice(i, 1);
    }
  };
  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = timers.filter((x) => x.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      now = Math.max(now, due.at);
      due.fn();
    }
    now = until;
  };
  return { clock, advance };
}

function setup() {
  let now = 0;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  const spoken: string[] = [];
  const pending: (() => void)[] = [];
  const events: VoiceEvent[] = [];
  const clock = {
    now: () => now,
    setTimeout: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.push({ at: now + ms, fn, id });
      return id;
    },
    clearTimeout: (id: unknown) => {
      const i = timers.findIndex((x) => x.id === id);
      if (i >= 0) timers.splice(i, 1);
    }
  };
  const speaker = {
    speak: (text: string, done: () => void) => {
      spoken.push(text);
      pending.push(done);
    },
    cancel: () => void (pending.length = 0),
    silent: () => silent
  };
  let silent = true;
  const desk = oneVoice(speaker, clock, (e) => events.push(e));
  const advance = (ms: number) => {
    now += ms;
    for (;;) {
      const due = timers.filter((x) => x.at <= now).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      due.fn();
    }
  };
  const finishTalking = () => pending.shift()?.();
  const setSilent = (v: boolean) => void (silent = v);
  return { desk, spoken, advance, finishTalking, events, setSilent };
}

/** True when a helper and a character were ever sounding at the same time. */
function overlapped(events: VoiceEvent[]): boolean {
  let helper = 0;
  let character = 0;
  for (const e of events) {
    if (e.who === 'helper') helper += e.at === 'start' ? 1 : -1;
    else character += e.at === 'start' ? 1 : -1;
    if (helper > 0 && character > 0) return true;
  }
  return false;
}

describe('one voice at a time (S-10)', () => {
  it('speaks at once when all is quiet', () => {
    const { desk, spoken } = setup();
    desk.helper('Rhino');
    expect(spoken).toEqual(['Rhino']);
  });

  it('waits for the story and every character sound, then a short pause', () => {
    const { desk, spoken, advance, events } = setup();
    desk.setPlaying(true);
    const line = desk.character();
    desk.helper('Not yet. Look at picture 3', 'result');
    expect(spoken).toEqual([]);
    desk.setPlaying(false);
    advance(1000);
    expect(spoken).toEqual([]);
    line();
    advance(PAUSE_MS - 1);
    expect(spoken).toEqual([]);
    advance(1);
    expect(spoken).toEqual(['Not yet. Look at picture 3']);
    expect(overlapped(events)).toBe(false);
  });

  it('speaks only the newest waiting message (S-10 f)', () => {
    const { desk, spoken, advance, finishTalking } = setup();
    desk.setPlaying(true);
    desk.helper('Saved', 'save');
    desk.helper('Saved again', 'save');
    desk.helper('Well done', 'result');
    expect(desk.waiting).toEqual(['Well done']);
    desk.setPlaying(false);
    advance(PAUSE_MS);
    expect(spoken).toEqual(['Well done']);
    finishTalking();
    advance(PAUSE_MS * 4);
    expect(spoken).toEqual(['Well done']);
  });

  it('a tap while a character sounds is spoken only if still the newest when quiet (S-10 f)', () => {
    const { desk, spoken, advance } = setup();
    const end = desk.character();
    desk.helper('Go right');
    desk.helper('Speak');
    end();
    advance(PAUSE_MS);
    expect(spoken).toEqual(['Speak']);
  });

  it('a character waits for the speech engine to be silent, at most 300 ms (S-10 e)', async () => {
    const { desk, advance, setSilent, events } = setup();
    desk.helper('Choose a voice');
    setSilent(false);
    const end = desk.character();
    let started = false;
    const ready = desk.ready().then(() => void (started = true));
    advance(100);
    await Promise.resolve();
    expect(started).toBe(false);
    setSilent(true);
    advance(25);
    await ready;
    expect(started).toBe(true);
    end();
    // A phone whose engine never says it's silent: the character starts after 300 ms anyway.
    setSilent(false);
    const again = desk.character();
    let late = false;
    const waited = desk.ready().then(() => void (late = true));
    advance(SILENCE_WAIT_MS - 30);
    await Promise.resolve();
    expect(late).toBe(false);
    advance(30);
    await waited;
    expect(late).toBe(true);
    again();
    expect(events.filter((e) => e.at === 'sound')).toHaveLength(2);
  });

  it('a character starting stops a helper message that is still talking', () => {
    const { desk, events } = setup();
    desk.helper('Choose a voice');
    const end = desk.character();
    end();
    expect(events.map((e) => `${e.who} ${e.at}`)).toEqual([
      'helper start',
      'helper end',
      'character start',
      'character end'
    ]);
    expect(overlapped(events)).toBe(false);
  });

  it('▶ again, Stop or leaving drops waiting messages', () => {
    const { desk, spoken, advance } = setup();
    desk.setPlaying(true);
    desk.helper('Not yet', 'result');
    desk.clear();
    desk.setPlaying(false);
    advance(PAUSE_MS * 4);
    expect(spoken).toEqual([]);
  });

  it('a helper message right after a character waits for the pause', () => {
    const { desk, spoken, advance } = setup();
    desk.character()();
    desk.helper('Kept');
    expect(spoken).toEqual([]);
    advance(PAUSE_MS);
    expect(spoken).toEqual(['Kept']);
  });
});

describe('the browser speaker counts the helper as talking until the engine is silent (S-10 d)', () => {
  /** A slow phone: "end" comes after 100 ms, the engine really talks for 1500 ms. */
  function slowEngine(clock: ReturnType<typeof makeClock>['clock']) {
    let until = 0;
    const engine: SpeechEngine = {
      get speaking() {
        return clock.now() < until;
      },
      pending: false,
      speak(u) {
        until = clock.now() + 1500;
        clock.setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 100);
      },
      cancel() {
        // A slow cancel: the engine keeps talking for another 200 ms.
        if (clock.now() < until) until = Math.min(until, clock.now() + 200);
      }
    };
    return engine;
  }
  const utterance = () =>
    ({ lang: '', onend: null, onerror: null }) as unknown as SpeechSynthesisUtterance;

  it('ignores an early "end" and waits for silence', () => {
    const { clock, advance } = makeClock();
    const engine = slowEngine(clock);
    const speaker = browserSpeaker('en-ZA', () => engine, clock, utterance);
    let done = false;
    speaker.speak('Not yet. Look at picture 3', () => void (done = true));
    advance(1000);
    expect(done).toBe(false);
    expect(speaker.silent()).toBe(false);
    advance(500 + POLL_MS);
    expect(done).toBe(true);
    expect(speaker.silent()).toBe(true);
  });

  it('gives up after 10 seconds on an engine that never goes quiet', () => {
    const { clock, advance } = makeClock();
    const engine: SpeechEngine = { speaking: true, pending: false, speak() {}, cancel() {} };
    const speaker = browserSpeaker('en-ZA', () => engine, clock, utterance);
    let done = false;
    speaker.speak('Well done', () => void (done = true));
    advance(MAX_TALK_MS - POLL_MS);
    expect(done).toBe(false);
    advance(POLL_MS);
    expect(done).toBe(true);
  });

  it('with no speech engine, finishes at once and is always silent', () => {
    const { clock } = makeClock();
    const speaker = browserSpeaker('en-ZA', () => undefined, clock, utterance);
    let done = false;
    speaker.speak('Hello', () => void (done = true));
    expect(done).toBe(true);
    expect(speaker.silent()).toBe(true);
  });
});
