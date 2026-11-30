import { describe, expect, it } from 'vitest';
import { oneVoice, PAUSE_MS, type VoiceEvent } from './one-voice';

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
    cancel: () => void (pending.length = 0)
  };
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
  return { desk, spoken, advance, finishTalking, events };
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

  it('keeps only the newest message of each kind', () => {
    const { desk, spoken, advance, finishTalking } = setup();
    desk.setPlaying(true);
    desk.helper('Saved', 'save');
    desk.helper('Saved again', 'save');
    desk.helper('Well done', 'result');
    expect(desk.waiting).toEqual(['Saved again', 'Well done']);
    desk.setPlaying(false);
    advance(PAUSE_MS);
    expect(spoken).toEqual(['Saved again']);
    finishTalking();
    advance(PAUSE_MS);
    expect(spoken).toEqual(['Saved again', 'Well done']);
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
