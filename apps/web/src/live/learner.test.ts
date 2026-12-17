import { describe, expect, it } from 'vitest';
import {
  ask,
  coachMain,
  dataSaverDefault,
  estimates,
  join,
  joinable,
  plan,
  readChoice,
  saveChoice,
  settingsFor
} from './learner';

const S = '11111111-2222-4333-8444-555555555555';

describe('the learner view of a live session (LS-3b)', () => {
  it('joins through the session service and asks the database through /db/, as the person', async () => {
    const seen: { url: string; auth: string; body: unknown }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      seen.push({
        url,
        auth: new Headers(init.headers).get('authorization') ?? '',
        body: JSON.parse(String(init.body))
      });
      return new Response(url.includes('join') ? '{"status":"waiting","role":"learner"}' : '7');
    }) as typeof fetch;
    expect(await join(f, 'tok', S)).toEqual({
      ok: true,
      value: { status: 'waiting', role: 'learner' }
    });
    expect(await ask(f, 'tok', S, 'Why?')).toEqual({ ok: true, value: 7 });
    expect(seen).toEqual([
      { url: '/live/api/join', auth: 'Bearer tok', body: { session: S } },
      {
        url: '/db/rest/v1/rpc/live_ask',
        auth: 'Bearer tok',
        body: { p_session: S, p_body: 'Why?' }
      }
    ]);
  });

  it('passes on the refusal, and says offline when there is no connection', async () => {
    const refused = (async () =>
      new Response('{"message":"live sessions: wait a moment"}', { status: 400 })) as typeof fetch;
    expect(await ask(refused, 't', S, 'x')).toEqual({
      ok: false,
      error: 'live sessions: wait a moment'
    });
    const offline = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    expect(await join(offline, 't', S)).toEqual({ ok: false, error: 'offline' });
  });

  it('opens 15 minutes before the start until 30 minutes after the end', () => {
    const s = { starts_at: '2026-12-20T10:00:00Z', duration_minutes: 45 };
    const at = (t: string) => joinable(s, Date.parse(t));
    expect(at('2026-12-20T09:44:00Z')).toBe(false);
    expect(at('2026-12-20T09:45:00Z')).toBe(true);
    expect(at('2026-12-20T11:15:00Z')).toBe(true);
    expect(at('2026-12-20T11:16:00Z')).toBe(false);
  });

  it('starts Data saver on mobile networks and when the phone saves data', () => {
    expect(dataSaverDefault({ type: 'cellular' })).toBe(true);
    expect(dataSaverDefault({ type: 'wifi', saveData: true })).toBe(true);
    expect(dataSaverDefault({ type: 'wifi' })).toBe(false);
    expect(dataSaverDefault(undefined)).toBe(false);
  });

  it('follows the coach main view, and the learner choice when view choice is on', () => {
    const cams = ['Face', 'Desk', 'Phone'];
    expect(coachMain({ main: 'Desk' }, cams)).toBe('Desk');
    expect(coachMain({ main: 'Gone' }, cams)).toBe('Face');
    const on = settingsFor({ viewChoice: true, adaptive: true });
    expect(plan(on, cams, 'Desk', { main: 'Phone', extra: 'Face' }, false)).toEqual([
      { camera: 'Phone', quality: 720, stills: false },
      { camera: 'Face', quality: 180, stills: false }
    ]);
    const off = settingsFor({ viewChoice: false, adaptive: true });
    expect(plan(off, cams, 'Desk', { main: 'Phone', extra: 'Face' }, false)).toEqual([
      { camera: 'Desk', quality: 720, stills: false }
    ]);
    expect(plan(on, cams, 'Desk', { audioOnly: true }, false)).toEqual([]);
  });

  it('receives no video while hidden with Data saver on, and stills for the extra view', () => {
    const on = settingsFor({ viewChoice: true, adaptive: true });
    const saver = { dataSaver: true, extra: 'Face' };
    expect(plan(on, ['Face', 'Desk'], 'Desk', saver, true)).toEqual([]);
    expect(plan(on, ['Face', 'Desk'], 'Desk', saver, false)).toEqual([
      { camera: 'Desk', quality: 360, stills: false },
      { camera: 'Face', quality: 180, stills: true }
    ]);
  });

  it('estimates data for each mode over the session', () => {
    const e = estimates(settingsFor({ viewChoice: true, adaptive: true }), ['Face'], 'Face', 30);
    expect(e.audioOnly).toBe(6);
    expect(e.dataSaver).toBeLessThan(e.standard);
    expect(e.dataSaver).toBe(Math.ceil(((24_000 + 250_000) * 30 * 60) / 8 / 1_000_000));
  });

  it('keeps the choice on this phone, and reads a bad value as the defaults', () => {
    const store = new Map<string, string>();
    const s = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v)
    };
    expect(readChoice(s, true)).toEqual({ dataSaver: true, audioOnly: false });
    saveChoice(s, { dataSaver: false, audioOnly: true });
    expect(readChoice(s, true)).toEqual({ dataSaver: false, audioOnly: true });
    store.set('live_choice', '{bad');
    expect(readChoice(s, false)).toEqual({ dataSaver: false, audioOnly: false });
    expect(readChoice(null, true)).toEqual({ dataSaver: true, audioOnly: false });
  });
});
