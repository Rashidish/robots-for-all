import { describe, expect, it } from 'vitest';
import { pickSeason, seasonTicket } from './season-ticket';

const one = { id: 'a', number: 1, from: '2027-01-13', to: '2027-12-08' };
const two = { id: 'b', number: 2, from: '2028-01-12', to: '2028-12-06' };

describe('the season ticket (APR-16)', () => {
  it('shows the season on now', () => {
    expect(pickSeason([two, one], '2027-05-01')).toBe(one);
  });

  it('shows the next season before it starts and between seasons', () => {
    expect(pickSeason([two, one], '2026-12-30')).toBe(one);
    expect(pickSeason([two, one], '2027-12-20')).toBe(two);
  });

  it('shows none once every season has ended', () => {
    expect(pickSeason([one], '2028-01-01')).toBeNull();
    expect(pickSeason([], '2027-01-01')).toBeNull();
  });

  it('reads the seasons in content/seasons', () => {
    expect(seasonTicket('2026-12-30')?.id).toBe('rhino-patrol');
  });
});
