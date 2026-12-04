import { describe, expect, it } from 'vitest';
import { groupPrizes, prizeFor, type PrizeRow, safeLink, safeLogo } from './prizes';

const row = (over: Partial<PrizeRow>): PrizeRow => ({
  prize: 'p1',
  place: 1,
  award_kind: null,
  award_name: null,
  what: 'Robot kit',
  value: '100_to_500',
  provided_by: 'Acme',
  bracket: null,
  winner: null,
  handed_over_at: null,
  mine: false,
  ...over
});

describe('prizes on a competition page', () => {
  it('groups winners under their prize', () => {
    const g = groupPrizes([
      row({ bracket: '4-6', winner: 'Bolts', mine: true }),
      row({ bracket: '7-9', winner: 'Nuts', handed_over_at: '2026-12-04T10:00:00Z' }),
      row({ prize: 'p2', place: null, award_kind: 'teamwork', what: 'Books' })
    ]);
    expect(g.map((p) => [p.id, p.winners.map((w) => w.winner)])).toEqual([
      ['p1', ['Bolts', 'Nuts']],
      ['p2', []]
    ]);
    expect(g[0]?.winners[0]?.mine).toBe(true);
  });

  it('names what a prize is for', () => {
    expect(prizeFor({ place: 2, award_kind: null, award_name: null })).toBe(
      'comp_prize_place_second'
    );
    expect(prizeFor({ place: null, award_kind: 'teamwork', award_name: null })).toBe(
      'comp_award_teamwork'
    );
    expect(prizeFor({ place: null, award_kind: 'own', award_name: 'Tidiest wiring' })).toBe(
      'Tidiest wiring'
    );
  });

  it('shows only safe links and our own logos', () => {
    expect(safeLink('https://example.org/robots')).toBe('https://example.org/robots');
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('http://example.org')).toBeNull();
    expect(safeLogo('data:image/png;base64,iVBORw==')).toBe('data:image/png;base64,iVBORw==');
    expect(safeLogo('https://cdn.example/logo.png')).toBeNull();
  });
});
