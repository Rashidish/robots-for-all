import { DRIVE_MAX_RPM, driveRpm, frameAfterTurns } from './tryit-drive';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type Challenge,
  challengeKeys,
  checkRoundEntry,
  challengeValues,
  challengeStars,
  drawTarget,
  frameAt,
  fourBarRange,
  genevaIndex,
  KIND_DEFS,
  type Level,
  type Machine,
  onTarget,
  predictionAnswer,
  type Shape,
  steadyMeasures,
  tryItProblems,
  type TryItFile
} from './tryit';

const shape = (shapes: Shape[], id: string) => {
  const s = shapes.find((x) => x.id === id);
  if (!s) throw new Error(`no ${id}`);
  return s;
};

describe('gear train', () => {
  it('a 12-tooth gear driving a 36-tooth one: 3 times slower, 3 times the turning force, other way', () => {
    const m = frameAt('gear-train', { rpm: 30, t1: 12, t2: 36, t3: 0, t4: 0 }, 0).measures;
    expect(m).toMatchObject({ gears: 2, ratio: 3, outputRpm: 10, sameWay: 0, torqueGain: 3 });
  });

  it('an idler in between turns the last gear the same way, at the same ratio', () => {
    const m = frameAt('gear-train', { rpm: 30, t1: 12, t2: 20, t3: 36, t4: 0 }, 0).measures;
    expect(m).toMatchObject({ gears: 3, ratio: 3, outputRpm: 10, sameWay: 1 });
  });

  it('meshing gears touch: their centres are their pitch radii apart, and edges move together', () => {
    const f = frameAt('gear-train', { rpm: 60, t1: 10, t2: 30, t3: 0, t4: 0 }, 0.25);
    const g1 = shape(f.shapes, 'g1');
    const g2 = shape(f.shapes, 'g2');
    if (g1.type !== 'gear' || g2.type !== 'gear') throw new Error('gears');
    expect(g2.x - g1.x).toBe(g1.r + g2.r);
    // A quarter turn of the input in 0.25 s at 60 rpm; the output turns 30° the other way.
    expect(g1.angle).toBeCloseTo(90);
    expect(g2.angle).toBeCloseTo(-30);
  });
});

describe('crank and slider', () => {
  const v = { rpm: 60, crank: 30, rod: 100 };
  it('the stroke is twice the crank, from crank + rod to rod − crank', () => {
    expect(frameAt('crank-slider', v, 0).measures).toMatchObject({ position: 130, stroke: 60 });
    expect(frameAt('crank-slider', v, 0.5).measures['position']).toBeCloseTo(70);
  });

  it('at a quarter turn the slider moves at the crank joint’s speed', () => {
    // 60 rpm is 2π rad/s; the joint moves at 30 × 2π ≈ 188.5 mm/s, towards the crank.
    expect(frameAt('crank-slider', v, 0.25).measures['speed']).toBeCloseTo(-188.5, 0);
  });

  it('a rod no longer than the crank locks, and says why', () => {
    expect(frameAt('crank-slider', { rpm: 60, crank: 50, rod: 40 }, 0).lock).toBe('rod-too-short');
  });
});

describe('four-bar linkage', () => {
  it('a crank-rocker (Grashof, shortest link the crank) turns fully and the rocker swings', () => {
    const v = { rpm: 30, ground: 100, crank: 40, coupler: 120, rocker: 80 };
    expect(fourBarRange(v)).toMatchObject({ assembles: true, turnsFully: true });
    const f = frameAt('four-bar', v, 0.7);
    expect(f.lock).toBeNull();
    expect(f.measures['turnsFully']).toBe(1);
    expect(f.measures['swing']).toBeGreaterThan(30);
    expect(f.measures['swing']).toBeLessThan(180);
    // Every joint keeps its link's length.
    const coupler = shape(f.shapes, 'coupler');
    if (coupler.type !== 'bar') throw new Error('bar');
    expect(Math.hypot(coupler.x2 - coupler.x1, coupler.y2 - coupler.y1)).toBeCloseTo(120);
  });

  it('a linkage that breaks Grashof’s rule rocks between its limits instead of turning', () => {
    const v = { rpm: 30, ground: 100, crank: 90, coupler: 60, rocker: 80 };
    const range = fourBarRange(v);
    expect(range).toMatchObject({ assembles: true, turnsFully: false });
    for (const t of [0, 0.4, 1.3, 2.9]) {
      const f = frameAt('four-bar', v, t);
      expect(f.lock).toBeNull();
      expect(f.measures['turnsFully']).toBe(0);
      expect(f.measures['angle']).toBeGreaterThanOrEqual(0);
    }
    // It starts at one end of the arc it can reach.
    expect(range.to - range.from).toBeGreaterThan(10);
    expect(range.to - range.from).toBeLessThan(360);
  });

  it('one link as long as the other three can never be joined: this linkage locks', () => {
    const v = { rpm: 30, ground: 200, crank: 40, coupler: 60, rocker: 80 };
    expect(fourBarRange(v).assembles).toBe(false);
    expect(frameAt('four-bar', v, 0).lock).toBe('too-long');
  });
});

describe('cam', () => {
  it('an eccentric lifts its follower by twice its offset', () => {
    const v = { rpm: 60, radius: 30, offset: 10 };
    expect(frameAt('cam', v, 0).measures).toMatchObject({ lift: 20, rise: 20 });
    expect(frameAt('cam', v, 0.5).measures['lift']).toBeCloseTo(0);
    expect(frameAt('cam', v, 0.25).measures['lift']).toBeCloseTo(10);
  });
});

describe('belt and pulleys', () => {
  it('a small pulley driving one twice as big: half the speed, same way; crossed, the other way', () => {
    const open = { rpm: 100, d1: 20, d2: 40, centres: 100, crossed: 0 };
    expect(frameAt('pulley', open, 0).measures).toMatchObject({
      ratio: 2,
      outputRpm: 50,
      sameWay: 1
    });
    expect(frameAt('pulley', { ...open, crossed: 1 }, 0).measures['sameWay']).toBe(0);
  });

  it('the belt touches each pulley square on, and its length follows the usual formula', () => {
    const v = { rpm: 60, d1: 40, d2: 80, centres: 150, crossed: 0 };
    const f = frameAt('pulley', v, 0);
    const top = shape(f.shapes, 'belt-top');
    if (top.type !== 'bar') throw new Error('bar');
    // Distance from each centre to the belt line is that pulley's radius.
    const dist = (px: number, py: number) =>
      Math.abs(
        (top.y2 - top.y1) * px - (top.x2 - top.x1) * py + top.x2 * top.y1 - top.y2 * top.x1
      ) / Math.hypot(top.x2 - top.x1, top.y2 - top.y1);
    expect(dist(0, 0)).toBeCloseTo(20);
    expect(dist(150, 0)).toBeCloseTo(40);
    // Open belt: 2C + π(D1 + D2)/2 + (D2 − D1)²/4C, near enough for these sizes.
    const approx = 2 * 150 + (Math.PI * 120) / 2 + 40 ** 2 / 600;
    expect(f.measures['beltLength']).toBeCloseTo(approx, 0);
  });

  it('pulleys too close together touch, and say so', () => {
    const v = { rpm: 60, d1: 100, d2: 100, centres: 90, crossed: 0 };
    expect(frameAt('pulley', v, 0).lock).toBe('pulleys-touch');
  });
});

describe('Geneva drive', () => {
  it('starts at rest and turns one step (360/n degrees) for each turn of the driver', () => {
    expect(genevaIndex(4, 30, 0)).toBeCloseTo(0);
    expect(genevaIndex(4, 30, 2 * Math.PI)).toBeCloseTo(Math.PI / 2);
    expect(genevaIndex(6, 30, 3 * 2 * Math.PI)).toBeCloseTo(Math.PI);
    // Resting for the first part of the turn.
    expect(genevaIndex(4, 30, 0.5)).toBeCloseTo(0);
  });

  it('moves smoothly while the peg is in a slot, and rests for half a turn plus 1/n', () => {
    let last = -1;
    for (let t = 0; t <= 2 * Math.PI; t += 0.01) {
      const now = genevaIndex(5, 25, t);
      expect(now).toBeGreaterThanOrEqual(last - 1e-9);
      last = now;
    }
    expect(frameAt('geneva', { rpm: 60, slots: 4, arm: 30 }, 0).measures).toMatchObject({
      stepAngle: 90,
      dwell: 0.75,
      moving: 0,
      index: 0
    });
    expect(frameAt('geneva', { rpm: 60, slots: 4, arm: 30 }, 0.5).measures['moving']).toBe(1);
  });
});

describe('geared crank', () => {
  it('a 10-tooth motor gear on a 30-tooth crank gear: a third of the speed, same stroke', () => {
    const v = { rpm: 90, t1: 10, t2: 30, crank: 20, rod: 80 };
    expect(frameAt('geared-crank', v, 0).measures).toMatchObject({
      crankRpm: 30,
      strokesPerMinute: 30,
      stroke: 40,
      position: 100
    });
  });
});

const machine = (over: Partial<Machine> = {}): Machine => ({
  id: 'train',
  kind: 'gear-train',
  sliders: [
    { id: 'rpm', min: 10, max: 60, value: 30 },
    { id: 't1', min: 8, max: 40, value: 12 },
    { id: 't2', min: 8, max: 40, value: 36 },
    { id: 't3', min: 0, max: 40, value: 0 },
    { id: 't4', min: 0, max: 40, value: 0 }
  ],
  junior: 't2',
  predict: 'direction',
  ...over
});
const file = (machines: Machine[]): TryItFile => ({
  format: 'robot-for-all-try-it',
  version: 1,
  status: 'in_review',
  reviewed_by: null,
  machines
});

describe('try-it.json checks', () => {
  it('accepts a good machine', () => {
    expect(tryItProblems(file([machine()]))).toEqual([]);
  });

  it('a published Try it names its reviewer', () => {
    expect(tryItProblems({ ...file([machine()]), status: 'published' })).toEqual([
      'reviewed_by: a published Try it names its reviewer',
      'challenges: a published Try it has 3 to 5'
    ]);
  });

  it('names each problem with where it is', () => {
    const bad = machine({ junior: 'nope', predict: 'turns-fully' });
    bad.sliders[0] = { id: 'rpm', min: 0, max: 500, value: 30 };
    bad.sliders.pop();
    expect(tryItProblems(file([bad]))).toEqual([
      'machines[0].sliders[0]: min and max inside 1 to 120, min not above max',
      'machines[0].sliders: "t4" is missing',
      'machines[0].junior: the id of one of its sliders',
      'machines[0].predict: one of direction, speed'
    ]);
  });

  it('refuses a linkage that can’t be joined up at the start', () => {
    const m: Machine = {
      id: 'arm',
      kind: 'four-bar',
      sliders: [
        { id: 'rpm', min: 10, max: 60, value: 30 },
        { id: 'ground', min: 100, max: 200, value: 200 },
        { id: 'crank', min: 20, max: 60, value: 40 },
        { id: 'coupler', min: 20, max: 100, value: 60 },
        { id: 'rocker', min: 20, max: 100, value: 80 }
      ],
      junior: 'crank',
      predict: 'turns-fully'
    };
    expect(tryItProblems(file([m]))).toEqual([
      "machines[0]: these lengths can't be joined up at any crank angle"
    ]);
  });
});

describe('predictions', () => {
  it('work out the answer from the machine', () => {
    expect(predictionAnswer(machine())).toBe('opposite');
    expect(predictionAnswer(machine({ predict: 'speed' }))).toBe('slower');
    expect(predictionAnswer(machine({ predict: 'speed', change: { slider: 't2', to: 12 } }))).toBe(
      'faster'
    );
  });
});

describe('the topics’ Try its (content/machines/<id>/try-it.json)', () => {
  const root = join(__dirname, '../../../content/machines');
  const topics = readdirSync(root).filter((d) => existsSync(join(root, d, 'try-it.json')));
  const FIRST = ['gear-train', 'linkage', 'crank', 'cam', 'pulley', 'geneva-wheel'];

  it('the first machines are there (TI-a)', () => {
    expect(topics).toEqual(expect.arrayContaining(FIRST));
  });

  for (const id of topics) {
    it(`${id}: the file passes its checks and every machine runs`, () => {
      const raw: unknown = JSON.parse(readFileSync(join(root, id, 'try-it.json'), 'utf8'));
      expect(tryItProblems(raw)).toEqual([]);
      for (const m of (raw as TryItFile).machines) {
        expect(KIND_DEFS[m.kind]).toBeDefined();
        for (const t of [0, 0.37, 1.9]) {
          const f = frameAt(m.kind, Object.fromEntries(m.sliders.map((s) => [s.id, s.value])), t);
          expect(f.lock).toBeNull();
          for (const s of f.shapes)
            for (const n of Object.values(s)) if (typeof n === 'number') expect(n).not.toBeNaN();
        }
        expect(predictionAnswer(m)).toBeTruthy();
      }
    });
  }
});

/** A small seeded random, so the search below is the same every run. */
function seeded(seed: number) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

/** Can a learner at this level reach the target by moving the sliders they have? */
function reachable(m: Machine, c: Challenge, target: number, level: Level): boolean {
  const random = seeded(7);
  const moving = level === 'junior' ? m.sliders.filter((s) => s.id === m.junior) : m.sliders;
  for (let i = 0; i < 20000; i++) {
    const v = challengeValues(c, m);
    for (const s of moving) {
      const step = KIND_DEFS[m.kind].params.find((p) => p.id === s.id)?.step ?? 1;
      v[s.id] = s.min + Math.round((random() * (s.max - s.min)) / step) * step;
    }
    const measures = steadyMeasures(m, v);
    if (measures && onTarget(c, target, measures)) return true;
  }
  return false;
}

describe('named challenges (TI-9 to TI-13)', () => {
  const gears: Machine = {
    id: 'gears',
    kind: 'gear-train',
    sliders: [
      { id: 'rpm', min: 5, max: 60, value: 30 },
      { id: 't1', min: 8, max: 40, value: 12 },
      { id: 't2', min: 8, max: 40, value: 36 },
      { id: 't3', min: 0, max: 40, value: 0 },
      { id: 't4', min: 0, max: 40, value: 0 }
    ],
    junior: 't2',
    predict: 'direction'
  };
  const slow: Challenge = {
    id: 'slow',
    machine: 'gears',
    measure: 'ratio',
    targets: [2, 3, 4],
    levels: ['middle'],
    hints: 2,
    changes: 3
  };
  const file = (challenges: unknown[]) => ({
    format: 'robot-for-all-try-it',
    version: 1,
    status: 'in_review',
    reviewed_by: null,
    machines: [gears],
    challenges
  });

  it('a target is on the mark within 5%, and 0 means exactly', () => {
    expect(onTarget(slow, 3, { ratio: 3.1 })).toBe(true);
    expect(onTarget(slow, 3, { ratio: 3.2 })).toBe(false);
    expect(onTarget({ ...slow, measure: 'sameWay' }, 0, { sameWay: 0 })).toBe(true);
    expect(onTarget({ ...slow, measure: 'sameWay' }, 0, { sameWay: 1 })).toBe(false);
    expect(onTarget(slow, 3, {})).toBe(false);
  });

  it('each go draws a target, never one the machine already meets as it starts', () => {
    // The machine starts at 3 times slower, so 3 is never drawn.
    const drawn = new Set(Array.from({ length: 50 }, (_, i) => drawTarget(slow, gears, seeded(i))));
    expect([...drawn].sort()).toEqual([2, 4]);
  });

  it('stars: solved, then within the changes, then with a right prediction', () => {
    expect(challengeStars(slow, { solved: false, changes: 0, predictedRight: true })).toBe(0);
    expect(challengeStars(slow, { solved: true, changes: 4, predictedRight: true })).toBe(1);
    expect(challengeStars(slow, { solved: true, changes: 3, predictedRight: false })).toBe(2);
    expect(challengeStars(slow, { solved: true, changes: 1, predictedRight: true })).toBe(3);
  });

  it('the checks: measures that keep still, known machines, sensible numbers', () => {
    expect(tryItProblems(file([slow]))).toEqual([]);
    const bad = tryItProblems(
      file([
        { ...slow, measure: 'inputTurns' },
        { ...slow, id: 'Bad-id', machine: 'nope' },
        { ...slow, id: 'b', targets: [], levels: ['all'], hints: 4, changes: 0, margin: 1 }
      ])
    );
    expect(bad.join('\n')).toMatch(/challenges\[0\]\.measure/);
    expect(bad.join('\n')).toMatch(/challenges\[1\]\.id/);
    expect(bad.join('\n')).toMatch(/challenges\[1\]\.machine/);
    for (const f of ['targets', 'levels', 'hints', 'changes', 'margin'])
      expect(bad.join('\n')).toContain(`challenges[2].${f}`);
    expect(tryItProblems(file([slow, slow]))).toEqual(['challenges[1].id: "slow" is used twice']);
    expect(tryItProblems(file([{ ...slow, start: { t1: 99, wheel: 2 } }]))).toEqual([
      "challenges[0].start: values for its machine's sliders, inside their ranges"
    ]);
    // A challenge can start somewhere else, and then draws from there.
    const from36 = { ...slow, start: { t1: 12, t2: 24 } };
    expect(tryItProblems(file([from36]))).toEqual([]);
    expect(drawTarget(from36, gears, () => 0)).toBe(3);
    expect(tryItProblems({ ...file([slow]), status: 'published', reviewed_by: 'A' })).toEqual([
      'challenges: a published Try it has 3 to 5'
    ]);
  });

  it('the words a challenge needs', () => {
    expect(challengeKeys(slow)).toEqual([
      'tryit_ch_slow_name',
      'tryit_ch_slow_goal',
      'tryit_ch_slow_hint_one',
      'tryit_ch_slow_hint_two'
    ]);
  });
});

describe('the topics’ challenges', () => {
  const root = join(__dirname, '../../../content/machines');
  const words = JSON.parse(
    readFileSync(join(__dirname, '../../../content/i18n/en.json'), 'utf8')
  ) as Record<string, string>;
  const files = readdirSync(root)
    .filter((d) => existsSync(join(root, d, 'try-it.json')))
    .map((d) => ({
      topic: d,
      file: JSON.parse(readFileSync(join(root, d, 'try-it.json'), 'utf8')) as TryItFile
    }));
  const all = files.flatMap(({ topic, file }) =>
    (file.challenges ?? []).map((c) => ({ topic, file, c }))
  );

  it('each of the first topics has 3 to 5, with ids used once across topics', () => {
    for (const { file } of files) expect((file.challenges ?? []).length).toBeGreaterThanOrEqual(3);
    const ids = all.map(({ c }) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const { topic, file, c } of all) {
    it(`${topic} / ${c.id}: has its words, and every target can be reached at every level`, () => {
      for (const key of challengeKeys(c)) expect(words[key], key).toBeTruthy();
      const goal = words[`tryit_ch_${c.id}_goal`] ?? '';
      // Junior shows no numbers, so a Junior goal has none to fill in.
      if (c.levels.includes('junior')) expect(goal).not.toContain('{n}');
      const machine = file.machines.find((m) => m.id === c.machine);
      expect(machine).toBeDefined();
      if (!machine) return;
      for (const level of c.levels)
        for (const target of c.targets)
          expect(reachable(machine, c, target, level), `${target} at ${level}`).toBe(true);
      // Something is left to do from the start.
      const start = steadyMeasures(machine, challengeValues(c, machine)) ?? {};
      expect(c.targets.some((t) => !onTarget(c, t, start))).toBe(true);
    });
  }
});

describe('Try it round entries (TI-c2d)', () => {
  const cam = JSON.parse(
    readFileSync(new URL('../../../content/machines/cam/try-it.json', import.meta.url), 'utf8')
  ) as TryItFile;
  const base = { rpm: 20, radius: 30, offset: 8 };
  const machine = cam.machines[0];
  const riseAt = (offset: number) =>
    machine ? (steadyMeasures(machine, { ...base, offset })?.['rise'] ?? NaN) : NaN;

  it('is done on target, scoring the exact target highest; off target fails', () => {
    const exact = [...Array(201).keys()].map((i) => i / 10).find((o) => riseAt(o) === 12);
    expect(exact).toBeDefined();
    expect(checkRoundEntry(cam, 'gentle_lift', 12, { ...base, offset: exact })).toEqual({
      status: 'done',
      score: 100,
      value: 12
    });
    const far = checkRoundEntry(cam, 'gentle_lift', 12, { ...base, offset: 0 });
    expect(far).toMatchObject({ status: 'failed', score: 0 });
  });

  it('refuses values it can’t read: missing, extra, out of range, another challenge', () => {
    expect(checkRoundEntry(cam, 'gentle_lift', 12, { rpm: 20, radius: 30 })).toBeNull();
    expect(checkRoundEntry(cam, 'gentle_lift', 12, { ...base, extra: 1 })).toBeNull();
    expect(checkRoundEntry(cam, 'gentle_lift', 12, { ...base, offset: 99 })).toBeNull();
    expect(checkRoundEntry(cam, 'gentle_lift', 12, { ...base, offset: '8' })).toBeNull();
    expect(checkRoundEntry(cam, 'slow_and_strong', 3, base)).toBeNull();
    expect(checkRoundEntry(cam, 'gentle_lift', 12, null)).toBeNull();
  });
});

describe('drive it with code (TI-16)', () => {
  it('turns the motor’s percent into the input’s turns a minute, backwards in reverse', () => {
    expect(driveRpm(100)).toBe(DRIVE_MAX_RPM);
    expect(driveRpm(-50)).toBe(-DRIVE_MAX_RPM / 2);
    expect(driveRpm(0)).toBe(0);
    expect(driveRpm(250)).toBe(DRIVE_MAX_RPM);
    expect(driveRpm(Number.NaN)).toBe(0);
  });

  it('draws the machine after a number of input turns, whatever its own speed', () => {
    const v = { rpm: 30, t1: 12, t2: 36, t3: 0, t4: 0 };
    expect(frameAfterTurns('gear-train', v, 2)).toEqual(
      frameAt('gear-train', { ...v, rpm: 60 }, 2)
    );
    // Half a turn at 30 turns a minute takes a second: the same picture.
    expect(frameAfterTurns('gear-train', v, 0.5).shapes).toEqual(
      frameAt('gear-train', v, 1).shapes
    );
  });
});

describe('Feel the difference parts (TI-d4, worked examples)', () => {
  it('a ball bearing lets a wheel spin over a hundred times longer than rubbing card', () => {
    // Slows by 2μ g r ÷ R²: card μ 0.6 → 7.06 rad/s²; from 2π rad/s that's 0.89 s.
    const card = frameAt('bearing', { rpm: 60, diameter: 100, bearing: 0 }, 0).measures;
    const ball = frameAt('bearing', { rpm: 60, diameter: 100, bearing: 1 }, 0).measures;
    expect(card).toMatchObject({ spinSeconds: 0.9, coastTurns: 0.4 });
    expect(ball).toMatchObject({ spinSeconds: 106.7, coastTurns: 53.4 });
    // A straw bushing is in between.
    expect(
      frameAt('bushing', { rpm: 60, diameter: 100, bushing: 1 }, 0).measures['spinSeconds']
    ).toBe(2.1);
  });

  it('a thrust washer takes the push needed to turn a loaded turntable down to under a third', () => {
    expect(frameAt('thrust-washer', { rpm: 20, weight: 500, washer: 0 }, 0).measures).toEqual({
      push: 27.8
    });
    expect(frameAt('thrust-washer', { rpm: 20, weight: 500, washer: 1 }, 0).measures).toEqual({
      push: 8.3
    });
  });

  it('a collar holds a wheel a snug hole lets slide', () => {
    const loose = frameAt('collar', { rpm: 20, side: 200, collar: 0 }, 2);
    expect(loose.measures).toMatchObject({ holds: 0, spare: -100 });
    expect(loose.measures['drift']).toBeGreaterThan(0);
    expect(frameAt('collar', { rpm: 20, side: 200, collar: 1 }, 2).measures).toEqual({
      holds: 1,
      spare: 800,
      drift: 0
    });
  });

  it('a key makes a drum lift a load its grip alone lets slip', () => {
    const slips = frameAt('key', { rpm: 30, weight: 400, key: 0 }, 1).measures;
    expect(slips).toMatchObject({ holds: 0, lifted: 0 });
    // Half a turn of a 20 mm drum lifts 20π ≈ 62.8 mm.
    expect(frameAt('key', { rpm: 30, weight: 400, key: 1 }, 1).measures).toMatchObject({
      holds: 1,
      lifted: 62.8
    });
  });

  it('a 1.25 mm thread takes 8 turns to move the nut 1 cm', () => {
    expect(frameAt('thread', { rpm: 60, pitch: 1.25 }, 2).measures).toEqual({
      turnsPerCm: 8,
      nutSpeed: 1.25,
      travelled: 2.5
    });
  });

  it('predicts with and without the part', () => {
    const collarMachine: Machine = {
      id: 'c',
      kind: 'collar',
      sliders: [
        { id: 'rpm', min: 10, max: 60, value: 20 },
        { id: 'side', min: 0, max: 500, value: 200 },
        { id: 'collar', min: 0, max: 1, value: 0 }
      ],
      junior: 'collar',
      predict: 'holds',
      change: { slider: 'collar', to: 1 }
    };
    expect(predictionAnswer(collarMachine)).toBe('yes');
    const bolt: Machine = {
      id: 't',
      kind: 'thread',
      sliders: [
        { id: 'rpm', min: 10, max: 120, value: 30 },
        { id: 'pitch', min: 0.5, max: 3, value: 1 }
      ],
      junior: 'pitch',
      predict: 'turns',
      change: { slider: 'pitch', to: 2 }
    };
    expect(predictionAnswer(bolt)).toBe('fewer');
  });
});

describe('flywheel, spring and damper (TI-d3, worked examples)', () => {
  it('a 200 g, 100 mm flywheel at 60 rpm stores ½ × (½ m r²) × ω² ≈ 4.9 mJ', () => {
    // I = ½ × 0.2 × 0.05² = 0.00025 kg m²; ω = 2π; ½ I ω² ≈ 0.00493 J.
    expect(frameAt('flywheel', { rpm: 60, diameter: 100, mass: 200, kick: 1 }, 0).measures).toEqual(
      { energy: 4.9, wobble: 10.1, coastTurns: 4.9, flywheelRpm: 60 }
    );
    // Twice the mass: twice the energy, half the wobble.
    expect(
      frameAt('flywheel', { rpm: 60, diameter: 100, mass: 400, kick: 1 }, 0).measures['wobble']
    ).toBe(5.1);
  });

  it('a 500 g weight stretches a 50 N/m spring 98 mm and bounces 95.5 times a minute', () => {
    const slow = frameAt('spring', { rpm: 30, stiffness: 50, weight: 500, shake: 5 }, 0);
    expect(slow.measures).toMatchObject({ stretch: 98.1, naturalBpm: 95.5, amplitude: 5.5 });
    // Shaken near its own bounce speed, the bounce grows (resonance).
    const near = frameAt('spring', { rpm: 90, stiffness: 50, weight: 500, shake: 5 }, 0);
    expect(near.measures['amplitude']).toBe(34.2);
  });

  it('damping keeps the bounce down near resonance', () => {
    const v = { rpm: 90, stiffness: 50, weight: 500, shake: 5, damping: 10 };
    expect(frameAt('damper', v, 0).measures).toMatchObject({
      amplitude: 22.8,
      peakAmplitude: 25.1
    });
    expect(frameAt('damper', { ...v, damping: 50 }, 0).measures['amplitude']).toBe(5.3);
  });

  it('predicts a longer coast for a heavier flywheel', () => {
    const fly: Machine = {
      id: 'f',
      kind: 'flywheel',
      sliders: [
        { id: 'rpm', min: 10, max: 120, value: 60 },
        { id: 'diameter', min: 40, max: 200, value: 100 },
        { id: 'mass', min: 50, max: 1000, value: 200 },
        { id: 'kick', min: 0.1, max: 5, value: 1 }
      ],
      junior: 'mass',
      predict: 'coast',
      change: { slider: 'mass', to: 600 }
    };
    expect(predictionAnswer(fly)).toBe('longer');
    expect(predictionAnswer({ ...fly, change: { slider: 'kick', to: 3 } })).toBe('shorter');
  });
});

describe('ratchet, lever, wheel and axle, scissor lift, universal joint (TI-d2, worked examples)', () => {
  it('a 40° swing moves a 12-tooth ratchet one tooth (30°) a swing, after 10° of slipping', () => {
    const v = { rpm: 30, teeth: 12, swing: 40 };
    expect(frameAt('ratchet', v, 0).measures).toEqual({
      toothAngle: 30,
      teethPerSwing: 1,
      stepAngle: 30,
      outputRpm: 2.5,
      wheelAngle: 0
    });
    // Half a crank turn (1 s at 30 rpm) is the end of the forward stroke: one tooth on.
    expect(frameAt('ratchet', v, 1).measures['wheelAngle']).toBe(30);
    // On the way back the wheel is held.
    expect(frameAt('ratchet', v, 1.5).measures['wheelAngle']).toBe(30);
    // A swing smaller than one tooth never moves it.
    expect(frameAt('ratchet', { ...v, swing: 20 }, 1).measures['wheelAngle']).toBe(0);
  });

  it('a lever with the push twice as far from the pivot halves the push', () => {
    expect(frameAt('lever', { rpm: 20, effort: 100, load: 50, weight: 400 }, 0).measures).toEqual({
      advantage: 2,
      push: 200,
      loadMoves: 0.5,
      loadHeight: 0
    });
    // A quarter turn of the crank tips the beam 15°: the load end is 50 × sin 15° ≈ 12.9 mm up.
    expect(
      frameAt('lever', { rpm: 15, effort: 100, load: 50, weight: 400 }, 1).measures['loadHeight']
    ).toBe(12.9);
  });

  it('a 100 mm wheel on a 20 mm axle takes a fifth of the push and winds 20π mm a turn', () => {
    const f = frameAt('wheel-axle', { rpm: 60, wheel: 100, axle: 20, weight: 500 }, 1);
    expect(f.measures).toEqual({ advantage: 5, push: 100, ropeSpeed: 62.8, lifted: 62.8 });
  });

  it('a scissor lift: each stage stands √(arm² − width²) high', () => {
    const v = { rpm: 20, stages: 2, arms: 80, crank: 10 };
    // Widest 76 mm (√624 ≈ 24.98 a stage), narrowest 56 mm (√3264 ≈ 57.13 a stage).
    expect(frameAt('scissor', v, 0).measures).toEqual({
      height: 50,
      maxHeight: 114.3,
      liftRange: 64.3,
      liftPerMm: 3.22
    });
    expect(frameAt('scissor', { ...v, stages: 4 }, 0).measures['liftRange']).toBe(128.6);
    // A crank that pulls the feet too close together locks it.
    expect(frameAt('scissor', { ...v, arms: 40, crank: 30 }, 0).lock).toBe('feet-too-close');
  });

  it('a universal joint at 60° turns as often as its input, between half and twice as fast', () => {
    const f = frameAt('u-joint', { rpm: 30, angle: 60 }, 0);
    expect(f.measures).toMatchObject({ outputRpm: 30, minRpm: 15, maxRpm: 60, speedNow: 60 });
    // Straight shafts: no wobble, no lag.
    expect(frameAt('u-joint', { rpm: 30, angle: 0 }, 0.3).measures).toMatchObject({
      minRpm: 30,
      maxRpm: 30,
      speedNow: 30,
      lag: 0
    });
  });

  it('predicts the push and the speed after a change', () => {
    const lever: Machine = {
      id: 'l',
      kind: 'lever',
      sliders: [
        { id: 'rpm', min: 10, max: 40, value: 20 },
        { id: 'effort', min: 20, max: 150, value: 50 },
        { id: 'load', min: 20, max: 150, value: 50 },
        { id: 'weight', min: 50, max: 1000, value: 400 }
      ],
      junior: 'effort',
      predict: 'effort',
      change: { slider: 'effort', to: 100 }
    };
    expect(predictionAnswer(lever)).toBe('less');
    expect(predictionAnswer({ ...lever, change: { slider: 'load', to: 100 } })).toBe('more');
    // Without a change: more or less than the load's weight.
    const { id, kind, sliders, junior, predict } = lever;
    expect(predictionAnswer({ id, kind, sliders, junior, predict })).toBe('less');
    const joint: Machine = {
      id: 'u',
      kind: 'u-joint',
      sliders: [
        { id: 'rpm', min: 10, max: 60, value: 30 },
        { id: 'angle', min: 0, max: 45, value: 0 }
      ],
      junior: 'angle',
      predict: 'speed',
      change: { slider: 'angle', to: 30 }
    };
    // The same speed on average, whatever the angle.
    expect(predictionAnswer(joint)).toBe('same');
  });
});

describe('rack, worm and planetary gears (TI-d1, worked examples)', () => {
  it('a 12-tooth pinion moves the rack 2π × 12 mm a turn', () => {
    const f = frameAt('rack', { rpm: 30, teeth: 12 }, 1); // half a turn
    expect(f.measures).toEqual({ travelPerTurn: 75.4, rackSpeed: 37.7, travelled: 37.7 });
    expect(f.lock).toBeNull();
  });

  it('a worm with one thread moves a 20-tooth wheel one tooth a turn', () => {
    expect(frameAt('worm', { rpm: 60, starts: 1, teeth: 20 }, 0).measures).toMatchObject({
      ratio: 20,
      outputRpm: 3,
      torqueGain: 20
    });
    expect(frameAt('worm', { rpm: 60, starts: 2, teeth: 20 }, 0).measures['outputRpm']).toBe(6);
  });

  it('planets inside a fixed ring carry the carrier the same way, sun ÷ (sun + ring) as fast', () => {
    const v = { rpm: 60, sun: 12, planet: 12 };
    expect(frameAt('planetary', v, 0).measures).toEqual({
      ring: 36,
      ratio: 4,
      outputRpm: 15,
      sameWay: 1,
      torqueGain: 4
    });
    // One turn of the sun turns the carrier a quarter: the first planet goes from 3 o'clock to 6.
    const planet = frameAt('planetary', v, 1).shapes.find((s) => s.id === 'planet-0');
    expect(planet?.type === 'gear' && [Math.round(planet.x), Math.round(planet.y)]).toEqual([
      0, 24
    ]);
  });

  it('asks which is faster after a change for the rack', () => {
    const m: Machine = {
      id: 'r',
      kind: 'rack',
      sliders: [
        { id: 'rpm', min: 10, max: 60, value: 30 },
        { id: 'teeth', min: 8, max: 40, value: 12 }
      ],
      junior: 'teeth',
      predict: 'speed',
      change: { slider: 'teeth', to: 24 }
    };
    expect(predictionAnswer(m)).toBe('faster');
  });
});
