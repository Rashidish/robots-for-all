import { describe, expect, it } from 'vitest';
import {
  type ChallengeFacts,
  checkBadge,
  earns,
  type LessonFacts,
  type LessonResult,
  type Rule,
  stillToDo
} from './badge';

const lessons: LessonFacts[] = [
  { id: 'p1-lever-01', phase: 1, mechanism: 'lever' },
  { id: 'p1-lever-02', phase: 1, mechanism: 'lever' },
  { id: 'p1-crank-01', phase: 1, mechanism: 'crank' },
  { id: 'p2-motor-01', phase: 2, mechanism: 'motor' },
  { id: 'p2-python-01', phase: 2, mechanism: 'display', stage: 1 },
  { id: 'p2-python-02', phase: 2, mechanism: 'buttons', stage: 1 },
  { id: 'p3-python-01', phase: 3, mechanism: 'sensor-control', stage: 4 }
];
const ok = {
  id: 'lever-master',
  rule: { kind: 'mechanism_done', mechanism: 'lever' },
  status: 'draft',
  ai_generated: true,
  reviewed_by: null
};
const r = (lesson: string, done = true, allYes = true): LessonResult => ({ lesson, done, allYes });

describe('badge files', () => {
  it('accepts a good badge and says what is wrong with a bad one', () => {
    expect(checkBadge(ok, lessons)).toEqual([]);
    const paths = (spec: unknown) => checkBadge(spec, lessons).map((p) => p.path);
    expect(paths({ ...ok, id: 'Lever Master' })).toContain('$.id');
    expect(paths({ ...ok, id: 'phase-1' })).toContain('$.id');
    expect(paths({ ...ok, status: 'published' })).toContain('$.reviewed_by');
    expect(paths({ ...ok, extra: 1 })).toContain('$.extra');
    expect(paths({ ...ok, rule: { kind: 'mechanism_done', mechanism: 'warp-drive' } })).toContain(
      '$.rule.mechanism'
    );
    expect(paths({ ...ok, rule: { kind: 'phase_done', phase: 2, count: 5 } })).toContain(
      '$.rule.count'
    );
    expect(paths({ ...ok, rule: { kind: 'lessons_done', count: 0 } })).toContain('$.rule.count');
    expect(paths({ ...ok, rule: { kind: 'magic' } })).toContain('$.rule.kind');
  });

  it('parent badges: one of the four the database awards, with the rule kind parent', () => {
    const parent = { ...ok, id: 'home-builder', audience: 'parent', rule: { kind: 'parent' } };
    expect(checkBadge(parent, lessons)).toEqual([]);
    const paths = (spec: unknown) => checkBadge(spec, lessons).map((p) => p.path);
    expect(paths({ ...parent, id: 'super-parent' })).toContain('$.id');
    expect(paths({ ...parent, audience: 'teacher' })).toContain('$.audience');
    expect(paths({ ...parent, rule: { kind: 'lessons_done', count: 1 } })).toContain('$.rule.kind');
    expect(paths({ ...ok, rule: { kind: 'parent' } })).toContain('$.rule.kind');
    expect(earns({ kind: 'parent' }, [r('p1-lever-01')], lessons)).toBe(false);
  });

  it('maker badges: one the database awards from the project library, with the rule kind maker', () => {
    const maker = { ...ok, id: 'featured-maker', audience: 'maker', rule: { kind: 'maker' } };
    expect(checkBadge(maker, lessons)).toEqual([]);
    const paths = (spec: unknown) => checkBadge(spec, lessons).map((p) => p.path);
    expect(paths({ ...maker, id: 'super-maker' })).toContain('$.id');
    expect(paths({ ...maker, rule: { kind: 'parent' } })).toContain('$.rule.kind');
    expect(paths({ ...maker, rule: { kind: 'maker', count: 1 } })).toContain('$.rule');
    expect(paths({ ...ok, rule: { kind: 'maker' } })).toContain('$.rule.kind');
    expect(earns({ kind: 'maker' }, [r('p1-lever-01')], lessons)).toBe(false);
  });
});

describe('badge rules', () => {
  it('counts only done lessons; "Not yet" never counts', () => {
    expect(
      earns({ kind: 'lessons_done', count: 1 }, [r('p1-crank-01', false, false)], lessons)
    ).toBe(false);
    expect(earns({ kind: 'lessons_done', count: 1 }, [r('p1-crank-01')], lessons)).toBe(true);
    expect(earns({ kind: 'all_ican', count: 1 }, [r('p1-crank-01', false, true)], lessons)).toBe(
      true
    );
    expect(earns({ kind: 'all_ican', count: 1 }, [r('p1-crank-01', false, false)], lessons)).toBe(
      false
    );
  });

  it('phase and mechanism rules', () => {
    const results = [r('p1-lever-01'), r('p1-crank-01'), r('p2-motor-01')];
    expect(earns({ kind: 'phase_done', phase: 1, count: 2 }, results, lessons)).toBe(true);
    expect(earns({ kind: 'phase_done', phase: 1, count: 3 }, results, lessons)).toBe(false);
    expect(earns({ kind: 'mechanism_done', mechanism: 'lever' }, results, lessons)).toBe(false);
    expect(
      earns({ kind: 'mechanism_done', mechanism: 'lever' }, [...results, r('p1-lever-02')], lessons)
    ).toBe(true);
  });

  it('ignores lessons that are not published', () => {
    expect(earns({ kind: 'lessons_done', count: 1 }, [r('p1-gone-01')], lessons)).toBe(false);
  });
});

describe('Python stage badges (python-pathway PY-7)', () => {
  const stage = (n: number) => ({
    ...ok,
    id: 'python-reader',
    rule: { kind: 'python_stage', stage: n }
  });
  it('needs a stage that published Python lessons have', () => {
    expect(checkBadge(stage(1), lessons)).toEqual([]);
    const paths = (spec: unknown) => checkBadge(spec, lessons).map((p) => p.path);
    expect(paths(stage(5))).toContain('$.rule.stage');
    expect(paths(stage(2))).toContain('$.rule.stage');
  });
  it('is earned when every lesson of the stage is done, and not before', () => {
    const rule = { kind: 'python_stage', stage: 1 } as const;
    expect(earns(rule, [r('p2-python-01')], lessons)).toBe(false);
    expect(earns(rule, [r('p2-python-01'), r('p2-python-02', false, true)], lessons)).toBe(false);
    expect(earns(rule, [r('p2-python-01'), r('p2-python-02')], lessons)).toBe(true);
    expect(earns({ kind: 'python_stage', stage: 4 }, [r('p2-python-01')], lessons)).toBe(false);
  });
});

describe('the Python with micro:bit certificate (python-pathway PY-7)', () => {
  const rule = { kind: 'python_track' } as const;
  it('needs published Python lessons and nothing but its kind', () => {
    const track = { ...ok, id: 'python-with-microbit', rule };
    expect(checkBadge(track, lessons)).toEqual([]);
    const paths = (spec: unknown) => checkBadge(spec, lessons).map((p) => p.path);
    expect(paths({ ...track, rule: { kind: 'python_track', stage: 4 } })).toContain('$.rule');
    expect(paths(track).length).toBe(0);
    expect(
      checkBadge(
        track,
        lessons.filter((l) => l.stage === undefined)
      ).map((p) => p.path)
    ).toContain('$.rule.kind');
  });
  it('is earned only when every Python lesson of every stage is done', () => {
    const python = [r('p2-python-01'), r('p2-python-02')];
    expect(earns(rule, python, lessons)).toBe(false);
    expect(earns(rule, [...python, r('p3-python-01')], lessons)).toBe(true);
  });
});

describe('Machines badges from Try it challenges (machines spec TI-14)', () => {
  const challenges: ChallengeFacts[] = [
    { id: 'gentle_lift', topic: 'cam' },
    { id: 'big_lift', topic: 'cam' },
    { id: 'slow_and_strong', topic: 'gear-train' }
  ];
  const explorer = { ...ok, id: 'machine-explorer', rule: { kind: 'challenges_solved', count: 2 } };
  it('needs enough challenges on the site, in the topic when it names one', () => {
    expect(checkBadge(explorer, lessons, challenges)).toEqual([]);
    const paths = (spec: unknown) => checkBadge(spec, lessons, challenges).map((p) => p.path);
    expect(paths({ ...explorer, rule: { kind: 'challenges_solved', count: 4 } })).toContain(
      '$.rule.count'
    );
    expect(
      paths({ ...explorer, rule: { kind: 'challenges_solved', count: 2, topic: 'gear-train' } })
    ).toContain('$.rule.count');
    expect(
      paths({ ...explorer, rule: { kind: 'challenges_solved', count: 1, topic: 'Gear Train' } })
    ).toContain('$.rule.topic');
    expect(
      paths({ ...explorer, rule: { kind: 'challenges_solved', count: 1, stars: 3 } })
    ).toContain('$.rule.stars');
    expect(checkBadge(explorer, lessons).map((p) => p.path)).toContain('$.rule.count');
  });
  it('counts solved challenges that are on the site, in the topic when it names one', () => {
    const all = { kind: 'challenges_solved', count: 2 } as const;
    const cam = { kind: 'challenges_solved', count: 2, topic: 'cam' } as const;
    expect(earns(all, [], lessons, challenges, ['gentle_lift'])).toBe(false);
    expect(earns(all, [], lessons, challenges, ['gentle_lift', 'gone_from_site'])).toBe(false);
    expect(earns(all, [], lessons, challenges, ['gentle_lift', 'slow_and_strong'])).toBe(true);
    expect(earns(cam, [], lessons, challenges, ['gentle_lift', 'slow_and_strong'])).toBe(false);
    expect(earns(cam, [], lessons, challenges, ['gentle_lift', 'big_lift'])).toBe(true);
    expect(stillToDo(cam, [], lessons)).toBeNull();
  });
});

describe('what is still to do (badge wall BW-2)', () => {
  it('counts the lessons left and lists the ones that would count, in order', () => {
    expect(
      stillToDo({ kind: 'phase_done', phase: 1, count: 2 }, [r('p1-lever-01')], lessons)
    ).toEqual({ left: 1, lessons: ['p1-lever-02', 'p1-crank-01'] });
    expect(
      stillToDo({ kind: 'mechanism_done', mechanism: 'lever' }, [r('p1-lever-02')], lessons)
    ).toEqual({ left: 1, lessons: ['p1-lever-01'] });
    expect(stillToDo({ kind: 'python_stage', stage: 1 }, [], lessons)).toEqual({
      left: 2,
      lessons: ['p2-python-01', 'p2-python-02']
    });
  });

  it('"Not yet" never counts; all_ican counts the Yes answers', () => {
    expect(
      stillToDo({ kind: 'lessons_done', count: 1 }, [r('p1-crank-01', false, true)], lessons)?.left
    ).toBe(1);
    expect(
      stillToDo({ kind: 'all_ican', count: 1 }, [r('p1-crank-01', false, true)], lessons)
    ).toBeNull();
  });

  it('nothing for earned, parent and maker badges', () => {
    expect(
      stillToDo(
        { kind: 'mechanism_done', mechanism: 'lever' },
        [r('p1-lever-01'), r('p1-lever-02')],
        lessons
      )
    ).toBeNull();
    expect(stillToDo({ kind: 'parent' }, [], lessons)).toBeNull();
    expect(stillToDo({ kind: 'maker' }, [], lessons)).toBeNull();
  });
});

describe('badges for a list of lessons (cyber CY-d2)', () => {
  const rule: Rule = { kind: 'lessons_all', lessons: ['p1-crank-01', 'p2-motor-01'] };
  const player = { ...ok, id: 'lookout-player', rule };
  it('needs 1 to 20 different lessons, each on the site', () => {
    expect(checkBadge(player, lessons)).toEqual([]);
    const paths = (spec: unknown) => checkBadge(spec, lessons).map((p) => p.path);
    expect(paths({ ...player, rule: { kind: 'lessons_all', lessons: [] } })).toContain(
      '$.rule.lessons'
    );
    expect(
      paths({ ...player, rule: { kind: 'lessons_all', lessons: ['p1-crank-01', 'p1-crank-01'] } })
    ).toContain('$.rule.lessons');
    expect(
      paths({ ...player, rule: { kind: 'lessons_all', lessons: ['p9-nowhere-01'] } }).join(' ')
    ).toContain('$.rule.lessons');
    expect(
      paths({ ...player, rule: { kind: 'lessons_all', lessons: ['p1-crank-01'], count: 1 } })
    ).toContain('$.rule.count');
  });
  it('is earned when every lesson in the list is done, and lists the rest in order', () => {
    expect(earns(rule, [r('p1-crank-01')], lessons)).toBe(false);
    expect(earns(rule, [r('p1-crank-01'), r('p2-motor-01', false)], lessons)).toBe(false);
    expect(earns(rule, [r('p1-crank-01'), r('p2-motor-01')], lessons)).toBe(true);
    expect(stillToDo(rule, [r('p1-crank-01')], lessons)).toEqual({
      left: 1,
      lessons: ['p2-motor-01']
    });
  });
});

describe('level badges (learn your way LW-9, LW-15)', () => {
  const byLevel: LessonFacts[] = [
    { id: 'p1-wheel-01', phase: 1, mechanism: 'wheel', level: 'explorer' },
    { id: 'p1-cam-01', phase: 1, mechanism: 'cam', level: 'builder' },
    { id: 'p1-crank-01', phase: 1, mechanism: 'crank', level: 'builder' },
    { id: 'p2-motor-01', phase: 2, mechanism: 'motor', level: 'maker' }
  ];
  const rule: Rule = { kind: 'level_done', level: 'builder', count: 2 };
  const spec = { ...ok, id: 'builder-level', rule };

  it('needs a level and no more lessons than the level has', () => {
    expect(checkBadge(spec, byLevel)).toEqual([]);
    const paths = (r: unknown) => checkBadge({ ...spec, rule: r }, byLevel).map((p) => p.path);
    expect(paths({ ...rule, level: 'wizard' })).toContain('$.rule.level');
    expect(paths({ ...rule, count: 3 })).toContain('$.rule.count');
    expect(paths({ ...rule, phase: 1 })).toContain('$.rule.phase');
  });

  it('counts done lessons at that level only', () => {
    expect(earns(rule, [r('p1-cam-01'), r('p2-motor-01')], byLevel)).toBe(false);
    expect(earns(rule, [r('p1-cam-01'), r('p1-crank-01', false)], byLevel)).toBe(false);
    expect(earns(rule, [r('p1-cam-01'), r('p1-crank-01')], byLevel)).toBe(true);
    expect(stillToDo(rule, [r('p1-cam-01')], byLevel)).toEqual({
      left: 1,
      lessons: ['p1-crank-01']
    });
  });
});

describe('chapter badges from the coding adventure (nuggets NG-10)', () => {
  const waterhole = {
    ...ok,
    id: 'waterhole',
    rule: { kind: 'chapter_done', chapter: 'waterhole' }
  };
  it('names a chapter on the site', () => {
    expect(checkBadge(waterhole, lessons, [], ['waterhole'])).toEqual([]);
    const paths = (spec: unknown) =>
      checkBadge(spec, lessons, [], ['waterhole']).map((p) => p.path);
    expect(paths({ ...waterhole, rule: { kind: 'chapter_done', chapter: 'savanna' } })).toContain(
      '$.rule.chapter'
    );
    expect(
      paths({ ...waterhole, rule: { kind: 'chapter_done', chapter: 'waterhole', count: 3 } })
    ).toContain('$.rule.count');
  });

  it('is earned on the phone, never awarded from lesson records', () => {
    const rule = { kind: 'chapter_done', chapter: 'waterhole' } as const;
    expect(earns(rule, [], lessons)).toBe(false);
    expect(stillToDo(rule, [], lessons)).toBeNull();
  });
});
