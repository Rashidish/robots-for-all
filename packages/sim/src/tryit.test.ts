import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  frameAt,
  fourBarRange,
  genevaIndex,
  KIND_DEFS,
  type Machine,
  predictionAnswer,
  type Shape,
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
      'reviewed_by: a published Try it names its reviewer'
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
