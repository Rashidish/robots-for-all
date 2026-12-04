import { describe, expect, it } from 'vitest';
import {
  type BoardRow,
  byBracket,
  keepBoard,
  keptBoard,
  MAX_KEPT,
  runText,
  shownName
} from './board';

const t = (key: string) => `[${key}]`;
const row = (o: Partial<BoardRow> = {}): BoardRow => ({
  bracket: '4-6',
  no_fee: false,
  place: 1,
  kind: 'learner',
  name: 'Zee',
  organisation: 'Sunrise Primary',
  province: 'Gauteng',
  status: 'done',
  score: null,
  time_ms: 12340,
  mine: false,
  provisional: true,
  ...o
});

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v)
  };
}

describe('leaderboard names (§3)', () => {
  it('shows a nickname or team name as it is', () => {
    expect(shownName(row(), t)).toBe('Zee');
    expect(shownName(row({ kind: 'team', name: 'Bolts' }), t)).toBe('Bolts');
  });
  it('a hidden nickname, a team waiting for a check and an adult say where they are from', () => {
    expect(shownName(row({ name: null }), t)).toBe('[comp_board_learner_from] Sunrise Primary');
    expect(shownName(row({ kind: 'team', name: null }), t)).toBe(
      '[comp_board_team_from] Sunrise Primary'
    );
    expect(shownName(row({ kind: 'adult', name: null, organisation: null }), t)).toBe(
      '[comp_board_adult]'
    );
  });
});

describe('runs', () => {
  it('a time for a finished run, points when there are any', () => {
    expect(runText(row(), t)).toBe('12.3 s');
    expect(runText(row({ score: 40 }), t)).toBe('40 [comp_board_points] · 12.3 s');
    expect(runText(row({ status: 'failed' }), t)).toBe('[comp_board_not_finished]');
    expect(runText(row({ score: 15, time_ms: null }), t)).toBe('15 [comp_board_points]');
  });
  it('groups by bracket in order, each by place', () => {
    const groups = byBracket([
      row({ bracket: 'adults', kind: 'adult' }),
      row({ bracket: '4-6', place: 2, name: 'B' }),
      row({ bracket: 'R-3' }),
      row({ bracket: '4-6', place: 1, name: 'A' })
    ]);
    expect(groups.map((g) => g.bracket)).toEqual(['R-3', '4-6', 'adults']);
    expect(groups[1]?.rows.map((r) => r.name)).toEqual(['A', 'B']);
  });
});

describe('boards kept for offline', () => {
  it('keeps the newest few, without marking anyone as "you"', () => {
    const store = memory();
    for (let i = 0; i < MAX_KEPT + 2; i++)
      keepBoard(store, `c${i}`, [row({ mine: true })], new Date(Date.UTC(2026, 11, 1, i)));
    expect(keptBoard(store, 'c0')).toBeNull();
    const last = keptBoard(store, `c${MAX_KEPT + 1}`);
    expect(last?.rows[0]?.mine).toBe(false);
    expect(keptBoard(store, `c2`)).not.toBeNull();
  });
  it('a broken or missing store keeps nothing and does not throw', () => {
    expect(keptBoard(undefined, 'x')).toBeNull();
    const broken = {
      getItem: () => '{not json',
      setItem: () => {
        throw new Error('full');
      }
    };
    expect(keptBoard(broken, 'x')).toBeNull();
    expect(() => keepBoard(broken, 'x', [row()], new Date())).not.toThrow();
  });
});
