import { describe, expect, it } from 'vitest';
import { SPECIAL_SAMPLE } from './sample';
import { blankSpecial, hiddenTeam, isSpecial, type Special, specialProblems } from './special';

const copy = (): Special => structuredClone(SPECIAL_SAMPLE);
const worlds = new Set(['dark-tunnel']);
const cover = { slot: 'cover' as const, bytes: 200_000, face: false, alt: 'A robot in a tunnel' };

describe('the special edition (TB-21)', () => {
  it('passes with the sample', () => {
    expect(specialProblems(SPECIAL_SAMPLE, { worlds, pictures: [cover] })).toEqual([]);
    expect(isSpecial(SPECIAL_SAMPLE)).toBe(true);
    expect(isSpecial({ cover: {} })).toBe(false);
  });

  it('starts empty and blocked', () => {
    const p = specialProblems(blankSpecial());
    expect(p).toContain('Event name: empty');
    expect(p).toContain('Big numbers: four');
    expect(p).toContain("Judges' notes: three tips");
    expect(p).toContain('Results: none yet');
  });

  it('holds the limits', () => {
    const s = copy();
    s.cover.line = 'x'.repeat(29);
    s.story.tips = s.story.tips.slice(0, 2);
    s.run.missions.push('One', 'Two');
    expect(specialProblems(s)).toEqual([
      'Cover line: 29 characters, at most 28',
      "Judges' notes: three tips",
      'The run: 5 missions, at most 4'
    ]);
  });

  it('needs a published world and a trail inside it', () => {
    const s = copy();
    s.event.world = 'secret-world';
    s.run.trail.push({ x: 2500, y: 400 });
    expect(specialProblems(s, { worlds })).toEqual([
      'The run: the world "secret-world" isn\'t published',
      'The run: the trail leaves the world'
    ]);
  });

  it('matches the public leaderboard exactly', () => {
    const board = SPECIAL_SAMPLE.run.results.map((r) => ({ ...r }));
    expect(specialProblems(SPECIAL_SAMPLE, { leaderboard: board })).toEqual([]);
    const s = copy();
    const fourth = s.run.results[3];
    if (fourth) fourth.team = 'Real Name';
    expect(specialProblems(s, { leaderboard: board })).toEqual([
      "Results: they don't match the public leaderboard"
    ]);
    expect(hiddenTeam('Sample Primary')).toBe('Learner from Sample Primary');
  });

  it('keeps places in order and the winner first', () => {
    const s = copy();
    s.run.results.reverse();
    const p = specialProblems(s);
    expect(p).toContain('Results: the first row is the winner');
    expect(p.some((x) => x.includes('out of order'))).toBe(true);
  });

  it('allows only pages of our app and only the cover picture is needed', () => {
    const s = copy();
    s.back.next.link = { label: 'Elsewhere', href: 'https://example.org/' };
    expect(specialProblems(s, { pictures: [] })).toEqual([
      "Next challenge: only a page of our app (an outside link isn't allowed)",
      'Picture: the cover picture is missing'
    ]);
  });
});
