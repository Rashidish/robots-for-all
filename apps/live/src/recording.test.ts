// LS-REC2a (live sessions FR-24, FR-26, FR-29, FR-32): the session service starts the coach's
// egress, stops it, reads signed webhooks and deletes files whose time has ended.
import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Env, handle } from './handler';
import { tidyRecordings } from './recording';

const SESSION = '11111111-2222-4333-8444-555555555555';
const REC = '99999999-2222-4333-8444-555555555555';
const ROOM = 'ab'.repeat(16);
const COACH = 'c0c0c0c0c0c0c0c0c0';
const LEARNER = 'a1a1a1a1a1a1a1a1a1';
const SECRET = 'a-secret-of-at-least-32-characters!!';
const NOW = 1_700_000_000_000;

const deleted: string[][] = [];
const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_KEY: 'service',
  LIVEKIT_URL: 'wss://media.example',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: SECRET,
  RECORDING_S3_ENDPOINT: 'https://r2.example',
  RECORDING_S3_BUCKET: 'rec',
  RECORDING_S3_KEY: 'k',
  RECORDING_S3_SECRET: 's',
  RECORDINGS: {
    delete: async (keys) => {
      deleted.push(([] as string[]).concat(keys));
    }
  }
};

type Reply = { status: number; body: unknown };
function fake(db: Record<string, Reply | ((args: Record<string, unknown>) => Reply)>) {
  const calls: { url: string; auth: string; body: Record<string, unknown> }[] = [];
  let egress = 0;
  const fetch = (async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get('authorization') ?? '';
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url, auth, body });
    const name = url.split('/rpc/')[1];
    if (name) {
      const d = db[name];
      const r = typeof d === 'function' ? d(body) : (d ?? { status: 404, body: { message: 'no' } });
      return new Response(JSON.stringify(r.body), { status: r.status });
    }
    if (url.endsWith('/ListParticipants')) {
      return new Response(
        JSON.stringify({
          participants: [
            {
              identity: COACH,
              metadata: JSON.stringify({ role: 'coach' }),
              tracks: [
                { sid: 'TR_cam', source: 'CAMERA' },
                { sid: 'TR_mic', source: 'MICROPHONE' }
              ]
            },
            {
              identity: LEARNER,
              metadata: JSON.stringify({ role: 'learner' }),
              tracks: [{ sid: 'TR_kid', source: 'MICROPHONE' }]
            }
          ]
        })
      );
    }
    if (url.includes('/livekit.Egress/Start')) {
      egress += 1;
      return new Response(JSON.stringify({ egress_id: `EG_${egress}` }));
    }
    return new Response('{}');
  }) as typeof globalThis.fetch;
  return { calls, deps: { fetch, now: () => NOW } };
}
const post = (path: string, body: unknown, auth: string | null = 'person-session-token-xyz') =>
  new Request(`https://robotsforall.org.za${path}`, {
    method: 'POST',
    headers: auth ? { authorization: `Bearer ${auth}` } : {},
    body: JSON.stringify(body)
  });
const target = {
  status: 200,
  body: [{ recording: REC, session: SESSION, room: ROOM, identity: COACH, kind: 'coach' }]
};
const media = (calls: { url: string }[]) =>
  calls.filter((c) => c.url.includes('/twirp/')).map((c) => c.url.split('/twirp/')[1]);

describe('the record button (FR-24) starts the coach’s egress (FR-26)', () => {
  it('records the coach’s camera and voice and the audio version, never the learner', async () => {
    const { deps, calls } = fake({
      live_record: { status: 200, body: true },
      live_recording_target: target,
      live_recording_media_active: { status: 200, body: [] },
      live_recording_media_add: { status: 200, body: true }
    });
    const res = await handle(post('/live/api/record', { session: SESSION, on: true }), env, deps);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ recording: true, media: true });
    // The button is asked as the person; the egress functions as the service.
    expect(calls.find((c) => c.url.endsWith('/live_record'))?.auth).toBe(
      'Bearer person-session-token-xyz'
    );
    expect(calls.find((c) => c.url.endsWith('/live_recording_target'))?.auth).toBe(
      'Bearer service'
    );
    expect(media(calls)).toEqual([
      'livekit.RoomService/ListParticipants',
      'livekit.Egress/StartTrackEgress',
      'livekit.Egress/StartTrackEgress',
      'livekit.Egress/StartTrackCompositeEgress'
    ]);
    expect(JSON.stringify(calls)).not.toContain('TR_kid');
    const added = calls.filter((c) => c.url.endsWith('/live_recording_media_add'));
    expect(added.map((c) => c.body.p_key)).toEqual([
      `live/${REC}/track-TR_cam.webm`,
      `live/${REC}/track-TR_mic.ogg`,
      `live/${REC}/version-${NOW}.mp4`
    ]);
    // The media server's token may record.
    const egressCall = calls.find((c) => c.url.includes('StartTrackEgress'));
    const token = egressCall?.auth.replace('Bearer ', '').split('.')[1] ?? '';
    expect(JSON.parse(Buffer.from(token, 'base64url').toString()).video).toMatchObject({
      roomRecord: true
    });
  });

  it('refused by the database: nothing reaches the media server', async () => {
    const { deps, calls } = fake({
      live_record: { status: 403, body: { message: "recording isn't allowed" } }
    });
    const res = await handle(post('/live/api/record', { session: SESSION, on: true }), env, deps);
    expect(res.status).toBe(403);
    expect(media(calls)).toEqual([]);
    expect(
      (await handle(post('/live/api/record', { session: SESSION, on: 'yes' }), env, deps)).status
    ).toBe(400);
  });

  it('an egress the database refuses (the recording stopped) is stopped again', async () => {
    const { deps, calls } = fake({
      live_record: { status: 200, body: true },
      live_recording_target: target,
      live_recording_media_active: { status: 200, body: [] },
      live_recording_media_add: { status: 200, body: false }
    });
    await handle(post('/live/api/record', { session: SESSION, on: true }), env, deps);
    expect(media(calls).filter((m) => m?.endsWith('StopEgress'))).toHaveLength(3);
  });

  it('stopping stops the egresses of the stopped recording', async () => {
    const { deps, calls } = fake({
      live_record: { status: 200, body: false },
      live_recording_media_active: {
        status: 200,
        body: [
          {
            egress_id: 'EG_1',
            recording: REC,
            recording_open: false,
            kind: 'track',
            track_sid: 'TR_cam',
            audio_sid: null,
            room: ROOM
          }
        ]
      },
      live_recording_media_stopping: { status: 200, body: true }
    });
    const res = await handle(post('/live/api/record', { session: SESSION, on: false }), env, deps);
    expect(await res.json()).toEqual({ recording: false, media: true });
    expect(media(calls)).toEqual(['livekit.Egress/StopEgress']);
    expect(calls.find((c) => c.url.endsWith('StopEgress'))?.body).toEqual({ egress_id: 'EG_1' });
  });

  it('without the recording settings nothing is recorded', async () => {
    const { deps, calls } = fake({ live_record: { status: 200, body: true } });
    const bare: Env = { ...env };
    delete bare.RECORDING_S3_KEY;
    const res = await handle(post('/live/api/record', { session: SESSION, on: true }), bare, deps);
    expect(await res.json()).toEqual({ recording: true, media: false });
    expect(media(calls)).toEqual([]);
  });
});

const signed = (body: string, key = SECRET) => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sha256 = createHash('sha256').update(body).digest('base64');
  const head = `${b64({ alg: 'HS256' })}.${b64({ iss: 'key', exp: NOW / 1000 + 60, sha256 })}`;
  return `${head}.${createHmac('sha256', key).update(head).digest('base64url')}`;
};
const hookReq = (body: string, auth: string | null) =>
  new Request('https://robotsforall.org.za/live/api/hook', {
    method: 'POST',
    headers: auth ? { authorization: auth } : {},
    body
  });

describe('the media server’s webhook', () => {
  it('refuses an unsigned or wrongly signed hook', async () => {
    const { deps, calls } = fake({});
    const body = JSON.stringify({ event: 'track_published', room: { name: ROOM } });
    expect((await handle(hookReq(body, null), env, deps)).status).toBe(401);
    expect(
      (await handle(hookReq(body, signed(body, 'another-secret-of-32-characters!!!!')), env, deps))
        .status
    ).toBe(401);
    expect(calls).toEqual([]);
  });

  it('a published track is recorded by room; an ended egress keeps its size', async () => {
    const { deps, calls } = fake({
      live_recording_target: target,
      live_recording_media_active: { status: 200, body: [] },
      live_recording_media_add: { status: 200, body: true },
      live_recording_media_done: { status: 200, body: true }
    });
    const pub = JSON.stringify({ event: 'track_published', room: { name: ROOM } });
    expect((await handle(hookReq(pub, signed(pub)), env, deps)).status).toBe(200);
    expect(calls.find((c) => c.url.endsWith('/live_recording_target'))?.body).toEqual({
      p_session: null,
      p_room: ROOM
    });
    const end = JSON.stringify({
      event: 'egress_ended',
      egressInfo: { egressId: 'EG_1', status: 'EGRESS_COMPLETE', fileResults: [{ size: '900' }] }
    });
    expect((await handle(hookReq(end, signed(end)), env, deps)).status).toBe(200);
    expect(calls.find((c) => c.url.endsWith('/live_recording_media_done'))?.body).toEqual({
      p_egress: 'EG_1',
      p_ok: true,
      p_bytes: 900
    });
  });
});

describe('the hourly tidy-up (FR-29)', () => {
  it('deletes files whose time has ended, then tells the database', async () => {
    deleted.length = 0;
    const key = `live/${REC}/track-TR_cam.webm`;
    const { deps, calls } = fake({
      live_recording_media_tidy: { status: 200, body: 0 },
      live_recording_media_gone: {
        status: 200,
        body: [{ storage_key: key }, { storage_key: '../../etc' }]
      },
      live_recording_media_removed: { status: 200, body: 1 }
    });
    expect(await tidyRecordings(env, deps)).toBe(1);
    expect(deleted).toEqual([[key]]);
    expect(calls.find((c) => c.url.endsWith('/live_recording_media_removed'))?.body).toEqual({
      p_keys: [key]
    });
  });
});
