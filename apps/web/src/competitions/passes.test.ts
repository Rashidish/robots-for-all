import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  arrivedToday,
  checkCode,
  deskCode,
  type EventPass,
  parsePassCode,
  passCode
} from './passes';

const pass: EventPass = {
  pass: '11111111-2222-4333-8444-555555555555',
  competition: '99999999-2222-4333-8444-555555555555',
  kind: 'team',
  team: '77777777-2222-4333-8444-555555555555',
  team_name: 'Bolts',
  roles: null,
  // 32 bytes, base64url with padding, as the database sends it.
  secret: Buffer.alloc(32, 7).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
};
const nodeMac = (text: string) =>
  createHmac('sha256', Buffer.alloc(32, 7))
    .update(text)
    .digest()
    .subarray(0, 12)
    .toString('base64url');

describe('event pass codes (EV-33, EV-37)', () => {
  it('makes the same codes as the database (HMAC-SHA256, 12 bytes, base64url)', async () => {
    const ms = 1_766_000_000_000;
    const w = Math.floor(ms / 10_000);
    expect(await passCode(pass, ms)).toBe(
      `rfa-pass:${pass.pass}.${w}.${nodeMac(`${pass.pass}.${w}`)}`
    );
    expect(await passCode(pass, 'print')).toBe(
      `rfa-pass:${pass.pass}.p.${nodeMac(`${pass.pass}.p`)}`
    );
    const d = Math.floor(ms / 30_000);
    expect(await deskCode(pass.competition, pass.secret, ms)).toBe(
      `rfa-desk:${pass.competition}.${d}.${nodeMac(`${pass.competition}.${d}`)}`
    );
    // The code changes every 10 seconds.
    expect(await passCode(pass, ms + 10_000)).not.toBe(await passCode(pass, ms));
  });

  it('the desk accepts genuine codes near its clock, and the printed pass', async () => {
    const ms = Date.now();
    const now = await checkCode(await passCode(pass, ms - 20_000), [pass], ms);
    expect(now).toEqual({ ok: true, pass, printed: false });
    expect(await checkCode(await passCode(pass, 'print'), [pass], ms)).toMatchObject({
      ok: true,
      printed: true
    });
    expect(await checkCode(await passCode(pass, ms - 5 * 60_000), [pass], ms)).toEqual({
      ok: false,
      reason: 'old'
    });
    const genuine = await passCode(pass, ms);
    const forged = genuine.slice(0, -1) + (genuine.endsWith('A') ? 'B' : 'A');
    expect(await checkCode(forged, [pass], ms)).toEqual({ ok: false, reason: 'forged' });
    expect(await checkCode(genuine, [], ms)).toEqual({ ok: false, reason: 'unknown' });
    expect(await checkCode('rfa-team:' + pass.team, [pass], ms)).toEqual({
      ok: false,
      reason: 'unknown'
    });
    expect(parsePassCode('rfa-pass:not-a-uuid.1.AAAAAAAAAAAAAAAA')).toBeNull();
  });

  it('knows a pass that already arrived today, here or in the downloaded list', async () => {
    const code = await passCode(pass, Date.now());
    expect(arrivedToday(pass, [], [])).toBe(false);
    expect(arrivedToday(pass, [{ code, at: '', direction: 'in' }], [])).toBe(true);
    expect(arrivedToday(pass, [{ code, at: '', direction: 'out' }], [])).toBe(false);
    expect(arrivedToday(pass, [], [pass.pass])).toBe(true);
    expect(arrivedToday({ ...pass, arrived: true }, [], [])).toBe(true);
  });
});
