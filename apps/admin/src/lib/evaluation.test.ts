import { describe, expect, it } from 'vitest';
import { passDays, passLink, passState } from './evaluation';

describe('evaluation passes (AP-b6a)', () => {
  it('puts the secret after # on the site', () => {
    expect(passLink('https://robotsforall.org.za/', 'ab'.repeat(32))).toBe(
      `https://robotsforall.org.za/evaluate/#${'ab'.repeat(32)}`
    );
  });

  it('says where a pass stands', () => {
    const now = Date.parse('2026-12-23T12:00:00Z');
    expect(passState({ expires_at: '2026-12-30T00:00:00Z', revoked_at: null }, now)).toBe('active');
    expect(passState({ expires_at: '2026-12-01T00:00:00Z', revoked_at: null }, now)).toBe('ended');
    expect(
      passState({ expires_at: '2026-12-30T00:00:00Z', revoked_at: '2026-12-20T00:00:00Z' }, now)
    ).toBe('revoked');
  });

  it('takes 1 to 90 whole days, 30 when empty', () => {
    expect(passDays('')).toBe(30);
    expect(passDays('7')).toBe(7);
    expect(passDays('90')).toBe(90);
    expect(passDays('91')).toBeNull();
    expect(passDays('0')).toBeNull();
    expect(passDays('2.5')).toBeNull();
  });
});
