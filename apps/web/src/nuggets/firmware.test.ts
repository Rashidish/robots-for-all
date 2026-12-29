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
import { type Firmware, type RunInput, rerunProgram } from '../../../../packages/rerun/src/index';
import { buildWorld, replay } from '../../../../packages/sim/src/index';
import { fromFile } from '../code/files';
import { chapterSchema } from './chapters';
import { blockCount, pythonLines } from './progress';
import { nuggetSchema } from './schema';
import { type MazeShape, withGivenMap } from './given-map';
import { givenPosts, type PostsWorld, withGivenPosts } from './given-posts';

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
  return reachesWith(worldId, toPython(parseProgram(blocks)));
}

/** Runs typed MicroPython on the firmware in a world, with the buttons pressed at their times. */
async function reachesWith(
  worldId: string,
  python: string,
  inputs: readonly RunInput[] = []
): Promise<boolean> {
  const world = buildWorld(json(`content/worlds/${worldId}.json`));
  const run = await rerunProgram(await firmware(), {
    world,
    files: { 'main.py': python, 'rfa_robot.py': SIMULATOR_RFA_ROBOT_PY },
    seed: 1,
    inputs,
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

// The night patrol (Grades 7–9, NG-c3): typed Python first (NG-12). Each level's reference
// program is the MicroPython a learner types, run as main.py; a level that waits for button A
// gets its presses at fixed times, as the on-screen micro:bit records them.
const NIGHT: Record<string, { python: string; inputs?: RunInput[] }> = {
  'night-to-the-fence': {
    python:
      'from microbit import *\nimport rfa_robot\n\nrfa_robot.motor("left", 100)\nrfa_robot.motor("right", 100)\nwhile not rfa_robot.whisker("left"):\n    sleep(20)\nrfa_robot.stop()\n'
  },
  'night-to-the-road': {
    python:
      'from microbit import *\nimport rfa_robot\n\nrfa_robot.motor("left", 100)\nrfa_robot.motor("right", 100)\nwhile not rfa_robot.line("left"):\n    sleep(20)\nrfa_robot.stop()\n'
  },
  'night-press-to-go': {
    python:
      'from microbit import *\nimport rfa_robot\n\ndef forward():\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n\ndef wait_for_a():\n    while not button_a.was_pressed():\n        sleep(20)\n\ndef drive_to_road():\n    forward()\n    while not rfa_robot.line("left"):\n        sleep(20)\n    rfa_robot.stop()\n\nwait_for_a()\ndrive_to_road()\nwait_for_a()\nforward()\nsleep(500)\ndrive_to_road()\n',
    inputs: [
      [500, 'buttonA', 1],
      [600, 'buttonA', 0],
      [16000, 'buttonA', 1],
      [16100, 'buttonA', 0]
    ]
  },
  'night-turn-function': {
    python:
      'from microbit import *\nimport rfa_robot\n\ndef turn_left():\n    rfa_robot.motor("left", -50)\n    rfa_robot.motor("right", 50)\n    sleep(785)\n\nwhile True:\n    if rfa_robot.whisker("left"):\n        turn_left()\n    else:\n        rfa_robot.motor("left", 100)\n        rfa_robot.motor("right", 100)\n    sleep(20)\n'
  },
  'night-three-ways': {
    python:
      'from microbit import *\nimport rfa_robot\n\nwhile True:\n    if rfa_robot.line("left"):\n        rfa_robot.motor("left", 0)\n        rfa_robot.motor("right", 60)\n    elif rfa_robot.line("right"):\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 0)\n    else:\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 60)\n    sleep(20)\n'
  },
  'night-fix-the-follower': {
    python:
      'from microbit import *\nimport rfa_robot\n\nwhile True:\n    if rfa_robot.line("left"):\n        rfa_robot.motor("left", 0)\n        rfa_robot.motor("right", 60)\n    elif rfa_robot.line("right"):\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 0)\n    else:\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 60)\n    sleep(20)\n'
  },
  'night-count-posts': {
    python:
      'from microbit import *\nimport rfa_robot\n\nposts = 0\nrfa_robot.motor("left", 100)\nrfa_robot.motor("right", 100)\nwhile posts < 3:\n    if rfa_robot.line("left"):\n        posts = posts + 1\n        sleep(300)\n    sleep(20)\nrfa_robot.stop()\n'
  },
  'night-camp': {
    python:
      'from microbit import *\nimport rfa_robot\n\nwhile True:\n    if rfa_robot.line("left") and rfa_robot.line("right"):\n        rfa_robot.stop()\n    elif rfa_robot.line("left"):\n        rfa_robot.motor("left", 0)\n        rfa_robot.motor("right", 60)\n    elif rfa_robot.line("right"):\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 0)\n    else:\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 60)\n    sleep(20)\n'
  },
  'night-right-turns': {
    python:
      'from microbit import *\nimport rfa_robot\n\ndef turn_right():\n    rfa_robot.motor("left", 50)\n    rfa_robot.motor("right", -50)\n    sleep(785)\n\nwhile True:\n    if rfa_robot.whisker("left") or rfa_robot.whisker("right"):\n        turn_right()\n    else:\n        rfa_robot.motor("left", 100)\n        rfa_robot.motor("right", 100)\n    sleep(20)\n'
  },
  'night-fix-the-count': {
    python:
      'from microbit import *\nimport rfa_robot\n\nposts = 0\nrfa_robot.motor("left", 100)\nrfa_robot.motor("right", 100)\nwhile posts < 3:\n    if rfa_robot.line("left"):\n        posts = posts + 1\n        sleep(300)\n    sleep(20)\nrfa_robot.stop()\n'
  },
  'night-turn-list': {
    python:
      'from microbit import *\nimport rfa_robot\n\nturns = ["left", "right", "left"]\nn = 0\nwhile True:\n    if rfa_robot.whisker("left"):\n        if turns[n] == "left":\n            rfa_robot.motor("left", -50)\n            rfa_robot.motor("right", 50)\n        else:\n            rfa_robot.motor("left", 50)\n            rfa_robot.motor("right", -50)\n        sleep(785)\n        n = n + 1\n    else:\n        rfa_robot.motor("left", 100)\n        rfa_robot.motor("right", 100)\n    sleep(20)\n'
  },
  'night-four-corners': {
    python:
      'from microbit import *\nimport rfa_robot\n\ndef turn_left():\n    rfa_robot.motor("left", -50)\n    rfa_robot.motor("right", 50)\n    sleep(785)\n\ndef forward():\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n\nfor corner in range(4):\n    forward()\n    while not rfa_robot.whisker("left"):\n        sleep(20)\n    turn_left()\nrfa_robot.stop()\n'
  },
  'night-track-to-fence': {
    python:
      'from microbit import *\nimport rfa_robot\n\ndef follow():\n    if rfa_robot.line("left"):\n        rfa_robot.motor("left", 0)\n        rfa_robot.motor("right", 60)\n    elif rfa_robot.line("right"):\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 0)\n    else:\n        rfa_robot.motor("left", 60)\n        rfa_robot.motor("right", 60)\n\nwhile not rfa_robot.whisker("left"):\n    follow()\n    sleep(20)\nrfa_robot.stop()\n'
  },
  'night-fix-the-patrol': {
    python:
      'from microbit import *\nimport rfa_robot\n\ndef turn_left():\n    rfa_robot.motor("left", -50)\n    rfa_robot.motor("right", 50)\n    sleep(785)\n\ndef forward():\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n\nfor corner in range(4):\n    forward()\n    while not rfa_robot.whisker("left"):\n        sleep(20)\n    turn_left()\nrfa_robot.stop()\n'
  },
  'night-boss': {
    python:
      'from microbit import *\nimport rfa_robot\n\ndef drive(left, right):\n    rfa_robot.motor("left", left)\n    rfa_robot.motor("right", right)\n\nposts = 0\nwhile posts < 3:\n    if rfa_robot.line("left") and rfa_robot.line("right"):\n        posts = posts + 1\n        drive(60, 60)\n        sleep(400)\n    elif rfa_robot.line("left"):\n        drive(0, 60)\n    elif rfa_robot.line("right"):\n        drive(60, 0)\n    else:\n        drive(60, 60)\n    sleep(20)\nrfa_robot.stop()\n'
  }
};

describe.skipIf(!built)(
  'the night patrol (Grades 7–9) can be solved in typed Python on the firmware (NG-11, NG-12)',
  () => {
    const chapter = chapterSchema.parse(json('content/nuggets/chapters/night.json'));
    const nugget = (id: string) => nuggetSchema.parse(json(`content/nuggets/${id}/nugget.json`));
    const start = (id: string) =>
      fromFile(readFileSync(join(root, `content/nuggets/${id}/start.rfa.json`), 'utf8'));

    it('has a reference program for every level', () => {
      expect(Object.keys(NIGHT).sort()).toEqual([...chapter.nuggets].sort());
    });

    it.each(chapter.nuggets)(
      '%s: works on its world and every map, within the short star',
      async (id) => {
        const n = nugget(id);
        const level = NIGHT[id];
        if (!level) throw new Error(`no reference program for ${id}`);
        for (const world of [n.world, ...n.maps])
          expect([world, await reachesWith(world, level.python, level.inputs)]).toEqual([
            world,
            true
          ]);
        expect(pythonLines(level.python)).toBeLessThanOrEqual(n.short);
      },
      120_000
    );

    it('the boss level must pass on three maps', () => {
      const boss = nugget(chapter.nuggets[chapter.nuggets.length - 1] ?? '');
      expect(1 + boss.maps.length).toBe(3);
    });

    it('every level starts in typed Python, and no starting program reaches the goal', async () => {
      for (const id of chapter.nuggets) {
        const n = nugget(id);
        const python = start(id).python;
        expect([id, typeof python]).toEqual([id, 'string']);
        expect([id, await reachesWith(n.world, python ?? '', NIGHT[id]?.inputs)]).toEqual([
          id,
          false
        ]);
      }
    }, 300_000);
  }
);

// The pathfinding level (Advanced, NG-14): the map is given in the program, its MAZE line filled
// with the maze on screen before each run (given-map.ts). The reference program searches it
// breadth-first and drives the way it found, on its world and every map; left empty, the map gives
// nothing to search and Mpho doesn't move.
const FIND_THE_WAY =
  'from microbit import *\nimport rfa_robot\n\nMAZE = []\n\ndef forward():\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n    sleep(1000)\n    rfa_robot.stop()\n\ndef turn_right():\n    rfa_robot.motor("left", 70)\n    rfa_robot.motor("right", -70)\n    sleep(560)\n    rfa_robot.stop()\n\ndef turn_left():\n    rfa_robot.motor("left", -70)\n    rfa_robot.motor("right", 70)\n    sleep(560)\n    rfa_robot.stop()\n\nSTEPS = [(0, 1), (1, 0), (0, -1), (-1, 0)]\n\ndef find_path():\n    came = {(1, 1): None}\n    queue = [(1, 1)]\n    while queue:\n        r, c = queue.pop(0)\n        if MAZE[r][c] == "F":\n            break\n        for d in range(4):\n            dr, dc = STEPS[d]\n            nxt = (r + 2 * dr, c + 2 * dc)\n            if MAZE[r + dr][c + dc] != "#" and nxt not in came:\n                came[nxt] = ((r, c), d)\n                queue.append(nxt)\n    path = []\n    here = (r, c)\n    while came[here]:\n        here, d = came[here]\n        path.insert(0, d)\n    return path\n\nfacing = 0 if MAZE[1][2] != "#" else 1\nfor d in find_path():\n    while facing != d:\n        if (d - facing) % 4 == 3:\n            turn_left()\n            facing = (facing + 3) % 4\n        else:\n            turn_right()\n            facing = (facing + 1) % 4\n    forward()\n';

describe.skipIf(!built)('the pathfinding level can be solved on the firmware (NG-14)', () => {
  const n = nuggetSchema.parse(json('content/nuggets/find-the-way/nugget.json'));
  it.each([n.world, ...n.maps])(
    '%s: the search finds the way with the map given',
    async (world) => {
      const spec = json(`content/worlds/${world}.json`) as { maze: MazeShape };
      expect(await reachesWith(world, withGivenMap(FIND_THE_WAY, spec.maze))).toBe(true);
      expect(await reachesWith(world, FIND_THE_WAY)).toBe(false);
    },
    120_000
  );

  it('fits the short star', () => {
    expect(pythonLines(FIND_THE_WAY)).toBeLessThanOrEqual(n.short);
  });
});

// The maze explored with the whiskers (Advanced, NG-14, NG-g2c): no map is given. The reference
// keeps a hand on the right-hand wall, trying right, then straight, then left, then back at every
// square, and reaches the finish on its world and every map. Only trying straight ahead and
// turning right when a wall is felt goes round in circles and runs out of time.
const FEEL_THE_WAY =
  'from microbit import *\nimport rfa_robot\n\ndef bumped():\n    return rfa_robot.whisker("left") or rfa_robot.whisker("right")\n\ndef drive(speed, ms):\n    rfa_robot.motor("left", speed)\n    rfa_robot.motor("right", speed)\n    sleep(ms)\n    rfa_robot.stop()\n\ndef try_forward():\n    # One square ahead, feeling for a wall with the whiskers.\n    # True if Mpho got there; False if a wall was in the way: then he squares up\n    # against it (both whiskers touching) and backs up to the middle of his square.\n    start = running_time()\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n    while running_time() - start < 1000:\n        if bumped():\n            square_up()\n            drive(-100, 125)\n            return False\n        sleep(10)\n    rfa_robot.stop()\n    return True\n\ndef square_up():\n    # Turn the side that isn\'t touching yet until both whiskers touch the wall.\n    start = running_time()\n    while running_time() - start < 600:\n        left = rfa_robot.whisker("left")\n        right = rfa_robot.whisker("right")\n        if left and right:\n            break\n        rfa_robot.motor("left", 0 if left else 30)\n        rfa_robot.motor("right", 0 if right else 30)\n        sleep(10)\n    rfa_robot.stop()\n\ndef turn_right():\n    rfa_robot.motor("left", 70)\n    rfa_robot.motor("right", -70)\n    sleep(560)\n    rfa_robot.stop()\n\ndef turn_left():\n    rfa_robot.motor("left", -70)\n    rfa_robot.motor("right", 70)\n    sleep(560)\n    rfa_robot.stop()\n\nwhile True:\n    turn_right()\n    while not try_forward():\n        turn_left()\n';

describe.skipIf(!built)(
  'the maze felt with the whiskers can be solved on the firmware (NG-14)',
  () => {
    const n = nuggetSchema.parse(json('content/nuggets/feel-the-way/nugget.json'));
    const start = fromFile(
      readFileSync(join(root, 'content/nuggets/feel-the-way/start.rfa.json'), 'utf8')
    );
    const naive = FEEL_THE_WAY.replace(
      /while True:[\s\S]*$/,
      'while True:\n    if not try_forward():\n        turn_right()\n'
    );
    it.each([n.world, ...n.maps])(
      '%s: following the wall reaches the finish; the start and a naive turn do not',
      async (world) => {
        expect(await reachesWith(world, FEEL_THE_WAY)).toBe(true);
        expect(await reachesWith(world, start.python ?? '')).toBe(false);
        expect(await reachesWith(world, naive)).toBe(false);
      },
      300_000
    );

    it('fits the short star', () => {
      expect(pythonLines(FEEL_THE_WAY)).toBeLessThanOrEqual(n.short);
    });
  }
);

// The sorting levels (Advanced, NG-14): each post's number is given in the program, its POSTS
// line filled with the numbers of the row on screen before each run (given-posts.ts). The
// reference sorts the post places by number and drives only the gap from one post to the next,
// on its world and every map, in time. Left empty, POSTS gives nothing to sort. Stopping at every
// post back and forth, without sorting, gets there in the end but runs out of time, and so does
// the slow starting program of Six posts before dark (back to the start after each post).
const SORT_POSTS =
  'from microbit import *\nimport rfa_robot\n\nPOSTS = []\n\nhere = -1\n\ndef go_to(post):\n    global here\n    speed = 100 if post > here else -100\n    rfa_robot.motor("left", speed)\n    rfa_robot.motor("right", speed)\n    sleep(1500 * abs(post - here))\n    rfa_robot.stop()\n    here = post\n\nfor p in sorted(range(len(POSTS)), key=lambda i: POSTS[i]):\n    go_to(p)\n';
const EVERY_POST =
  'from microbit import *\nimport rfa_robot\n\nPOSTS = []\n\ndef step(speed):\n    rfa_robot.motor("left", speed)\n    rfa_robot.motor("right", speed)\n    sleep(1500)\n    rfa_robot.stop()\n    sleep(40)\n\nfor post in range(len(POSTS)):\n    step(100)\nfor sweep in range(10):\n    for post in range(len(POSTS) - 1):\n        step(-100 if sweep % 2 == 0 else 100)\n';

describe.skipIf(!built)('the sorting levels can be solved on the firmware (NG-14)', () => {
  const ids = ['line-up-the-posts', 'six-posts'];
  const worlds = ids.flatMap((id) => {
    const n = nuggetSchema.parse(json(`content/nuggets/${id}/nugget.json`));
    return [n.world, ...n.maps].map((world) => [id, world] as const);
  });
  const posts = (world: string) => givenPosts(json(`content/worlds/${world}.json`) as PostsWorld);

  it.each(worlds)(
    '%s on %s: sorting the posts given gets there in time; nothing else does',
    async (id, world) => {
      expect(await reachesWith(world, withGivenPosts(SORT_POSTS, posts(world)))).toBe(true);
      expect(await reachesWith(world, SORT_POSTS)).toBe(false);
      expect(await reachesWith(world, withGivenPosts(EVERY_POST, posts(world)))).toBe(false);
      const start = fromFile(
        readFileSync(join(root, `content/nuggets/${id}/start.rfa.json`), 'utf8')
      ).python;
      expect(await reachesWith(world, withGivenPosts(start ?? '', posts(world)))).toBe(false);
    },
    120_000
  );

  it('fits the short star', () => {
    for (const id of ids) {
      const n = nuggetSchema.parse(json(`content/nuggets/${id}/nugget.json`));
      expect(pythonLines(SORT_POSTS)).toBeLessThanOrEqual(n.short);
    }
  });
});

// How efficient each sorting method is (Advanced, NG-14): in Fewer looks Mpho compares two posts
// only with look(i, j), and every look takes 0.6 s. The clock on each row of seven posts leaves
// time for 14 looks. Inserting each post into a sorted list by halves (at most 14 looks) gets
// there on every row; inserting it from the end of the list (18 looks or more on these rows)
// and the starting program, which looks at every pair (21 looks), run out of time.
const FEWER_LOOKS =
  'from microbit import *\nimport rfa_robot\n\n# The numbers on the posts, left to right. When it runs, this line is filled in.\nPOSTS = []\n\nhere = -1\n\ndef go_to(post):\n    # Drive only the gap from where Mpho is to the post, and stop there.\n    global here\n    speed = 100 if post > here else -100\n    rfa_robot.motor("left", speed)\n    rfa_robot.motor("right", speed)\n    sleep(1500 * abs(post - here))\n    rfa_robot.stop()\n    here = post\n\ndef look(i, j):\n    # Mpho looks at posts i and j: is post i\'s number smaller? Each look takes a moment.\n    sleep(600)\n    return POSTS[i] < POSTS[j]\n\norder = []\nfor p in range(len(POSTS)):\n    lo = 0\n    hi = len(order)\n    while lo < hi:\n        mid = (lo + hi) // 2\n        if look(p, order[mid]):\n            hi = mid\n        else:\n            lo = mid + 1\n    order.insert(lo, p)\nfor p in order:\n    go_to(p)\n';
const FROM_THE_END =
  'from microbit import *\nimport rfa_robot\n\n# The numbers on the posts, left to right. When it runs, this line is filled in.\nPOSTS = []\n\nhere = -1\n\ndef go_to(post):\n    # Drive only the gap from where Mpho is to the post, and stop there.\n    global here\n    speed = 100 if post > here else -100\n    rfa_robot.motor("left", speed)\n    rfa_robot.motor("right", speed)\n    sleep(1500 * abs(post - here))\n    rfa_robot.stop()\n    here = post\n\ndef look(i, j):\n    # Mpho looks at posts i and j: is post i\'s number smaller? Each look takes a moment.\n    sleep(600)\n    return POSTS[i] < POSTS[j]\n\norder = []\nfor p in range(len(POSTS)):\n    k = len(order)\n    while k > 0 and look(p, order[k - 1]):\n        k -= 1\n    order.insert(k, p)\nfor p in order:\n    go_to(p)\n';

describe.skipIf(!built)('fewer looks can be solved on the firmware (NG-14)', () => {
  const n = nuggetSchema.parse(json('content/nuggets/fewer-looks/nugget.json'));
  const posts = (world: string) => givenPosts(json(`content/worlds/${world}.json`) as PostsWorld);

  it.each([n.world, ...n.maps])(
    'on %s: sorting by halves gets there in time; looking more does not',
    async (world) => {
      expect(await reachesWith(world, withGivenPosts(FEWER_LOOKS, posts(world)))).toBe(true);
      expect(await reachesWith(world, FEWER_LOOKS)).toBe(false);
      expect(await reachesWith(world, withGivenPosts(FROM_THE_END, posts(world)))).toBe(false);
      const start = fromFile(
        readFileSync(join(root, 'content/nuggets/fewer-looks/start.rfa.json'), 'utf8')
      ).python;
      expect(await reachesWith(world, withGivenPosts(start ?? '', posts(world)))).toBe(false);
    },
    120_000
  );

  it('fits the short star', () => {
    expect(pythonLines(FEWER_LOOKS)).toBeLessThanOrEqual(n.short);
  });
});

// Torch or moonlight (Advanced, NG-14, the AI Lab tie-in): the program trains a small model in the
// simulator. Each night the first spot has a torch and the second only moonlight, then five spots
// with one torch. The light differs every night, so a fixed number works on one night only; keeping
// an example of each and picking the closer one (how the AI Lab's models learn) works every night.
const TORCH_OR_MOONLIGHT =
  'from microbit import *\nimport rfa_robot\n\ndef step():\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n    sleep(1500)\n    rfa_robot.stop()\n\ndef look():\n    total = 0\n    for i in range(5):\n        total += display.read_light_level()\n        sleep(20)\n    return total / 5\n\nexamples = {}\nstep()\nexamples["torch"] = look()\nstep()\nexamples["moonlight"] = look()\n\nfor spot in range(5):\n    step()\n    seen = look()\n    if abs(examples["torch"] - seen) < abs(examples["moonlight"] - seen):\n        break\n';
const DRIVE_FOUR =
  'from microbit import *\nimport rfa_robot\n\ndef step():\n    rfa_robot.motor("left", 100)\n    rfa_robot.motor("right", 100)\n    sleep(1500)\n    rfa_robot.stop()\n\ndef look():\n    total = 0\n    for i in range(5):\n        total += display.read_light_level()\n        sleep(20)\n    return total / 5\n\nfor spot in range(6):\n    step()\n';

describe.skipIf(!built)('torch or moonlight can be solved on the firmware (NG-14)', () => {
  const n = nuggetSchema.parse(json('content/nuggets/torch-or-moonlight/nugget.json'));
  const start =
    fromFile(readFileSync(join(root, 'content/nuggets/torch-or-moonlight/start.rfa.json'), 'utf8'))
      .python ?? '';

  it.each([n.world, ...n.maps])(
    'on %s: learning from the two examples gets there',
    async (world) => {
      expect(await reachesWith(world, TORCH_OR_MOONLIGHT)).toBe(true);
    },
    120_000
  );

  it('the fixed number works on the first night only, and so does a fixed spot', async () => {
    expect(await reachesWith(n.world, start)).toBe(true);
    for (const world of n.maps) expect(await reachesWith(world, start)).toBe(false);
    const results = await Promise.all([n.world, ...n.maps].map((w) => reachesWith(w, DRIVE_FOUR)));
    expect(results.filter(Boolean).length).toBeLessThanOrEqual(1);
  }, 120_000);

  it('fits the short star', () => {
    expect(pythonLines(TORCH_OR_MOONLIGHT)).toBeLessThanOrEqual(n.short);
  });
});
