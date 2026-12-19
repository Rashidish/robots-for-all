import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { ICON_NAMES } from '../../../../packages/blocks/src/icons';
import { junior } from './junior';
import { guess, MIN_SAMPLES, train } from './model';

describe('Junior AI (ai-lab AI-23)', () => {
  it('teaches two pictures per trainer, each a micro:bit picture with a caption', () => {
    for (const kind of ['moves', 'shapes'] as const) {
      const classes = junior(kind);
      expect(classes.map((c) => c.id)).toEqual(['c1', 'c2']);
      for (const c of classes) {
        expect(ICON_NAMES).toContain(c.picture);
        expect(Object.keys(en)).toContain(c.name);
      }
    }
  });

  it('trains on five examples each and guesses the right picture', () => {
    const classes = junior('moves').map((c) => ({ id: c.id, name: c.name, picture: c.picture }));
    const samples = [0, 1, 2, 3, 4].flatMap((i) => [
      { classId: 'c1', features: [900 + i * 10, 800, 700, 1.2 + i * 0.01, 1.1, 1] },
      { classId: 'c2', features: [10 + i, 0, 1000, 0.01 * i, 0.02, 0.01] }
    ]);
    expect(samples.filter((s) => s.classId === 'c1')).toHaveLength(MIN_SAMPLES);
    const model = train('movement', classes, samples);
    expect(guess(model, [920, 800, 700, 1.22, 1.1, 1]).classId).toBe('c1');
    expect(guess(model, [12, 0, 1000, 0.02, 0.02, 0.01]).classId).toBe('c2');
  });
});
