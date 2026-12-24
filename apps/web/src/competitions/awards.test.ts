import { describe, expect, it } from 'vitest';
import {
  awardLabel,
  certBand,
  certTitle,
  type DeliberationRow,
  dropNote,
  keepNote,
  myInterviews,
  type Judging,
  rankFor,
  summarise,
  waitingNotes
} from './awards';

const t = (k: string) => `[${k}]`;
const row = (o: Partial<DeliberationRow>): DeliberationRow => ({
  team_id: 'a',
  team: 'Ant',
  judge: 'J',
  panel: null,
  works: 0,
  design: 0,
  explain: 0,
  teamwork: 0,
  total: 0,
  spread: 0,
  notes: null,
  strengths: null,
  next_step: null,
  ...o
});

describe('judging and awards helpers (CPT-4d)', () => {
  it('names awards and certificate titles', () => {
    expect(awardLabel(t, 'teamwork', null)).toBe('[comp_award_teamwork]');
    expect(awardLabel(t, 'own', 'Tidiest wiring')).toBe('Tidiest wiring');
    expect(certTitle(t, { place: 2 })).toBe('[comp_cert_second]');
    expect(certBand(t, 'gold')).toBe('[comp_cert_band_gold]');
    expect(certBand(t, null)).toBeNull();
    expect(certBand(t, 'platinum')).toBeNull();
    expect(certTitle(t, { place: null, award_kind: 'code' })).toBe(
      '[comp_cert_award]: [comp_award_code]'
    );
  });

  it('averages judges per team, flags wide gaps and ranks teams for an award', () => {
    const teams = summarise([
      row({ team_id: 'a', team: 'Ant', works: 5, teamwork: 1, spread: 6 }),
      row({ team_id: 'a', team: 'Ant', works: 2, teamwork: 2, spread: 6 }),
      row({ team_id: 'b', team: 'Bee', works: 3, teamwork: 5, spread: 0 })
    ]);
    expect(teams.map((s) => [s.team, s.average.works, s.flagged])).toEqual([
      ['Ant', 3.5, true],
      ['Bee', 3, false]
    ]);
    expect(rankFor(teams, ['teamwork']).map((s) => s.team)).toEqual(['Bee', 'Ant']);
    expect(rankFor(teams, ['works']).map((s) => s.team)).toEqual(['Ant', 'Bee']);
  });

  it("shows a judge their own panel's interviews in time order", () => {
    const j = {
      my_panel: 'p1',
      interviews: [
        { panel: 'p1', slot: 2, team: 'b', name: 'Bee', starts_at: '2026-12-05T09:10:00Z' },
        { panel: 'p2', slot: 1, team: 'c', name: 'Cat', starts_at: '2026-12-05T09:00:00Z' },
        { panel: 'p1', slot: 1, team: 'a', name: 'Ant', starts_at: '2026-12-05T09:00:00Z' }
      ]
    } as Judging;
    expect(myInterviews(j).map((i) => i.name)).toEqual(['Ant', 'Bee']);
    expect(myInterviews({ ...j, my_panel: null }).map((i) => i.name)).toHaveLength(3);
  });

  it('keeps notes on the phone until sent, one per team', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    };
    const note = (team: string, works: number) => ({
      team,
      rubric: { works, design: 1, explain: 1, teamwork: 1 },
      notes: null,
      strengths: null,
      next_step: null
    });
    keepNote(store, 'c', note('a', 1));
    keepNote(store, 'c', note('a', 4));
    keepNote(store, 'd', note('a', 2));
    expect(waitingNotes(store, 'c').map((n) => n.rubric.works)).toEqual([4]);
    dropNote(store, 'c', 'a');
    expect(waitingNotes(store, 'c')).toEqual([]);
    expect(waitingNotes(store, 'd')).toHaveLength(1);
  });
});
