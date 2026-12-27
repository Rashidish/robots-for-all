import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Sim, buildWorld } from '../../../../packages/sim/src/index';
import {
  chapterProblems,
  chapterDone,
  chapterSchema,
  chaptersProblems,
  lessonFact,
  nextLevel,
  type ChapterKnown
} from './chapters';
import { allNuggetProblems } from './load';
import { blockCount } from './progress';
import { nuggetSchema } from './schema';

const root = join(import.meta.dirname, '../../../..');
const json = (path: string): unknown => JSON.parse(readFileSync(join(root, path), 'utf8'));

const good = {
  id: 'waterhole',
  band: '3-4',
  nuggets: ['drive-to-the-gate', 'turn-the-corner'],
  build_it: 'p1-crank-01',
  status: 'in_review',
  ai_generated: true,
  reviewed_by: null
};

const known: ChapterKnown = {
  file: 'waterhole',
  nuggets: new Map([
    ['drive-to-the-gate', { band: '3-4', status: 'published' }],
    ['turn-the-corner', { band: '3-4', status: 'in_review' }],
    ['fix-the-turn', { band: '7-9', status: 'in_review' }]
  ]),
  lessons: new Map([
    ['p1-crank-01', { status: 'in_review', grades: [3, 4] }],
    ['p2-line-01', { status: 'published', grades: [7, 8] }]
  ]),
  words: {
    nugget_chapter_waterhole_title: 'The waterhole',
    nugget_chapter_waterhole_setting: 'Mpho is thirsty.'
  }
};

describe('the chapter format (NG-10)', () => {
  it('accepts a good chapter', () => {
    expect(chapterProblems(good, known)).toEqual([]);
  });

  it.each([
    ['an id that is not the file', { ...good, id: 'other' }, 'must match the file'],
    ['a Nugget that does not exist', { ...good, nuggets: ['nowhere'] }, '"nowhere" not found'],
    [
      'a Nugget listed twice',
      { ...good, nuggets: ['turn-the-corner', 'turn-the-corner'] },
      'twice'
    ],
    ['a Nugget of another band', { ...good, nuggets: ['fix-the-turn'] }, 'is for 7-9'],
    ['no levels', { ...good, nuggets: [] }, 'nuggets'],
    ['a Build it lesson that does not exist', { ...good, build_it: 'p9-none-01' }, 'not found'],
    ['a Build it lesson for other grades', { ...good, build_it: 'p2-line-01' }, 'not for 3-4'],
    ['a published chapter nobody reviewed', { ...good, status: 'published' }, 'reviewed_by'],
    ['an unknown field', { ...good, locked_until: 3 }, 'locked_until']
  ])('refuses %s', (_name, raw, problem) => {
    expect(chapterProblems(raw, known).join('\n')).toContain(problem);
  });

  it('a published chapter lists only published Nuggets and a published Build it lesson', () => {
    const raw = { ...good, status: 'published', reviewed_by: 'A Reviewer' };
    const problems = chapterProblems(raw, known).join('\n');
    expect(problems).toContain('("turn-the-corner")');
    expect(problems).toContain('build_it lesson must be published');
  });

  it('needs its name and setting', () => {
    expect(chapterProblems(good, { ...known, words: {} }).join('\n')).toContain(
      'nugget_chapter_waterhole_setting'
    );
  });

  it('puts a Nugget on one chapter only', () => {
    expect(
      chaptersProblems([
        { id: 'a', nuggets: ['x'] },
        { id: 'b', nuggets: ['x'] }
      ])
    ).toEqual(['Nugget "x" is in two chapters ("a" and "b")']);
  });

  it('has nothing that could lock a level (NG-5: never a gate)', () => {
    for (const f of Object.keys(chapterSchema.shape))
      expect(f).not.toMatch(/lock|gate|unlock|requires|prerequisite|min_stars/);
  });

  it('marks the first level without three stars as next, and only marks it', () => {
    const stars: Record<string, number> = { a: 3, b: 1, c: 0 };
    expect(nextLevel(['a', 'b', 'c'], (id) => stars[id] ?? 0)).toBe('b');
    expect(nextLevel(['a'], () => 3)).toBeNull();
  });

  it("reads a lesson's status and grades from its front matter", () => {
    expect(lessonFact('---\nid: x\ngrades: [3, 4]\nstatus: published\n---\nBody')).toEqual({
      status: 'published',
      grades: [3, 4]
    });
    expect(lessonFact('no front matter')).toBeNull();
  });

  it('a Grades 7–9 chapter lists only levels that start in typed Python (NG-12)', () => {
    const older = { ...good, id: 'night', band: '7-9', nuggets: ['fix-the-turn'], build_it: null };
    const words = { nugget_chapter_night_title: 'Night', nugget_chapter_night_setting: 'Dark.' };
    const blocks = chapterProblems(older, { ...known, file: 'night', words });
    expect(blocks.join('\n')).toContain('start in typed Python');
    const typed = new Map([
      ['fix-the-turn', { band: '7-9' as const, status: 'in_review' as const, python: true }]
    ]);
    expect(chapterProblems(older, { ...known, file: 'night', words, nuggets: typed })).toEqual([]);
  });

  it('the chapters in content/nuggets/chapters have no problems (the build checks the same)', () => {
    expect(allNuggetProblems()).toEqual([]);
  });
});

// The Grades 3–4 chapter's levels can be solved (NG-11): a reference program for each, run on the
// simulator for the level's world and every other map, reaches the goal in no more blocks than the
// short star allows. The blocks are the ones Grades 3–4 learners use: drive a motor, stop, pause
// and repeat (motor A is the left wheel, B the right; ADR-0008).
type Block = Record<string, unknown>;
const num = (value: number) => ({ type: 'number', value });
const drive = (motor: 'A' | 'B', dir: 'forward' | 'backward', speed: number): Block => ({
  type: 'x_drive',
  motor,
  dir,
  speed: num(speed)
});
const pause = (ms: number): Block => ({ type: 'pause', ms: num(ms) });
const stop: Block = { type: 'x_drive_stop', motor: 'both' };
const repeat = (times: number, body: Block[]): Block => ({
  type: 'repeat',
  times: num(times),
  body
});
const program = (body: Block[]) => ({
  version: 1,
  handlers: [
    { type: 'on_start', body },
    { type: 'forever', body: [] }
  ]
});

// Moves for the levels after the first seven (NG-b2): at speed 100 Mpho drives about 200 px a
// second; a turn at speed 50 for 785 ms is a right angle (524 ms is 60 degrees).
const fwd = (ms: number): Block[] => [
  drive('A', 'forward', 100),
  drive('B', 'forward', 100),
  pause(ms)
];
const back = (ms: number): Block[] => [
  drive('A', 'backward', 100),
  drive('B', 'backward', 100),
  pause(ms)
];
const right = (ms = 785): Block[] => [
  drive('B', 'backward', 50),
  drive('A', 'forward', 50),
  pause(ms)
];
const left = (ms = 785): Block[] => [
  drive('A', 'backward', 50),
  drive('B', 'forward', 50),
  pause(ms)
];

const SOLUTIONS: Record<string, ReturnType<typeof program>> = {
  'drive-to-the-gate': program([
    drive('A', 'forward', 100),
    drive('B', 'forward', 100),
    pause(2000),
    stop
  ]),
  'back-to-the-nest': program([
    drive('A', 'backward', 100),
    drive('B', 'backward', 100),
    pause(1500),
    stop
  ]),
  'turn-the-corner': program([
    drive('A', 'forward', 100),
    drive('B', 'forward', 100),
    pause(2000),
    drive('B', 'backward', 50),
    drive('A', 'forward', 50),
    pause(785),
    drive('B', 'forward', 100),
    drive('A', 'forward', 100),
    pause(1500),
    stop
  ]),
  zigzag: program([
    drive('A', 'forward', 100),
    drive('B', 'forward', 100),
    pause(2000),
    drive('A', 'backward', 50),
    drive('B', 'forward', 50),
    pause(785),
    drive('A', 'forward', 100),
    drive('B', 'forward', 100),
    pause(1500),
    drive('A', 'forward', 50),
    drive('B', 'backward', 50),
    pause(785),
    drive('A', 'forward', 100),
    drive('B', 'forward', 100),
    pause(2000),
    stop
  ]),
  triangle: program([
    repeat(3, [
      drive('A', 'forward', 100),
      drive('B', 'forward', 100),
      pause(2000),
      drive('A', 'backward', 50),
      drive('B', 'forward', 50),
      pause(1047)
    ]),
    stop
  ]),
  'there-and-back': program([
    repeat(2, [
      drive('A', 'forward', 100),
      drive('B', 'forward', 100),
      pause(2500),
      drive('A', 'forward', 50),
      drive('B', 'backward', 50),
      pause(1571)
    ]),
    stop
  ]),
  'square-dance': program([
    repeat(4, [
      drive('A', 'forward', 100),
      drive('B', 'forward', 100),
      pause(2000),
      drive('B', 'backward', 50),
      drive('A', 'forward', 50),
      pause(785)
    ]),
    stop
  ]),
  // NG-b2: the rest of the chapter, written with the helpers below the first seven.
  'stepping-stones': program([repeat(3, [...fwd(1500), stop, pause(500)])]),
  'back-into-the-shade': program([...fwd(3000), ...back(1500), stop]),
  'the-s-bend': program([...fwd(1500), ...right(), ...fwd(1200), ...left(), ...fwd(1500), stop]),
  'u-turn-at-the-river': program([
    ...fwd(2500),
    ...right(),
    ...fwd(1000),
    ...right(),
    ...fwd(2500),
    stop
  ]),
  'big-square': program([repeat(4, [...fwd(3000), ...left()]), stop]),
  'long-stairs': program([repeat(3, [...fwd(1000), ...left(), ...fwd(1000), ...right()]), stop]),
  'around-the-pond': program([repeat(6, [...fwd(1500), ...left(524)]), stop]),
  'to-the-waterhole': program([
    ...fwd(2000),
    ...right(),
    repeat(2, [...fwd(1000), ...left(), ...fwd(1000), ...right()]),
    ...fwd(1000),
    stop
  ])
};

/** Runs the on_start blocks above on the simulator, then lets it settle; true when the goal is done. */
function reaches(worldId: string, p: ReturnType<typeof program>): boolean {
  const sim = new Sim(buildWorld(json(`content/worlds/${worldId}.json`)));
  // One advance moves the simulator at most a second, so a long pause goes in small steps.
  const wait = (ms: number) => {
    for (let left = ms; left > 0 && !sim.finished; left -= 100) sim.advance(Math.min(100, left));
  };
  const value = (e: unknown) => Number((e as { value?: unknown }).value);
  const runAll = (blocks: readonly Block[]) => {
    for (const b of blocks) {
      if (sim.finished) return;
      if (b.type === 'x_drive') {
        const speed = value(b.speed) * (b.dir === 'backward' ? -1 : 1);
        sim.setMotor(b.motor === 'B' ? 'right' : 'left', speed);
      } else if (b.type === 'x_drive_stop') sim.stopMotors();
      else if (b.type === 'pause') wait(value(b.ms));
      else if (b.type === 'repeat')
        for (let i = 0; i < value(b.times); i++) runAll(b.body as Block[]);
      else throw new Error(`no block ${String(b.type)} in the test runner`);
    }
  };
  runAll(p.handlers[0]?.body ?? []);
  wait(200);
  return sim.status === 'done';
}

describe('the waterhole chapter (Grades 3–4) can be solved (NG-11)', () => {
  const chapter = chapterSchema.parse(json('content/nuggets/chapters/waterhole.json'));

  it('has a reference program for every level', () => {
    expect(Object.keys(SOLUTIONS).sort()).toEqual([...chapter.nuggets].sort());
  });

  it.each(chapter.nuggets)('%s: works on its world and every map, within the short star', (id) => {
    const nugget = nuggetSchema.parse(json(`content/nuggets/${id}/nugget.json`));
    const solution = SOLUTIONS[id];
    if (!solution) throw new Error(`no solution for ${id}`);
    for (const world of [nugget.world, ...nugget.maps])
      expect([world, reaches(world, solution)]).toEqual([world, true]);
    expect(blockCount(solution)).toBeLessThanOrEqual(nugget.short);
  });

  it('doing nothing never reaches a goal', () => {
    for (const id of chapter.nuggets) {
      const nugget = nuggetSchema.parse(json(`content/nuggets/${id}/nugget.json`));
      expect(reaches(nugget.world, program([]))).toBe(false);
    }
  });
});

describe('the chapter badge (NG-10)', () => {
  it('is earned once every level has at least one star', () => {
    expect(chapterDone([1, 3, 2])).toBe(true);
    expect(chapterDone([1, 0, 3])).toBe(false);
    expect(chapterDone([])).toBe(false);
  });
});
