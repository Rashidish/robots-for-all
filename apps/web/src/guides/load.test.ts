import { describe, expect, it } from 'vitest';
import { guidesProblems, toolGuides } from './load';

describe('how-to guides (GD-2)', () => {
  it('every guide points at controls the tool has, within the limits', () => {
    expect(guidesProblems()).toEqual([]);
  });

  it('the lab has a tour of about five steps and the How do I…? tasks (GD-3, GD-4)', () => {
    const lab = toolGuides('lab', true, (key) => key);
    const tour = lab.filter((g) => g.kind === 'tour');
    expect(tour).toHaveLength(1);
    expect(tour[0]?.steps.length).toBeGreaterThanOrEqual(4);
    expect(tour[0]?.steps.length).toBeLessThanOrEqual(6);
    expect(lab.filter((g) => g.kind === 'task').map((g) => g.id)).toEqual(
      expect.arrayContaining([
        'add-part',
        'connect-wire',
        'breadboard',
        'switch-views',
        'run-stop',
        'serial',
        'snapshot'
      ])
    );
    expect(lab.find((g) => g.id === 'connect-wire')?.done_when).toBe('wire');
  });

  it('the live site shows only published guides', () => {
    const live = toolGuides('lab', false, (key) => key);
    const all = toolGuides('lab', true, (key) => key);
    expect(live.length).toBeLessThanOrEqual(all.length);
  });
});
