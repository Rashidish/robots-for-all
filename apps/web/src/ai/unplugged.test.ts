import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BRAIN_ACTIONS,
  BRAIN_SENSES,
  CREATURES,
  IS_IT_AI,
  RULES,
  SHEETS,
  STEPS,
  TREE_QUESTIONS,
  TREE_THINGS,
  UNPLUGGED_IDS,
  fitting,
  isUnplugged
} from './unplugged';

const en = JSON.parse(
  readFileSync(new URL('../../../../content/i18n/en.json', import.meta.url), 'utf8')
) as Record<string, string>;

describe('AI Unplugged (AI-22)', () => {
  it('has words for every card, step and rule', () => {
    const keys = [
      ...BRAIN_SENSES,
      ...BRAIN_ACTIONS,
      ...TREE_QUESTIONS,
      ...TREE_THINGS,
      ...IS_IT_AI.map((c) => c.key),
      ...RULES.map((r) => r.key),
      ...Object.values(STEPS).flat()
    ];
    expect(keys.filter((k) => !(k in en))).toEqual([]);
  });

  it('draws twelve different creatures, numbered 1 to 12', () => {
    expect(CREATURES.map((c) => c.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const looks = new Set(CREATURES.map((c) => `${c.body}${c.pattern}${c.legs}${c.ears}`));
    expect(looks.size).toBe(12);
  });

  it('gives every secret rule some cards that fit and some that do not', () => {
    for (const r of RULES) {
      const n = fitting(r.fits).length;
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(9);
    }
    expect(fitting(RULES[0].fits)).toEqual([1, 4, 7, 9]);
  });

  it('sorts Is it AI? evenly, so guessing one pile gets half wrong', () => {
    expect(IS_IT_AI.filter((c) => c.ai)).toHaveLength(6);
  });

  it('counts sheets and steps for every activity', () => {
    for (const id of UNPLUGGED_IDS) {
      expect(isUnplugged(id)).toBe(true);
      expect(SHEETS[id]).toBeGreaterThan(0);
      expect(STEPS[id].length).toBeGreaterThanOrEqual(4);
    }
    expect(isUnplugged('other')).toBe(false);
  });
});
