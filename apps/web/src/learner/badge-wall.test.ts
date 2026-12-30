import { describe, expect, it } from 'vitest';
import type { BadgeRecord, LessonFacts } from '../../../../packages/badges/src/badge';
import {
  isJunior,
  LATER_SHOWN,
  laterBadges,
  MAX_NEXT,
  nextBadges,
  readCopy,
  saveCopy,
  shownAwards,
  todoKey,
  wall
} from './badge-wall';

const lessons: LessonFacts[] = [
  { id: 'p1-lever-01', phase: 1, mechanism: 'lever' },
  { id: 'p1-lever-02', phase: 1, mechanism: 'lever' },
  { id: 'p1-crank-01', phase: 1, mechanism: 'crank' },
  { id: 'p2-motor-01', phase: 2, mechanism: 'motor' }
];
const boxes = { 'p1-lever-01-aaaaaa': 4, 'p1-crank-01-bbbbbb': 4 };
const rec = (lesson: string, code: string, at = '2026-12-01T10:00:00Z'): BadgeRecord => ({
  lesson_id: lesson,
  sheet_code: code,
  steps_done: 4,
  i_can: [true, true],
  built_working: true,
  recorded_at: at
});

describe('the earned wall (BW-1)', () => {
  it('lists newest first and glows only what came after the last visit', () => {
    const w = wall(
      [
        { badge_id: 'first-build', awarded_at: '2026-12-01T10:00:00Z' },
        { badge_id: 'lever-master', awarded_at: '2026-12-10T10:00:00Z' }
      ],
      '2026-12-05T00:00:00Z'
    );
    expect(w.map((b) => [b.badge_id, b.fresh])).toEqual([
      ['lever-master', true],
      ['first-build', false]
    ]);
  });

  it('nothing glows on the very first visit', () => {
    expect(wall([{ badge_id: 'i-can', awarded_at: '2026-12-01T10:00:00Z' }], null)[0]?.fresh).toBe(
      false
    );
  });
});

describe('next badges (BW-2)', () => {
  const badges = [
    { id: 'first-build', rule: { kind: 'lessons_done' as const, count: 1 } },
    { id: 'lever-master', rule: { kind: 'mechanism_done' as const, mechanism: 'lever' } },
    { id: 'cardboard-builder', rule: { kind: 'phase_done' as const, phase: 1 as const, count: 3 } },
    { id: 'curious-parent', rule: { kind: 'parent' as const } }
  ];

  it('skips earned and grown-up badges, nearest first, with the first lesson to open', () => {
    const next = nextBadges(
      badges,
      new Set(['first-build']),
      [rec('p1-lever-01', 'p1-lever-01-aaaaaa')],
      boxes,
      lessons
    );
    expect(next).toEqual([
      { id: 'lever-master', kind: 'mechanism_done', left: 1, lesson: 'p1-lever-02' },
      { id: 'cardboard-builder', kind: 'phase_done', left: 2, phase: 1, lesson: 'p1-lever-02' }
    ]);
  });

  it('shows at most six', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      id: `b-${String.fromCharCode(97 + i)}`,
      rule: { kind: 'lessons_done' as const, count: i + 1 }
    }));
    expect(nextBadges(many, new Set(), [], boxes, lessons)).toHaveLength(MAX_NEXT);
  });

  it('a sheet with boxes left open does not count', () => {
    const half = { ...rec('p1-crank-01', 'p1-crank-01-bbbbbb'), steps_done: 2 };
    expect(nextBadges(badges.slice(0, 1), new Set(), [half], boxes, lessons)[0]).toMatchObject({
      left: 1,
      lesson: 'p1-lever-01'
    });
  });

  it('words keys per rule kind', () => {
    expect(todoKey('phase_done')).toBe('badge_wall_todo_phase_done');
  });
});

describe('Junior and the offline copy (BW-3, BW-10)', () => {
  it('Grades R to 2 are Junior', () => {
    expect([0, 2, 3, null].map(isJunior)).toEqual([true, true, false, false]);
  });

  it('keeps one copy per learner and survives bad storage', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    };
    saveCopy(storage, 'a', { awards: [], grade: 1, records: [], seenAt: '2026-12-01' });
    expect(readCopy(storage, 'a').grade).toBe(1);
    expect(readCopy(storage, 'b')).toEqual({ awards: [], grade: null, records: [], seenAt: null });
    data.set('rfa-badge-wall-c', '{not json');
    expect(readCopy(storage, 'c').awards).toEqual([]);
    expect(readCopy(null, 'a').awards).toEqual([]);
  });
});

describe('later badges in grey (APR-18)', () => {
  const rules = [
    { id: 'first-build', rule: { kind: 'lessons_done' as const, count: 1 } },
    { id: 'lever-master', rule: { kind: 'mechanism_done' as const, mechanism: 'lever' } },
    { id: 'cardboard-builder', rule: { kind: 'phase_done' as const, phase: 1 as const, count: 3 } },
    { id: 'adventure-one', rule: { kind: 'chapter_done' as const, chapter: 'g3-4' } }
  ];
  it('lists every badge not earned and not next, in the badges’ order, with what is left', () => {
    const later = laterBadges(
      rules,
      new Set(['first-build']),
      [{ id: 'lever-master' }],
      [rec('p1-lever-01', 'p1-lever-01-aaaaaa')],
      boxes,
      lessons
    );
    expect(later).toEqual([
      { id: 'cardboard-builder', kind: 'phase_done', left: 2, phase: 1 },
      { id: 'adventure-one', kind: 'chapter_done', left: null }
    ]);
  });
  it('the first 12 are shown before See all', () => expect(LATER_SHOWN).toBe(12));
  it('shows the fetched awards, else the copy kept on the phone', () => {
    const kept = { awards: [{ badge_id: 'i-can', awarded_at: '2026-12-01T10:00:00Z' }] };
    expect(shownAwards([], kept)).toEqual(kept.awards);
    const fresh = [{ badge_id: 'first-build', awarded_at: '2026-12-02T10:00:00Z' }];
    expect(shownAwards(fresh, kept)).toEqual(fresh);
  });
});
