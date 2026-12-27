// The Grades 5–6 chapter's levels can be solved (nuggets NG-11, NG-15): each level's reference
// program goes the way a learner's does, from blocks to MicroPython to the simulator firmware,
// whose robot calls then drive the level's world and every other map to the goal, in no more
// blocks than the short star allows. Doing nothing never reaches a goal, and a fix-it level's
// starting program doesn't either (NG-12). Runs where the firmware is built (CI builds it after
// the unit tests and runs this file with the rerun tests).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseProgram, toPython } from '../../../../packages/blocks/src/index';
import { SIMULATOR_RFA_ROBOT_PY } from '../../../../packages/robots/src/index';
import { type Firmware, rerunProgram } from '../../../../packages/rerun/src/index';
import { buildWorld, replay } from '../../../../packages/sim/src/index';
import { fromFile } from '../code/files';
import { chapterSchema } from './chapters';
import { blockCount } from './progress';
import { nuggetSchema } from './schema';

const root = join(import.meta.dirname, '../../../..');
const json = (path: string): unknown => JSON.parse(readFileSync(join(root, path), 'utf8'));
const sim = json('apps/web/simulator.json') as { upstream: string; build: string };
const dir = join(root, 'apps/web/public/simulator', `${sim.upstream}-${sim.build}`, 'build');
const built = existsSync(join(dir, 'firmware.mjs'));
if (!built && process.env['RFA_REQUIRE_FIRMWARE']) {
  throw new Error(`the simulator firmware isn't built in ${dir}`);
}

let fw: Promise<Firmware> | null = null;
function firmware(): Promise<Firmware> {
  fw ??= (async () => {
    const mod = (await import(pathToFileURL(join(dir, 'firmware.mjs')).href)) as {
      default: Firmware['createModule'];
    };
    return {
      createModule: mod.default,
      wasm: await WebAssembly.compile(readFileSync(join(dir, 'firmware.wasm')))
    };
  })();
  return fw;
}

type Block = Record<string, unknown>;
const num = (value: number) => ({ type: 'number', value });
const drive = (motor: 'A' | 'B', dir: 'forward' | 'backward', speed: number): Block => ({
  type: 'x_drive',
  motor,
  dir,
  speed: num(speed)
});
const stop: Block = { type: 'x_drive_stop', motor: 'both' };
const pause = (ms: number): Block => ({ type: 'pause', ms: num(ms) });
const when = (cond: Block, then: Block[], otherwise: Block[] = []): Block => ({
  type: 'if',
  cond,
  then,
  else: otherwise
});
const whisker = (side: 'left' | 'right'): Block => ({ type: 'x_whisker', side });
const line = (side: 'left' | 'right'): Block => ({ type: 'x_line', side });
const both = (op: 'and' | 'or', a: Block, b: Block): Block => ({ type: 'logic', op, a, b });
const is = (name: string, value: number): Block => ({
  type: 'compare',
  op: 'eq',
  a: { type: 'var', name },
  b: num(value)
});
const set = (name: string, value: number): Block => ({ type: 'set', name, value: num(value) });
const add = (name: string): Block => ({ type: 'change', name, by: num(1) });
const until = (cond: Block): Block => ({
  type: 'while',
  cond: { type: 'not', a: cond },
  body: [pause(20)]
});
const program = (start: Block[], forever: Block[]) => ({
  version: 1,
  handlers: [
    { type: 'on_start', body: start },
    { type: 'forever', body: forever }
  ]
});
const forward = [drive('A', 'forward', 100), drive('B', 'forward', 100)];
// A quarter turn at speed 50 takes about 785 ms.
const turnLeft = [drive('A', 'backward', 50), drive('B', 'forward', 50), pause(785)];
const turnRight = [drive('A', 'forward', 50), drive('B', 'backward', 50), pause(785)];
const steer = when(
  line('left'),
  [drive('A', 'forward', 0), drive('B', 'forward', 60)],
  [
    when(
      line('right'),
      [drive('A', 'forward', 60), drive('B', 'forward', 0)],
      [drive('A', 'forward', 60), drive('B', 'forward', 60)]
    )
  ]
);
const follow = program([], [steer]);
const corners = program(
  [set('turns', 0), ...forward],
  [when(whisker('left'), [...turnLeft, add('turns')], forward), when(is('turns', 4), [stop])]
);
const SOLUTIONS: Record<string, ReturnType<typeof program>> = {
  'stop-at-the-fence': program(forward, [when(whisker('left'), [stop])]),
  'wait-at-the-road': program(forward, [when(line('left'), [stop])]),
  'bump-and-turn': program([], [when(whisker('left'), turnLeft, forward)]),
  'follow-the-track': follow,
  // Pausing after each post keeps one post from being counted twice.
  'count-the-posts': program(
    [{ type: 'set', name: 'posts', value: num(0) }, ...forward],
    [
      when(line('left'), [{ type: 'change', name: 'posts', by: num(1) }, pause(300)]),
      when({ type: 'compare', op: 'eq', a: { type: 'var', name: 'posts' }, b: num(3) }, [stop])
    ]
  ),
  'fix-the-tracker': follow,
  'stop-at-the-camp': program(
    [],
    [when(both('and', line('left'), line('right')), [stop], [steer])]
  ),
  'turn-right': program(
    [],
    [when(both('or', whisker('left'), whisker('right')), turnRight, forward)]
  ),
  // Drive off the first road before looking for the second.
  'cross-two-roads': program(
    [
      ...forward,
      until(line('left')),
      stop,
      pause(1000),
      ...forward,
      pause(500),
      until(line('left')),
      stop
    ],
    []
  ),
  'fix-the-counter': program(
    [set('posts', 0), ...forward],
    [when(line('left'), [add('posts'), pause(300)]), when(is('posts', 3), [stop])]
  ),
  'four-corners': corners,
  'track-to-the-fence': program([], [when(whisker('left'), [stop], [steer])]),
  // A variable remembers which way the next turn goes.
  'left-right-left': program(
    [set('next', 0)],
    [
      when(
        whisker('left'),
        [when(is('next', 0), [...turnLeft, set('next', 1)], [...turnRight, set('next', 0)])],
        forward
      )
    ]
  ),
  'fix-the-patrol': corners,
  // Both sensors on a line is a post: count it and drive over it; else follow the track.
  'the-rangers-round': program(
    [set('posts', 0)],
    [
      when(
        both('and', line('left'), line('right')),
        [add('posts'), drive('A', 'forward', 60), drive('B', 'forward', 60), pause(400)],
        [steer]
      ),
      when(is('posts', 3), [stop])
    ]
  )
};

/** Runs a block program on the firmware in a world; true when the world's goal is done. */
async function reaches(worldId: string, blocks: unknown): Promise<boolean> {
  const world = buildWorld(json(`content/worlds/${worldId}.json`));
  const run = await rerunProgram(await firmware(), {
    world,
    files: { 'main.py': toPython(parseProgram(blocks)), 'rfa_robot.py': SIMULATOR_RFA_ROBOT_PY },
    seed: 1,
    oneMotor: false
  });
  if (run.outcome !== 'ran') throw new Error(`${worldId}: not run (${run.why})`);
  return replay(world, run.calls).status === 'done';
}

describe.skipIf(!built)(
  'the reserve chapter (Grades 5–6) can be solved on the firmware (NG-11)',
  () => {
    const chapter = chapterSchema.parse(json('content/nuggets/chapters/reserve.json'));
    const nugget = (id: string) => nuggetSchema.parse(json(`content/nuggets/${id}/nugget.json`));

    it('has a reference program for every level', () => {
      expect(Object.keys(SOLUTIONS).sort()).toEqual([...chapter.nuggets].sort());
    });

    it.each(chapter.nuggets)(
      '%s: works on its world and every map, within the short star',
      async (id) => {
        const n = nugget(id);
        const solution = SOLUTIONS[id];
        if (!solution) throw new Error(`no solution for ${id}`);
        for (const world of [n.world, ...n.maps])
          expect([world, await reaches(world, solution)]).toEqual([world, true]);
        expect(blockCount(solution)).toBeLessThanOrEqual(n.short);
      },
      120_000
    );

    it('doing nothing never reaches a goal, nor does a fix-it level’s starting program', async () => {
      for (const id of chapter.nuggets) {
        const n = nugget(id);
        expect([id, await reaches(n.world, program([], []))]).toEqual([id, false]);
        if (n.start) {
          const start = fromFile(
            readFileSync(join(root, `content/nuggets/${id}/start.rfa.json`), 'utf8')
          );
          expect([id, await reaches(n.world, start.program)]).toEqual([id, false]);
        }
      }
    }, 300_000);
  }
);
