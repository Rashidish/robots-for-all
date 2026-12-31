import { describe, expect, it } from 'vitest';
import {
  endPass,
  keepPass,
  keptPass,
  openPass,
  PASS_KEY,
  recheckPass,
  tokenFromHash,
  type KeptPass
} from './evaluation';

const TOKEN = 'ab'.repeat(32);
const NOW = Date.parse('2026-12-23T12:00:00Z');

class Mem implements Storage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

const pass = (over: Partial<KeptPass> = {}): KeptPass => ({
  token: TOKEN,
  holder: 'Naledi Mokoena',
  organisation: 'Ubuntu Trust',
  expiresAt: '2027-01-22T12:00:00Z',
  checkedAt: NOW,
  ...over
});
const answer =
  (body: unknown, status = 200): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body), { status });

describe('evaluation passes on the phone (AP-b6a)', () => {
  it('reads the secret from the link fragment only when it is 64 hex', () => {
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(`#${TOKEN.toUpperCase()}`)).toBe(TOKEN);
    expect(tokenFromHash('#short')).toBeNull();
    expect(tokenFromHash('')).toBeNull();
  });

  it('keeps a pass until it ends, and ends it on request', () => {
    const s = new Mem();
    keepPass(s, pass());
    expect(keptPass(s, NOW)?.holder).toBe('Naledi Mokoena');
    expect(keptPass(s, Date.parse('2027-01-23T00:00:00Z'))).toBeNull();
    s.setItem(PASS_KEY, '{"token":"bad"}');
    expect(keptPass(s, NOW)).toBeNull();
    keepPass(s, pass());
    endPass(s);
    expect(keptPass(s, NOW)).toBeNull();
  });

  it('opens a pass through /db/, which gives the phone the registered cookie (ADR-0032)', async () => {
    let seen: RequestInit | undefined;
    let url = '';
    const post: typeof fetch = async (u, init) => {
      url = String(u);
      seen = init;
      return new Response(
        JSON.stringify([
          { holder: 'Naledi Mokoena', organisation: 'Ubuntu Trust', expires_at: pass().expiresAt }
        ])
      );
    };
    const out = await openPass(TOKEN, post, NOW);
    expect(url).toBe('/db/rest/v1/rpc/open_evaluation_pass');
    expect(seen?.credentials).toBe('same-origin');
    expect(JSON.parse(String(seen?.body))).toEqual({ p_token: TOKEN });
    expect(out).toEqual({ kind: 'open', pass: pass() });
    expect(await openPass(TOKEN, answer([]), NOW)).toEqual({ kind: 'refused' });
    expect(await openPass(TOKEN, answer({}, 502), NOW)).toEqual({ kind: 'failed' });
  });

  it('asks again once a day: refused ends it, offline keeps it', async () => {
    const s = new Mem();
    const later = NOW + 25 * 3600_000;
    keepPass(s, pass());
    expect(await recheckPass(s, answer([]), NOW + 3600_000)).not.toBeNull();
    const offline: typeof fetch = async () => {
      throw new Error('offline');
    };
    expect(await recheckPass(s, offline, later)).not.toBeNull();
    expect(await recheckPass(s, answer([]), later)).toBeNull();
    expect(keptPass(s, later)).toBeNull();
  });
});
