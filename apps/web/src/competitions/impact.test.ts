import { describe, expect, it } from 'vitest';
import { figureRows, storyLeft } from './impact';

describe('the post-event impact report (EV-k3d)', () => {
  it('always shows teams, staff and learners; withholds small groups', () => {
    const rows = figureRows({
      teams: 3,
      teams_arrived: 2,
      participants: null,
      staff: 0,
      stands: 0
    });
    expect(rows.map((r) => [r.key, r.value])).toEqual([
      ['teams', 3],
      ['teams_arrived', 2],
      ['participants', null],
      ['staff', 0]
    ]);
    expect(rows[0]?.label).toBe('comp_imp_fig_teams');
  });

  it('shows female and male once learners show, and other figures only when counted', () => {
    const rows = figureRows({
      teams: 8,
      teams_arrived: 8,
      participants: 24,
      female: null,
      male: null,
      staff: 4,
      shift_hours: 12.5,
      sessions: 0,
      feedback_stars: 4.2
    });
    expect(rows.map((r) => r.key)).toEqual([
      'teams',
      'teams_arrived',
      'participants',
      'female',
      'male',
      'staff',
      'shift_hours',
      'feedback_stars'
    ]);
    expect(rows.find((r) => r.key === 'shift_hours')?.value).toBe(12.5);
  });

  it('counts the letters left in the story', () => {
    expect(storyLeft('  Hello  ')).toBe(995);
  });
});
