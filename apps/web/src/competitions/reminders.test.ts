// Event builder EV-81 (EV-ME-b): reminders to the learner in the app only.
import { describe, expect, it } from 'vitest';
import { anyEventsOn, EVENTS_ON_STORE, eventsOnFor, noteEventsOn } from './events-on';
import {
  askReminders,
  myEventHref,
  newestPerEvent,
  type Reminder,
  reminderKey,
  soundOn
} from './reminders';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    raw: m
  };
};
const r = (id: number, event: string, kind: Reminder['kind'], min: number): Reminder => ({
  id,
  event,
  name: 'Robot Day',
  kind,
  arena: 1,
  run: 1,
  at: new Date(Date.UTC(2027, 2, 6, 8, min)).toISOString()
});

describe('events on, per learner on this phone', () => {
  it('asks only while a learner has an event on, for 12 hours', () => {
    const s = memory();
    const now = 1_000_000;
    expect(anyEventsOn(s, now)).toBe(false);
    noteEventsOn(s, 'a', true, now);
    expect(anyEventsOn(s, now)).toBe(true);
    expect(eventsOnFor(s, 'a', now)).toBe(true);
    expect(eventsOnFor(s, 'b', now)).toBe(false);
    expect(anyEventsOn(s, now + 13 * 3_600_000)).toBe(false);
    noteEventsOn(s, 'a', false, now);
    expect(anyEventsOn(s, now)).toBe(false);
  });

  it('survives a broken or blocked store', () => {
    const s = memory();
    s.raw.set(EVENTS_ON_STORE, '{not json');
    expect(anyEventsOn(s)).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      }
    };
    expect(() => noteEventsOn(blocked, 'a', true)).not.toThrow();
    expect(anyEventsOn(null)).toBe(false);
  });
});

describe('the banner', () => {
  it('shows the newest reminder of each event only', () => {
    const list = [r(1, 'e1', 'on_deck', 0), r(2, 'e1', 'next', 5), r(3, 'e2', 'on_deck', 3)];
    expect(newestPerEvent(list).map((x) => x.id)).toEqual([2, 3]);
  });

  it('words each kind and opens My event', () => {
    expect(reminderKey('next')).toBe('learner_reminder_next');
    expect(reminderKey('on_deck')).toBe('learner_reminder_on_deck');
    expect(myEventHref('abc')).toBe('/competitions/my-event/?c=abc');
  });

  it('keeps the sound on unless the learner turned it off', () => {
    const s = memory();
    expect(soundOn(s)).toBe(true);
    s.setItem('rfa-reminder-sound', 'off');
    expect(soundOn(s)).toBe(false);
  });

  it('asks with the learner session, and gives null offline', async () => {
    const seen: string[] = [];
    const ok = (async (url: string, init?: RequestInit) => {
      seen.push(`${url} ${(init?.headers as Record<string, string>)['authorization']}`);
      return new Response(JSON.stringify({ on: true, new: [r(1, 'e1', 'next', 0)] }));
    }) as typeof fetch;
    expect(await askReminders('tok', ok)).toMatchObject({ on: true, new: [{ id: 1 }] });
    expect(seen).toEqual(['/db/rest/v1/rpc/my_event_reminders Bearer tok']);
    const down = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    expect(await askReminders('tok', down)).toBeNull();
    const adult = (async () => new Response('null')) as typeof fetch;
    expect(await askReminders('tok', adult)).toBeNull();
  });
});
