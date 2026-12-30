import { describe, expect, it } from 'vitest';
import { TRIES_DEFAULT } from '../../../../packages/settings/src/site';
import { storedUserId } from '../account/client';
import {
  ADULT_SESSION_KEY,
  PREVIEW_FLAG,
  adultKept,
  TRY_LIMIT,
  TRY_LIMIT_DEFAULT,
  alwaysOpen,
  gateRuns,
  juniorLessonTryOrder,
  lessonPastTries,
  lessonTryOrder,
  pastTries,
  registeredHere,
  storyPastTries,
  tryIds,
  worldTryOrder,
  worldsPastTries
} from './tiers';
import { pickerGroups } from '../code/world-link';

const listed = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const store = (v: string | null) => ({ getItem: () => v });

describe('the Lessons list order for tries (AP-a2a)', () => {
  it('leaves out Junior lessons and keeps the loaded order', () => {
    const lessons = [
      { id: 'p1-a', data: { phase: 1 } },
      { id: 'j-a', data: { phase: 0 } },
      { id: 'p2-a', data: { phase: 2 } },
      { id: 'p1-b', data: { phase: 1 } }
    ];
    expect(lessonTryOrder(lessons)).toEqual(['p1-a', 'p2-a', 'p1-b']);
    expect(pastTries('j-a', lessonTryOrder(lessons), 1)).toBe(false);
    expect(pastTries('p2-a', lessonTryOrder(lessons), 1)).toBe(true);
  });
});

describe('the Junior lessons order for tries (AP-a2b1)', () => {
  const lessons = [
    { id: 'p1-a', data: { phase: 1, grades: [3] } },
    { id: 'j-g2', data: { phase: 0, grades: [2] } },
    { id: 'j-r', data: { phase: 0, grades: [0, 1] } },
    { id: 'j-g1', data: { phase: 0, grades: [1] } },
    { id: 'j-r2', data: { phase: 0, grades: [0] } },
    { id: 'p1-b', data: { phase: 1, grades: [4] } }
  ];

  it('is the Build list for school: by first grade, then the loaded order', () => {
    expect(juniorLessonTryOrder(lessons)).toEqual(['j-r', 'j-r2', 'j-g1', 'j-g2']);
  });

  it('counts each lesson in its own list', () => {
    const pastAt1 = (id: string) => {
      const lesson = lessons.find((l) => l.id === id);
      if (!lesson) throw new Error(id);
      return pastTries(
        id,
        lesson.data.phase === 0 ? juniorLessonTryOrder(lessons) : lessonTryOrder(lessons),
        1
      );
    };
    expect(pastAt1('j-r')).toBe(false);
    expect(pastAt1('j-g2')).toBe(true);
    expect(pastAt1('p1-a')).toBe(false);
    expect(pastAt1('p1-b')).toBe(true);
    // With the usual five, none of four Junior lessons or two others is past.
    for (const l of lessons) expect(lessonPastTries(l, lessons)).toBe(false);
  });
});

describe('Junior stories (AP-a2b2)', () => {
  const order = ['a', 'b', 'c', 'd', 'e', 'say-no', 'f', 'g'];
  it('tries the first five, leaves Say no open and counts it in none', () => {
    expect(order.filter((id) => storyPastTries(id, order))).toEqual(['f', 'g']);
    expect(storyPastTries('say-no', order, 0)).toBe(false);
  });
});

describe('simulator worlds (AP-a2b3)', () => {
  const groups = [
    { worlds: [{ id: 's1' }, { id: 's2' }, { id: 's3' }] },
    { worlds: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }] }
  ];
  it("counts in the World list's order: season courses first, then the rest", () => {
    expect(worldTryOrder(groups)).toEqual(['s1', 's2', 's3', 'a', 'b', 'c', 'd']);
    expect([...worldsPastTries(groups)]).toEqual(['c', 'd']);
    expect(worldsPastTries(groups, 7).size).toBe(0);
  });
  it("follows the editor's own grouping", () => {
    const w = (id: string) => ({ id }) as never;
    const season = { season: { id: 'x', courses: { a: 's1', b: 's2' } } } as never;
    const order = worldTryOrder(pickerGroups([w('a'), w('s1'), w('s2'), w('b')], [season]));
    expect(order).toEqual(['s1', 's2', 'a', 'b']);
  });
});

describe('the tries (AP-1, AP-4)', () => {
  it('are the first five in the listed order', () => {
    expect(TRY_LIMIT).toBe(5);
    expect([...tryIds(listed)]).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(pastTries('e', listed)).toBe(false);
    expect(pastTries('f', listed)).toBe(true);
    expect(pastTries('g', listed)).toBe(true);
  });

  it("use the settings' default when the build gives no limit (AP-a3a)", () => {
    expect(TRY_LIMIT_DEFAULT).toBe(TRIES_DEFAULT);
  });

  it('follow the limit, and a bad limit opens nothing', () => {
    expect(pastTries('c', listed, 2)).toBe(true);
    expect([...tryIds(listed, 0)]).toEqual([]);
    expect([...tryIds(listed, -1)]).toEqual([]);
    expect([...tryIds(listed, 2.5)]).toEqual([]);
  });

  it('never gate an item that is not in the list', () => {
    expect(pastTries('z', listed)).toBe(false);
  });
});

describe('always open (AP-2)', () => {
  it('keeps Stay safe, privacy, impact, help and enrolment open, in any language', () => {
    for (const p of ['/cyber/', '/cyber/scams/', '/zu/cyber/scams/', '/privacy/', '/impact/'])
      expect(alwaysOpen(p)).toBe(true);
    for (const p of ['/security/', '/help-at-home/', '/enrol/', '/account/', '/me/'])
      expect(alwaysOpen(p)).toBe(true);
  });

  it('does not open the libraries', () => {
    for (const p of ['/lessons/p1-crank-01/', '/machines/gear/', '/zu/electronics/led/'])
      expect(alwaysOpen(p)).toBe(false);
  });
});

describe('registered on this phone', () => {
  it('is an adult’s kept session or any learner signed in here', async () => {
    expect(await registeredHere({ adult: () => 'u1', learners: async () => 0 })).toBe(true);
    expect(await registeredHere({ adult: () => null, learners: async () => 2 })).toBe(true);
    expect(await registeredHere({ adult: () => null, learners: async () => 0 })).toBe(false);
  });

  it('counts a failure as not registered', async () => {
    const throws = () => {
      throw new Error('blocked');
    };
    expect(await registeredHere({ adult: throws, learners: async () => 1 })).toBe(true);
    expect(
      await registeredHere({ adult: () => null, learners: () => Promise.reject(new Error('x')) })
    ).toBe(false);
  });
});

describe('the gate runs', () => {
  it('when the switch is on', () => {
    expect(gateRuns(true, false, null)).toBe(true);
  });

  it('on the drafts site only with the owner’s preview flag', () => {
    expect(gateRuns(false, true, store('1'))).toBe(true);
    expect(gateRuns(false, true, store(null))).toBe(false);
    expect(gateRuns(false, false, store('1'))).toBe(false);
    expect(
      gateRuns(false, true, {
        getItem: () => {
          throw new Error('blocked');
        }
      })
    ).toBe(false);
    expect(PREVIEW_FLAG).toBe('rfa-try-preview');
  });
});

describe('the adult’s kept session', () => {
  it('reads the same as the account client', () => {
    for (const raw of [JSON.stringify({ userId: 'u1' }), JSON.stringify({}), 'not json', null]) {
      const storage = { getItem: (k: string) => (k === ADULT_SESSION_KEY ? raw : null) };
      expect(adultKept(storage)).toBe(storedUserId(storage));
    }
    expect(adultKept({ getItem: () => JSON.stringify({ userId: 'u1' }) })).toBe('u1');
  });
});
