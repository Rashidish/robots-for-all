// LS-REC2a (live sessions FR-24, FR-26, FR-32): the record button and the media server's webhooks
// start and stop the egress of the coach's tracks only.
import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Env, handle } from './handler';

const base: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  LIVEKIT_URL: 'wss://media.example',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: 'a-secret-of-at-least-32-characters!!'
};
const env: Env = { ...base, SUPABASE_SERVICE_KEY: 'service' };
const SESSION = '11111111-2222-4333-8444-555555555555';
const REC = '99999999-2222-4333-8444-555555555555';
const ROOM = 'abcdefabcdefabcdefabcdefabcdef12';
const COACH = 'c0c0c0c0c0c0c0c0c0';
const LEARNER = 'a1a1a1a1a1a1a1a1a1';
const PERSON = 'person-session-token-xyz';

const plan = (over: object = {}) => [
  {
    session_id: SESSION,
    room: ROOM,
    recording_id: REC,
    sources: [{ identity: COACH, kind: 'coach' }],
    tracks: [],
    audio_screen: false,
    ...over
  }
];
const participants = {
  participants: [
    {
      identity: COACH,
      metadata: JSON.stringify({ role: 'coach' }),
      tracks: [
        { sid: 'TR_cam', type: 'VIDEO', source: 'CAMERA' },
        { sid: 'TR_mic', type: 'AUDIO', source: 'MICROPHONE' }
      ]
    },
    {
      identity: LEARNER,
      metadata: JSON.stringify({ role: 'learner' }),
      tracks: [{ sid: 'TR_kid', type: 'AUDIO', source: 'MICROPHONE' }]
    }
  ]
};

function fake(db: Record<string, unknown>, fileAdd: boolean | ((n: number) => boolean) = true) {
  const calls: { url: string; auth: string; body: Record<string, unknown> }[] = [];
  let egress = 0;
  let adds = 0;
  const fetch = (async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get('authorization') ?? '';
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url, auth, body });
    const name = url.split('/rpc/')[1];
    if (name === 'live_recording_file_add') {
      adds += 1;
      const keep = typeof fileAdd === 'function' ? fileAdd(adds) : fileAdd;
      return new Response(JSON.stringify(keep));
    }
    if (name) {
      return name in db
        ? new Response(JSON.stringify(db[name]))
        : new Response('{"message":"no"}', { status: 403 });
    }
    if (url.endsWith('/ListParticipants')) return new Response(JSON.stringify(participants));
    if (url.includes('livekit.Egress/Start')) {
      egress += 1;
      return new Response(JSON.stringify({ egress_id: `EG_${egress}` }));
    }
    return new Response('{}');
  }) as typeof globalThis.fetch;
  return { calls, deps: { fetch, now: () => 1_700_000_000_000 } };
}
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://robotsforall.org.za${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${PERSON}`, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
const decode = (jwt: string) =>
  JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
    video: Record<string, unknown>;
  };

describe('the record button (LS-REC2a)', () => {
  it("asks the database as the person, then records only the coach's tracks", async () => {
    const { deps, calls } = fake({ live_record: true, live_recording_plan: plan() });
    const res = await handle(post('/live/api/record', { session: SESSION, on: true }), env, deps);
    expect(await res.json()).toEqual({ recording: true, media: true });
    expect(calls[0]).toMatchObject({
      url: 'https://db.example/rest/v1/rpc/live_record',
      auth: `Bearer ${PERSON}`,
      body: { p_session: SESSION, p_on: true }
    });
    expect(calls[1]).toMatchObject({ auth: 'Bearer service', body: { p_session: SESSION } });
    const started = calls.filter((c) => c.url.includes('livekit.Egress/Start'));
    expect(started.map((c) => c.body.track_id)).toEqual(['TR_cam', 'TR_mic']);
    // No learner audio track is ever sent to the egress.
    expect(JSON.stringify(calls)).not.toContain('TR_kid');
    expect(decode(started[0]?.auth.replace('Bearer ', '') ?? '').video).toEqual({
      room: ROOM,
      roomRecord: true
    });
    const adds = calls.filter((c) => c.url.endsWith('live_recording_file_add'));
    expect(adds.map((c) => c.body)).toEqual([
      {
        p_recording: REC,
        p_egress: 'EG_1',
        p_version: 'full',
        p_track: 'TR_cam',
        p_source: 'camera',
        p_key: `live-recordings/${REC}/TR_cam.webm`
      },
      {
        p_recording: REC,
        p_egress: 'EG_2',
        p_version: 'full',
        p_track: 'TR_mic',
        p_source: 'microphone',
        p_key: `live-recordings/${REC}/TR_mic.ogg`
      }
    ]);
  });

  it('stops an egress the database did not take (another request was first)', async () => {
    const { deps, calls } = fake(
      { live_record: true, live_recording_plan: plan() },
      (n) => n !== 2
    );
    await handle(post('/live/api/record', { session: SESSION, on: true }), env, deps);
    const stops = calls.filter((c) => c.url.endsWith('/StopEgress'));
    expect(stops.map((c) => c.body)).toEqual([{ egress_id: 'EG_2' }]);
  });

  it('stopping stops the files the database lists; refusals pass through', async () => {
    const { deps, calls } = fake({ live_record: false, live_recording_files_stop: ['EG_7'] });
    const res = await handle(post('/live/api/record', { session: SESSION, on: false }), env, deps);
    expect(await res.json()).toEqual({ recording: false, media: true });
    expect(calls.filter((c) => c.url.endsWith('/StopEgress')).map((c) => c.body)).toEqual([
      { egress_id: 'EG_7' }
    ]);
    const refused = fake({});
    const no = await handle(
      post('/live/api/record', { session: SESSION, on: true }),
      env,
      refused.deps
    );
    expect(no.status).toBe(403);
    expect(refused.calls).toHaveLength(1);
    expect(
      (await handle(post('/live/api/record', { session: SESSION }), env, refused.deps)).status
    ).toBe(400);
  });

  it('without the service key nothing reaches the media server', async () => {
    const { deps, calls } = fake({ live_record: true });
    const res = await handle(post('/live/api/record', { session: SESSION, on: true }), base, deps);
    expect(await res.json()).toEqual({ recording: true, media: false });
    expect(calls).toHaveLength(1);
  });
});

describe("the media server's webhooks (LS-REC2a)", () => {
  const sign = (body: string, secret = base.LIVEKIT_API_SECRET) => {
    const b = (s: string) => Buffer.from(s).toString('base64url');
    const h = b(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const p = b(
      JSON.stringify({
        iss: 'key',
        exp: 1_700_000_600,
        sha256: createHash('sha256').update(body).digest('base64')
      })
    );
    return `${h}.${p}.${createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url')}`;
  };
  const hook = (event: object, auth?: string) => {
    const body = JSON.stringify(event);
    return post('/live/api/media-events', body, { authorization: auth ?? sign(body) });
  };

  it('refuses an unsigned or wrongly signed webhook', async () => {
    const { deps, calls } = fake({ live_recording_plan: plan() });
    const event = { event: 'track_published', room: { name: ROOM } };
    expect((await handle(hook(event, 'nope'), env, deps)).status).toBe(401);
    const forged = sign(JSON.stringify(event), 'another-secret-of-32-characters-or-so');
    expect((await handle(hook(event, forged), env, deps)).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it('a new track while recording starts what is not recorded yet, found by room', async () => {
    const { deps, calls } = fake({ live_recording_plan: plan({ tracks: ['TR_cam'] }) });
    const res = await handle(hook({ event: 'track_published', room: { name: ROOM } }), env, deps);
    expect(res.status).toBe(200);
    expect(calls[0]?.body).toEqual({ p_session: null, p_room: ROOM });
    expect(
      calls.filter((c) => c.url.includes('livekit.Egress/Start')).map((c) => c.body.track_id)
    ).toEqual(['TR_mic']);
  });

  it('nothing is started when no recording is open', async () => {
    const { deps, calls } = fake({ live_recording_plan: [] });
    await handle(hook({ event: 'participant_joined', room: { name: ROOM } }), env, deps);
    expect(calls).toHaveLength(1);
  });

  it('an ended egress closes its file', async () => {
    const { deps, calls } = fake({ live_recording_file_ended: true });
    await handle(
      hook({ event: 'egress_ended', egressInfo: { egressId: 'EG_3', status: 'EGRESS_COMPLETE' } }),
      env,
      deps
    );
    await handle(
      hook({ event: 'egress_ended', egressInfo: { egressId: 'EG_4', status: 'EGRESS_FAILED' } }),
      env,
      deps
    );
    expect(calls.map((c) => c.body)).toEqual([
      { p_egress: 'EG_3', p_ok: true },
      { p_egress: 'EG_4', p_ok: false }
    ]);
  });

  it('keeps the size an ended egress reports (LS-REC4b2a, FR-32)', async () => {
    const { deps, calls } = fake({
      live_recording_file_ended: true,
      live_recording_file_size: true
    });
    const ended = (egressInfo: object) =>
      handle(hook({ event: 'egress_ended', egressInfo }), env, deps);
    await ended({ egressId: 'EG_5', status: 'EGRESS_COMPLETE', file: { size: '7340032' } });
    await ended({
      egressId: 'EG_6',
      status: 'EGRESS_COMPLETE',
      fileResults: [{ size: 1000 }, { size: '24' }]
    });
    // No size, a failed egress or a size that isn't a number: the clean-up measures it later.
    await ended({ egressId: 'EG_7', status: 'EGRESS_COMPLETE' });
    await ended({ egressId: 'EG_8', status: 'EGRESS_FAILED', file: { size: '10' } });
    await ended({ egressId: 'EG_9', status: 'EGRESS_COMPLETE', file: { size: '-1' } });
    const sizes = calls.filter((c) => c.url.endsWith('/live_recording_file_size'));
    expect(sizes.map((c) => c.body)).toEqual([
      { p_egress: 'EG_5', p_bytes: 7340032 },
      { p_egress: 'EG_6', p_bytes: 1024 }
    ]);
    expect(sizes.every((c) => c.auth === 'Bearer service')).toBe(true);
  });
});
