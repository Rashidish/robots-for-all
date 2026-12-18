// /.well-known/security.txt (resilience and security RS-31, RFC 9116): the fields it must have,
// and an Expires date at most a year ahead with at least 30 days left. This test fails in CI once
// fewer than 30 days remain, so the date is renewed before it lapses.
import { describe, expect, it } from 'vitest';
import file from '../../public/.well-known/security.txt?raw';

const DAY = 24 * 60 * 60 * 1000;

function securityFields(text: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const line of text.split('\n')) {
    const m = /^([A-Za-z-]+):\s*(.+)$/.exec(line.trim());
    if (!m?.[1] || !m[2] || line.trim().startsWith('#')) continue;
    (out[m[1].toLowerCase()] ??= []).push(m[2].trim());
  }
  return out;
}

describe('security.txt (RS-31)', () => {
  const fields = securityFields(file);

  it('has the RFC 9116 fields, on our own domain', () => {
    expect(fields['contact']).toEqual(['mailto:security@robotsforall.org.za']);
    expect(fields['policy']).toEqual(['https://robotsforall.org.za/security/']);
    expect(fields['preferred-languages']).toEqual(['en']);
    expect(fields['canonical']).toEqual(['https://robotsforall.org.za/.well-known/security.txt']);
    expect(fields['expires']).toHaveLength(1);
  });

  it('expires at most a year ahead, with at least 30 days left (renew it before then)', () => {
    const expires = Date.parse(fields['expires']?.[0] ?? '');
    expect(Number.isNaN(expires)).toBe(false);
    const left = expires - Date.now();
    expect(left, 'security.txt expires in under 30 days: set a new Expires date').toBeGreaterThan(
      30 * DAY
    );
    expect(left, 'security.txt Expires must be at most a year ahead').toBeLessThanOrEqual(
      366 * DAY
    );
  });
});
