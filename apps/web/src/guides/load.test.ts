import { describe, expect, it } from 'vitest';
import { guideId, guideLive, guidesProblems, toolGuides } from './load';

describe('how-to guides (GD-2)', () => {
  it('every guide points at controls the tool has, within the limits', () => {
    expect(guidesProblems()).toEqual([]);
  });

  it('Junior lessons have a picture tour of the lab with a few steps (GD-b3b)', () => {
    const guides = toolGuides('labjunior', true, (key) => key);
    expect(guides.map((g) => g.kind)).toEqual(['tour']);
    expect(guides[0]?.steps.map((s) => s.control)).toEqual([
      'tray',
      'board',
      'wire',
      'steps',
      'status'
    ]);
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

  it('the lab panels each have one hint, words filled in (GD-5)', () => {
    const lab = toolGuides('lab', true, (key) => `<${key}>`);
    const hints = lab.flatMap((g) => (g.hint ? [g.hint] : []));
    expect(hints.map((h) => h.at).sort()).toEqual(
      ['board', 'run', 'serial', 'snapshots', 'tray', 'views'].sort()
    );
    expect(new Set(hints.map((h) => h.at)).size).toBe(hints.length);
    expect(hints.every((h) => h.say.startsWith('<guide_lab_'))).toBe(true);
    expect(lab.find((g) => g.kind === 'tour')?.hint).toBeNull();
  });

  it('the live site shows only published guides', () => {
    const live = toolGuides('lab', false, (key) => key);
    const all = toolGuides('lab', true, (key) => key);
    expect(live.length).toBeLessThanOrEqual(all.length);
  });

  it('a withdrawn guide leaves the live site, not the drafts preview (GD-a2)', () => {
    const off = (id: string) => id === 'lab-add-part';
    expect(guideId('lab', 'add-part')).toBe('lab-add-part');
    expect(guideLive('published', 'lab-add-part', off)).toBe(false);
    expect(guideLive('published', 'lab-serial', off)).toBe(true);
    expect(guideLive('in_review', 'lab-serial', off)).toBe(false);
    const drafts = toolGuides('lab', true, (key) => key, off);
    expect(drafts.some((g) => g.id === 'add-part')).toBe(true);
    expect(
      toolGuides(
        'lab',
        false,
        (key) => key,
        () => true
      )
    ).toEqual([]);
  });
});
