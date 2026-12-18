import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SURE,
  MIN_SAMPLES,
  guess,
  modelCard,
  readModel,
  roundTo100,
  train,
  trainingProblems,
  type AiClass,
  type Sample
} from './model';

const classes: AiClass[] = [
  { id: 'c1', name: 'wave', picture: 'HAPPY' },
  { id: 'c2', name: 'still', picture: 'ASLEEP' }
];

/** Samples around a point, the same every run; the last number never changes. */
function around(classId: string, centre: number[], n = MIN_SAMPLES): Sample[] {
  return Array.from({ length: n }, (_, k) => ({
    classId,
    features: centre.map((v, i) => (i < 2 ? v + Math.sin(k * 7 + i) * 0.2 : v))
  }));
}

const samples = [...around('c1', [3, 0, 1]), ...around('c2', [0, 0, 1])];

describe('AI Lab models (AI-4, AI-6, AI-15)', () => {
  it('needs two to six named classes and five samples each', () => {
    expect(trainingProblems(classes, samples)).toEqual([]);
    expect(trainingProblems(classes.slice(0, 1), samples)).toContain('ai_need_classes');
    expect(trainingProblems(classes, samples.slice(1))).toContain('ai_need_samples');
    expect(
      trainingProblems(
        classes.map((c) => (c.id === 'c2' ? { ...c, name: ' ' } : c)),
        samples
      )
    ).toContain('ai_need_name');
    const seven = Array.from({ length: 7 }, (_, i) => ({
      id: `c${i + 1}`,
      name: 'x',
      picture: 'YES'
    }));
    expect(trainingProblems(seven, [])).toContain('ai_too_many_classes');
    expect(trainingProblems(classes, [...samples, { classId: 'c1', features: [1, 2] }])).toContain(
      'ai_bad_sample'
    );
    expect(() => train('movement', classes.slice(0, 1), samples)).toThrow();
  });

  it('guesses the class whose examples a sample looks most like', () => {
    const model = train('movement', classes, samples);
    const wave = guess(model, [2.9, 0.1, 1]);
    expect(wave.classId).toBe('c1');
    expect(wave.certainty[0]).toBeGreaterThan(90);
    expect(wave.certainty.reduce((a, b) => a + b, 0)).toBe(100);
    expect(guess(model, [0.1, 0, 1]).classId).toBe('c2');
  });

  it('chooses no class when it is not sure enough', () => {
    const model = train('movement', classes, samples);
    const between = guess(model, [1.5, 0, 1]);
    expect(Math.max(...between.certainty)).toBeLessThan(DEFAULT_SURE);
    expect(between.classId).toBeNull();
    expect(guess(model, [1.5, 0, 1], 0).classId).not.toBeNull();
  });

  it('a feature that never changes does no harm', () => {
    const model = train('movement', classes, samples);
    expect(model.scale[2]).toBe(1);
    expect(model.mean[2]).toBeCloseTo(1);
  });

  it('keeps whole per cents that add up to 100', () => {
    expect(roundTo100([33.4, 33.3, 33.3])).toEqual([34, 33, 33]);
    expect(roundTo100([50, 50])).toEqual([50, 50]);
    expect(roundTo100([99.6, 0.4])).toEqual([100, 0]);
  });

  it('the model card says what it was trained on', () => {
    const model = train('drawing', classes, [...samples, ...around('c1', [3, 0, 1], 2)]);
    expect(modelCard(model)).toEqual({
      trainer: 'drawing',
      classes: [
        { name: 'wave', picture: 'HAPPY', samples: 7 },
        { name: 'still', picture: 'ASLEEP', samples: 5 }
      ],
      total: 12,
      testedOnOthers: false
    });
  });

  it('reads back only a real model: numbers and class names, nothing else', () => {
    const model = train('sensors', classes, samples);
    const back = readModel(JSON.parse(JSON.stringify({ ...model, extra: 'dropped' })));
    expect(back).toEqual(model);
    expect(back && 'extra' in back).toBe(false);
    expect(readModel(null)).toBeNull();
    expect(readModel({ ...model, format: 'other' })).toBeNull();
    expect(readModel({ ...model, trainer: 'faces' })).toBeNull();
    expect(readModel({ ...model, scale: [1, 0, 1] })).toBeNull();
    expect(readModel({ ...model, centres: [model.centres[0]] })).toBeNull();
    expect(readModel({ ...model, mean: [1, 'x', 2] })).toBeNull();
    expect(
      readModel({ ...model, classes: [classes[0], { ...classes[1], name: 'x'.repeat(30) }] })
    ).toBeNull();
    expect(readModel({ ...model, classes: [classes[0], { ...classes[1], id: 'c1' }] })).toBeNull();
  });
});
