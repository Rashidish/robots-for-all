import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import {
  ANSWERS,
  frameAt,
  KIND_DEFS,
  KINDS,
  type Machine
} from '../../../../packages/sim/src/tryit';
import {
  answerKey,
  changeKey,
  frameBox,
  gearPath,
  meshOffsets,
  machineKey,
  measureKey,
  measureLines,
  questionKey,
  sliderKey,
  speedArrows,
  tryItCsv,
  turnsForOne
} from './view';

const words = en as Record<string, string>;

describe('words', () => {
  it('every slider, measure, machine, question and answer has its words', () => {
    for (const kind of KINDS) {
      expect(words[machineKey(kind)], kind).toBeTruthy();
      for (const p of KIND_DEFS[kind].params) expect(words[sliderKey(p.id)], p.id).toBeTruthy();
      for (const id of Object.keys(frameAt(kind, defaults(kind), 0).measures))
        expect(words[measureKey(id)], id).toBeTruthy();
      for (const p of KIND_DEFS[kind].predictions) {
        expect(words[questionKey(p)], p).toBeTruthy();
        for (const a of ANSWERS[p]) expect(words[answerKey(p, a)], a).toBeTruthy();
      }
    }
  });

  it('keys take no digits', () => {
    expect(sliderKey('t1')).toBe('tryit_s_t_one');
    expect(measureKey('outputRpm')).toBe('tryit_m_output_rpm');
    expect(answerKey('speed', 'same')).toBe('tryit_a_same_speed');
  });
});

const defaults = (kind: (typeof KINDS)[number]) =>
  Object.fromEntries(
    KIND_DEFS[kind].params.map((p) => [
      p.id,
      p.id === 'ground' ? 100 : p.id === 'centres' ? 200 : Math.max(p.min, Math.min(p.max, 30))
    ])
  );

const gears: Machine = {
  id: 'g',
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

describe('levels', () => {
  const m = frameAt('gear-train', { rpm: 30, t1: 12, t2: 36, t3: 0, t4: 0 }, 0).measures;
  it('Junior sees no numbers, Grades 4–7 whole numbers, 8+ everything', () => {
    expect(measureLines('gear-train', 'junior', m)).toEqual([]);
    expect(measureLines('gear-train', 'middle', m).map((l) => [l.id, l.value])).toEqual([
      ['outputRpm', '10'],
      ['sameWay', 'tryit_no']
    ]);
    expect(measureLines('gear-train', 'senior', m).length).toBe(Object.keys(m).length);
    expect(turnsForOne(m)).toBe(3);
    expect(turnsForOne({ ratio: 2.5 })).toBeNull();
  });
});

describe('drawing', () => {
  it('the frame holds the whole machine', () => {
    const box = frameBox(gears, { rpm: 30, t1: 12, t2: 36, t3: 0, t4: 0 });
    // At module 2 a gear is twice its teeth across in mm: 24 and 72, side by side, plus the
    // teeth standing out and a margin.
    expect(box.w).toBeCloseTo(24 + 72 + 4 + 20, 0);
    expect(box.h).toBeCloseTo(72 + 4 + 20, 0);
  });

  it('meshing gears interlock: a tooth on one meets a gap on the next', () => {
    const [a = 0, b = 0, c = 0] = meshOffsets([12, 36, 15]);
    const toothAt = (offsetDeg: number, n: number, angleDeg: number) => {
      const f = ((((angleDeg - offsetDeg) / (360 / n) - 0.325) % 1) + 1) % 1;
      return f < 0.25 || f > 0.75;
    };
    expect(toothAt(a, 12, 0)).toBe(true);
    expect(toothAt(b, 36, 180)).toBe(false);
    expect(toothAt(b, 36, 0)).toBe(!toothAt(c, 15, 180));
  });

  it('speed arrows: the faster gear has the longer arrow, turning the other way', () => {
    const values = { rpm: 10, t1: 12, t2: 36, t3: 0, t4: 0 };
    const arrows = speedArrows('gear-train', values, 1);
    const [g1, g2] = ['g1', 'g2'].map((id) => arrows.find((a) => a.id === id));
    expect(g1 && g2).toBeTruthy();
    // Rim speed is the same where they mesh, so at the top the arrows are equal and opposite.
    expect(Math.abs(g1?.dx ?? 0)).toBeCloseTo(Math.abs(g2?.dx ?? 0), 1);
    expect(Math.sign(g1?.dx ?? 0)).toBe(-Math.sign(g2?.dx ?? 0));
  });

  it('speed arrows: a slider at the end of its stroke is still', () => {
    const values = { rpm: 30, crank: 20, rod: 80 };
    const atEnd = speedArrows('crank-slider', values, 0).find((a) => a.id === 'slider');
    const midway = speedArrows('crank-slider', values, 0.5).find((a) => a.id === 'slider');
    expect(atEnd).toBeUndefined();
    expect(Math.abs(midway?.dx ?? 0)).toBeGreaterThan(5);
  });

  it('a gear has its teeth', () => {
    expect(gearPath(12, 12).split('L').length).toBe(48);
  });
});

describe('CSV', () => {
  it('has seconds then the measures, with their names', () => {
    const csv = tryItCsv(
      [
        { t: 0, m: { position: 130, speed: 0 } },
        { t: 0.05, m: { position: 129.5, speed: -18.2 } }
      ],
      ['position', 'speed'],
      { seconds: 'seconds', labels: { position: 'Slider distance (mm)', speed: 'Speed, mm/s' } }
    );
    expect(csv).toBe('seconds,Slider distance (mm),"Speed, mm/s"\n0,130,0\n0.05,129.5,-18.2\n');
  });
});

describe('the change a prediction is about', () => {
  it('reads bigger, smaller or switched on', () => {
    expect(changeKey(gears)).toBeNull();
    expect(changeKey({ ...gears, change: { slider: 't2', to: 12 } })).toBe('tryit_change_less');
    expect(changeKey({ ...gears, change: { slider: 't2', to: 40 } })).toBe('tryit_change_more');
  });
});
