import { describe, expect, it } from 'vitest';
import { followHref, parseTeamNote, teamLabel, teamNoteText } from './follow-team';

const words: Record<string, string> = {
  comp_board_team_from: 'Team from',
  comp_board_team: 'A team',
  comp_board_points: 'points',
  comp_board_not_finished: 'not finished',
  comp_follow_team_penalties: '{n} penalties',
  parent_team_run: '{team}: run {run} at table {table} at {time}.',
  parent_team_result: '{team}: run {run}, {result}.',
  parent_team_match: '{team} plays round {round}.',
  parent_team_match_group: '{team} plays group round {round}.',
  parent_team_match_won: '{team} won round {round}, {mine}–{theirs}.',
  parent_team_match_lost: '{team} lost round {round}, {mine}–{theirs}.',
  parent_team_match_draw: '{team} drew round {round}.',
  parent_team_match_bye: '{team} has a bye in round {round}.',
  parent_team_confirmed: '{team}: results confirmed.'
};
const t = (k: string) => words[k] ?? k;
const fill = (k: string, v: Record<string, string | number>) =>
  Object.entries(v).reduce((s, [a, b]) => s.replaceAll(`{${a}}`, String(b)), t(k));
const C = '0f7a1c3e-1111-4222-8333-444455556666';
const text = (body: object) => {
  const note = parseTeamNote(JSON.stringify({ c: C, name: 'Ants', school: 'Sunrise', ...body }));
  if (!note) throw new Error('not a note');
  return teamNoteText(note, t, fill, () => '10:40');
};

describe('follow a team (EV-FO-b2)', () => {
  it('names a team by its nickname, or by its school while the name waits', () => {
    expect(teamLabel({ name: 'Ants', school: 'Sunrise' }, t)).toBe('Ants');
    expect(teamLabel({ name: null, school: 'Sunrise' }, t)).toBe('Team from Sunrise');
    expect(teamLabel({ name: null, school: null }, t)).toBe('A team');
  });

  it('reads only proper notes', () => {
    expect(parseTeamNote('Robot Day')).toBeNull();
    expect(parseTeamNote(JSON.stringify({ c: 'x', n: 'run' }))).toBeNull();
    expect(parseTeamNote(JSON.stringify({ c: C, n: 'chat' }))).toBeNull();
    expect(parseTeamNote(JSON.stringify({ c: C, n: 'confirmed' }))).toMatchObject({ name: null });
  });

  it('puts each note into words', () => {
    expect(text({ n: 'run', run: 2, table: 3, at: '2026-12-22T08:40:00Z' })).toBe(
      'Ants: run 2 at table 3 at 10:40.'
    );
    expect(text({ n: 'result', run: 2, ms: 41234, penalties: 1, dnf: false, points: null })).toBe(
      'Ants: run 2, 41.2 s · 1 penalties.'
    );
    expect(text({ n: 'result', run: 1, ms: null, penalties: 0, dnf: true, points: null })).toBe(
      'Ants: run 1, not finished.'
    );
    expect(text({ n: 'result', run: 1, ms: null, penalties: 0, dnf: false, points: 120 })).toBe(
      'Ants: run 1, 120 points.'
    );
    expect(text({ n: 'match', round: 2, stage: 'knockout' })).toBe('Ants plays round 2.');
    expect(text({ n: 'match', round: 1, stage: 'group' })).toBe('Ants plays group round 1.');
    expect(
      text({ n: 'match_result', round: 2, stage: 'knockout', outcome: 'won', mine: 3, theirs: 1 })
    ).toBe('Ants won round 2, 3–1.');
    expect(text({ n: 'confirmed', name: null })).toBe('Team from Sunrise: results confirmed.');
  });

  it("links to the event's Follow page", () => {
    const note = parseTeamNote(JSON.stringify({ c: C, n: 'confirmed' }));
    expect(note && followHref(note, '/zu')).toBe(`/zu/competitions/follow/?c=${C}`);
  });
});
