// The adventure's chapters (NG-10, NG-11): the files check, every level can be done with the
// blocks a Grade 3–4 learner has, on its own world and its other map, in no more blocks than its
// short star allows, and the map never holds anyone back (NG-5, acceptance 3).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { buildWorld, Sim } from '../../../../packages/sim/src/index';
import { chapterProblems, chapterSchema, levelStates, sharedLevels } from './chapter';
import { blockCount, EMPTY, type NuggetResult } from './progress';
import { nuggetSchema } from './schema';

const root = join(import.meta.dirname, '../../../..');
const read = (path: string): unknown => JSON.parse(readFileSync(join(root, path), 'utf8'));
const chapterFiles = readdirSync(join(root, 'content/nuggets/chapters')).filter((f) =>
  f.endsWith('.json')
);
const nuggets = readdirSync(join(root, 'content/nuggets'))
  .filter((d) => d !== 'chapters')
  .map((d) => nuggetSchema.parse(read(`content/nuggets/${d}/nugget.json`)));
const world = (id: string) => buildWorld(read(`content/worlds/${id}.json`));

// The shortest program for each Grades 3–4 level, written the way a learner would: F2 is one
// square forward per 1000 ms at speed 100, R and L turn on the spot (speed 50 for 780 ms), U
// turns round (1560 ms), B2 reverses, G drives on without stopping; 3(…) is a repeat block.
const SOLUTIONS: Record<string, string> = {
  'first-steps': 'G',
  'stop-at-the-water': 'F2',
  'back-into-the-shade': 'B2',
  'first-turn': 'F1 R F1',
  'turn-left': 'F1 L F2',
  'round-the-rock': 'F1 L F1 R F2',
  'stepping-stones': '3(F1 L F1 R)',
  'square-patrol': '4(F1 R)',
  'big-square': '4(F2 R)',
  zigzag: '3(F1 R F1 L)',
  'pace-the-fence': '4(F2 U)',
  'around-the-pond': '2(F3 R F2 R)',
  'the-s-bend': '2(F2 R F1 L)',
  'long-stairs': '2(F2 L F2 R)',
  'to-the-waterhole': 'F2 R 2(F1 L F1 R)'
};

type Block = Record<string, unknown>;
const num = (value: number) => ({ type: 'number', value });
const drive = (motor: 'A' | 'B', dir: 'forward' | 'backward', speed: number): Block => ({
  type: 'x_drive',
  motor,
  dir,
  speed: num(speed)
});
const pause = (ms: number): Block => ({ type: 'pause', ms: num(ms) });

function moves(text: string): Block[] {
  const out: Block[] = [];
  for (const m of text.matchAll(/(\d)\(([^)]*)\)|([GFBRLU])(\d?)/g)) {
    if (m[1]) out.push({ type: 'repeat', times: num(Number(m[1])), body: moves(m[2] ?? '') });
    else {
      const n = Number(m[4] || 1);
      const k = m[3];
      if (k === 'G') out.push(drive('A', 'forward', 100), drive('B', 'forward', 100));
      else if (k === 'F' || k === 'B') {
        const dir = k === 'F' ? 'forward' : 'backward';
        out.push(drive('A', dir, 100), drive('B', dir, 100), pause(1000 * n));
      } else if (k === 'R' || k === 'U')
        out.push(
          drive('A', 'forward', 50),
          drive('B', 'backward', 50),
          pause(k === 'R' ? 780 : 1560)
        );
      else out.push(drive('A', 'backward', 50), drive('B', 'forward', 50), pause(780));
    }
  }
  return out;
}

function program(text: string) {
  const body = moves(text);
  if (!text.trim().startsWith('G')) body.push({ type: 'x_drive_stop', motor: 'both' });
  return { version: 1, handlers: [{ type: 'on_start', body }] };
}

/** Runs the blocks on the robot world: drives as the motors are set, 20 ms at a time. */
function run(blocks: Block[], sim: Sim): void {
  for (const b of blocks) {
    if (sim.finished) return;
    if (b['type'] === 'x_drive') {
      const speed = (b['speed'] as { value: number }).value;
      const side = b['motor'] === 'A' ? 'left' : 'right';
      sim.setMotor(side, b['dir'] === 'backward' ? -speed : speed);
    } else if (b['type'] === 'pause') {
      const steps = (b['ms'] as { value: number }).value / 20;
      for (let i = 0; i < steps && !sim.finished; i++) sim.step();
    } else if (b['type'] === 'x_drive_stop') sim.stopMotors();
    else if (b['type'] === 'repeat') {
      const times = (b['times'] as { value: number }).value;
      for (let i = 0; i < times; i++) run(b['body'] as Block[], sim);
    }
  }
}

function reaches(worldId: string, text: string): boolean {
  const sim = new Sim(world(worldId));
  run(program(text).handlers[0]?.body ?? [], sim);
  for (let i = 0; i < 150 && !sim.finished; i++) sim.step();
  return sim.status === 'done';
}

describe('the adventure chapters', () => {
  const chapters = chapterFiles.map((f) =>
    chapterSchema.parse(read(`content/nuggets/chapters/${f}`))
  );
  const known = {
    nuggets: new Map(
      nuggets.map((n) => [n.id, { band: n.band, published: n.status === 'published' }])
    ),
    lessons: new Set(readdirSync(join(root, 'content/lessons'))),
    badges: new Set(
      readdirSync(join(root, 'content/badges'))
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, ''))
    ),
    words: en as Record<string, string>
  };

  it.each(chapterFiles)('%s checks', (f) => {
    expect(
      chapterProblems(read(`content/nuggets/chapters/${f}`), {
        ...known,
        file: f.replace(/\.json$/, '')
      })
    ).toEqual([]);
  });

  it('puts each level in one chapter only, and has the Grades 3–4 chapter of about 15 levels', () => {
    expect(sharedLevels(chapters)).toEqual([]);
    const waterhole = chapters.find((c) => c.id === 'waterhole');
    expect(waterhole?.band).toBe('3-4');
    expect(waterhole?.nuggets).toHaveLength(15);
  });

  it('finds what is wrong with a chapter', () => {
    const bad = {
      id: 'waterhole',
      band: '5-6',
      setting: 'waterhole',
      nuggets: ['first-steps', 'stop-at-the-water', 'turn-left', 'zigzag', 'no-such-level'],
      build: 'no-such-lesson',
      badge: 'no-such-badge',
      status: 'published',
      ai_generated: true,
      reviewed_by: null
    };
    const problems = chapterProblems(bad, { ...known, file: 'other' }).join('\n');
    for (const bit of [
      'match the file',
      'reviewed_by',
      'band 3-4',
      'no-such-level',
      'no-such-lesson',
      'no-such-badge'
    ])
      expect(problems).toContain(bit);
  });

  it('is never a gate: a level opens once the one before it is tried, whatever its stars', () => {
    const ids = ['a', 'b', 'c', 'd'];
    expect(levelStates(ids, {})).toEqual(['current', 'locked', 'locked', 'locked']);
    const tried: NuggetResult = { ...EMPTY, tries: 1 };
    const done: NuggetResult = { ...EMPTY, tries: 2, works: true };
    // Level a tried and failed with no stars: b opens anyway.
    expect(levelStates(ids, { a: tried })).toEqual(['current', 'open', 'locked', 'locked']);
    expect(levelStates(ids, { a: done, b: tried })).toEqual(['done', 'current', 'open', 'locked']);
    // The schema has nothing that could hold a level back.
    for (const k of Object.keys(chapterSchema.shape))
      expect(k).not.toMatch(/lock|gate|require|prerequisite|stars/);
  });
});

describe('every Grades 3–4 level can be done', () => {
  const levels = nuggets.filter((n) => SOLUTIONS[n.id] !== undefined);

  it('has a solution for each level of the chapter', () => {
    const waterhole = chapterSchema.parse(read('content/nuggets/chapters/waterhole.json'));
    expect(Object.keys(SOLUTIONS).sort()).toEqual([...waterhole.nuggets].sort());
  });

  it.each(levels.map((n) => [n.id, n] as const))(
    '%s works on its world and every map, in its short number of blocks',
    (id, n) => {
      const text = SOLUTIONS[id] ?? '';
      for (const w of [n.world, ...n.maps]) expect(reaches(w, text), w).toBe(true);
      expect(blockCount(program(text))).toBe(n.short);
    }
  );

  it('needs the right moves: driving straight on misses every goal but the first', () => {
    for (const n of levels.filter((l) => l.id !== 'first-steps'))
      expect(reaches(n.world, 'F3'), n.id).toBe(false);
  });

  it('keeps the level worlds out of the editor list, each used by its level', () => {
    const used = new Set(nuggets.flatMap((n) => [n.world, ...n.maps]));
    for (const f of readdirSync(join(root, 'content/worlds'))) {
      const spec = read(`content/worlds/${f}`) as { id: string; listed?: boolean };
      if (spec.listed === false) expect(used.has(spec.id), spec.id).toBe(true);
    }
    for (const n of levels) {
      expect((read(`content/worlds/${n.world}.json`) as { listed?: boolean }).listed).toBe(false);
    }
  });
});
