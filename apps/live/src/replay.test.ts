// LS-REC4b1 (live sessions FR-28, FR-32): replay from our own domain. The database decides who
// may play and audits it; the Worker signs links and serves the files with byte ranges.
import { describe, expect, it } from 'vitest';
import { signReplay } from '../../../packages/live/src/replay';
import { type Bucket, type Env, handle } from './handler';

const REC = '99999999-2222-4333-8444-555555555555';
const KEY = `live-recordings/${REC}/audio-and-screen.mp4`;
const CAM = `live-recordings/${REC}/TR_cam.webm`;
const PERSON = 'person-session-token-xyz';
const BYTES = new TextEncoder().encode('0123456789');

function bucket(): Bucket {
  return {
    delete: async () => {},
    head: async (key) => (key === KEY ? { size: BYTES.length } : null),
    get: async (key, options) => {
      if (key !== KEY) return null;
      const r = options?.range ?? { offset: 0, length: BYTES.length };
      const part = BYTES.slice(r.offset, r.offset + r.length);
      return { body: new Blob([part]).stream(), size: BYTES.length };
    }
  };
}
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  LIVEKIT_URL: 'wss://media.example',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: 'a-secret-of-at-least-32-characters!!',
  RECORDINGS: bucket()
};

function fake(play: { status: number; body: unknown }) {
  const calls: { name: string; auth: string; body: Record<string, unknown> }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const name = url.split('/rpc/')[1] ?? url;
    calls.push({
      name,
      auth: new Headers(init.headers).get('authorization') ?? '',
      body: JSON.parse(String(init.body)) as Record<string, unknown>
    });
    if (name === 'live_recording_play') {
      return new Response(JSON.stringify(play.body), { status: play.status });
    }
    if (name === 'live_recording_captions') {
      return new Response(JSON.stringify([{ lang: 'en', vtt: 'WEBVTT\n' }]), { status: 200 });
    }
    return new Response(JSON.stringify([{ at_ms: 0, kind: 'hand', body: null, program: null }]), {
      status: 200
    });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}
const ask = (body: object, auth = `Bearer ${PERSON}`) =>
  new Request('https://robotsforall.org.za/live/api/replay', {
    method: 'POST',
    headers: { authorization: auth, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

const noBucket: Env = { ...env };
delete noBucket.RECORDINGS;

describe('the replay list', () => {
  it('asks the database as the person, then gives signed links and the timeline', async () => {
    const { fetch, calls } = fake({
      status: 200,
      body: [
        { file_id: 2, version: 'audio_screen', source: 'audio_screen', key: KEY },
        { file_id: 1, version: 'full', source: 'camera', key: CAM },
        { file_id: 3, version: 'full', source: 'camera', key: 'elsewhere/x.webm' }
      ]
    });
    const res = await handle(ask({ recording: REC, use: 'organisation' }), env, { fetch });
    expect(res.status).toBe(200);
    const out = (await res.json()) as {
      files: { version: string; source: string; url: string }[];
      timeline: unknown[];
      captions: { lang: string; vtt: string }[];
    };
    expect(out.files.map((f) => f.version)).toEqual(['audio_screen', 'full']);
    expect(out.files.every((f) => f.url.startsWith('/live/api/replay/'))).toBe(true);
    expect(JSON.stringify(out)).not.toContain('live-recordings/');
    expect(out.timeline).toHaveLength(1);
    expect(out.captions).toEqual([{ lang: 'en', vtt: 'WEBVTT\n' }]);
    expect(calls.map((c) => [c.name, c.auth])).toEqual([
      ['live_recording_play', `Bearer ${PERSON}`],
      ['live_recording_timeline', `Bearer ${PERSON}`],
      ['live_recording_captions', `Bearer ${PERSON}`]
    ]);
    expect(calls[2]?.body).toEqual({ p_recording: REC, p_use: 'organisation' });
    expect(calls[0]?.body).toEqual({ p_recording: REC, p_use: 'organisation', p_why: null });
  });

  it('refuses without a sign-in, odd input and what the database refuses', async () => {
    const { fetch, calls } = fake({ status: 403, body: { message: 'no such recording for you' } });
    expect(
      (await handle(ask({ recording: REC, use: 'organisation' }, ''), env, { fetch })).status
    ).toBe(401);
    expect(
      (await handle(ask({ recording: 'x', use: 'organisation' }), env, { fetch })).status
    ).toBe(400);
    expect((await handle(ask({ recording: REC, use: 'parents' }), env, { fetch })).status).toBe(
      400
    );
    expect(
      (await handle(ask({ recording: REC, use: 'organisation', why: 3 }), env, { fetch })).status
    ).toBe(400);
    expect(calls).toEqual([]);
    const res = await handle(ask({ recording: REC, use: 'safeguarding' }), env, { fetch });
    expect(res.status).toBe(403);
    expect(calls.map((c) => c.name)).toEqual(['live_recording_play']);
    const off = await handle(ask({ recording: REC, use: 'organisation' }), noBucket, { fetch });
    expect(off.status).toBe(503);
  });
});

describe('a replay link', () => {
  const get = (link: string, headers: Record<string, string> = {}) =>
    handle(new Request(`https://robotsforall.org.za/live/api/replay/${link}`, { headers }), env, {
      fetch: (async () => {
        throw new Error('no database call for a link');
      }) as typeof globalThis.fetch
    });

  it('serves the whole file or one byte range, as what it is', async () => {
    const link = await signReplay({ key: KEY, secret: env.LIVEKIT_API_SECRET });
    const all = await get(link);
    expect(all.status).toBe(200);
    expect(all.headers.get('content-type')).toBe('video/mp4');
    expect(all.headers.get('accept-ranges')).toBe('bytes');
    expect(await all.text()).toBe('0123456789');
    const part = await get(link, { range: 'bytes=2-4' });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-4/10');
    expect(await part.text()).toBe('234');
    expect((await get(link, { range: 'bytes=50-' })).status).toBe(416);
  });

  it('refuses a link signed elsewhere, an expired one and a missing file', async () => {
    expect((await get(await signReplay({ key: KEY, secret: 'another-secret' }))).status).toBe(403);
    const old = await signReplay({ key: KEY, secret: env.LIVEKIT_API_SECRET, now: 0 });
    expect((await get(old)).status).toBe(403);
    const gone = await signReplay({ key: CAM, secret: env.LIVEKIT_API_SECRET });
    expect((await get(gone)).status).toBe(404);
  });
});
