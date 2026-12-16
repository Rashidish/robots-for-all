import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Env, handle } from './handler';

const env: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  LIVEKIT_URL: 'wss://media.example',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: 'a-secret-of-at-least-32-characters!!'
};
const SESSION = '11111111-2222-4333-8444-555555555555';
const PERSON = 'person-session-token-xyz';
const ID = 'a1b2c3d4e5f6a7b8c9';
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

function fake(db: Record<string, { status: number; body: unknown }>, media = 200) {
  const calls: { url: string; auth: string; body: unknown }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get('authorization') ?? '';
    calls.push({ url, auth, body: JSON.parse(String(init.body)) });
    const name = url.split('/rpc/')[1];
    if (name) {
      const r = db[name] ?? { status: 404, body: { message: 'no' } };
      return new Response(JSON.stringify(r.body), { status: r.status });
    }
    return new Response('{}', { status: media });
  }) as typeof globalThis.fetch;
  return { calls, deps: { fetch, now: () => 1_700_000_000_000 } };
}
const post = (path: string, body: unknown, auth: string | null = PERSON) =>
  new Request(`https://robotsforall.org.za${path}`, {
    method: 'POST',
    headers: auth ? { authorization: `Bearer ${auth}` } : {},
    body: JSON.stringify(body)
  });
const row = (over: object = {}) => [
  {
    identity: ID,
    role: 'learner',
    status: 'admitted',
    room: 'room1',
    name: 'Bongi',
    view_choice: true,
    adaptive: false,
    ...over
  }
];

describe('live sessions service (LS-2b)', () => {
  it('refuses without a sign-in, a bad session id or another method', async () => {
    const { deps, calls } = fake({});
    expect(
      (await handle(post('/live/api/join', { session: SESSION }, null), env, deps)).status
    ).toBe(401);
    expect((await handle(post('/live/api/join', { session: 'x' }), env, deps)).status).toBe(400);
    expect((await handle(post('/live/api/other', { session: SESSION }), env, deps)).status).toBe(
      404
    );
    const get = new Request('https://robotsforall.org.za/live/api/join');
    expect((await handle(get, env, deps)).status).toBe(405);
    expect(calls).toEqual([]);
  });

  it('gives an admitted learner a signed token with the learner grant, as the person', async () => {
    const { deps, calls } = fake({ live_join: { status: 200, body: row() } });
    const res = await handle(post('/live/api/join', { session: SESSION }), env, deps);
    const out = (await res.json()) as { status: string; token: string; url: string };
    expect(out).toMatchObject({ status: 'admitted', role: 'learner', url: env.LIVEKIT_URL });
    expect(calls[0]).toMatchObject({ auth: `Bearer ${PERSON}`, body: { p_session: SESSION } });
    const [h, p, s] = out.token.split('.');
    const payload = decode(p ?? '');
    expect(payload).toMatchObject({ iss: 'key', sub: ID, name: 'Bongi' });
    expect(payload.video).toMatchObject({ room: 'room1', canPublish: false });
    expect(s).toBe(
      createHmac('sha256', env.LIVEKIT_API_SECRET).update(`${h}.${p}`).digest('base64url')
    );
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('gives a waiting learner no token, and passes on the database refusal', async () => {
    let { deps } = fake({ live_join: { status: 200, body: row({ status: 'waiting' }) } });
    const waiting = await (
      await handle(post('/live/api/join', { session: SESSION }), env, deps)
    ).json();
    expect(waiting).toEqual({ status: 'waiting', role: 'learner' });
    ({ deps } = fake({
      live_join: { status: 403, body: { message: 'live sessions: you were removed' } }
    }));
    const res = await handle(post('/live/api/join', { session: SESSION }), env, deps);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ message: 'live sessions: you were removed' });
  });

  it('removes someone in the database, then from the media server with a room-admin token', async () => {
    const { deps, calls } = fake({ live_remove: { status: 200, body: 'room1' } });
    const res = await handle(
      post('/live/api/remove', { session: SESSION, identity: ID }),
      env,
      deps
    );
    expect(await res.json()).toEqual({ media: true });
    expect(calls[1]?.url).toBe('https://media.example/twirp/livekit.RoomService/RemoveParticipant');
    expect(calls[1]?.body).toEqual({ room: 'room1', identity: ID });
    const admin = decode(calls[1]?.auth.split('.')[1] ?? '');
    expect(admin.video).toEqual({ room: 'room1', roomAdmin: true });
    expect(admin.exp - admin.nbf).toBe(60);
  });

  it('never touches the media server when the database refuses', async () => {
    const { deps, calls } = fake({
      live_remove: { status: 403, body: { message: 'Not your session' } }
    });
    const res = await handle(
      post('/live/api/remove', { session: SESSION, identity: ID }),
      env,
      deps
    );
    expect(res.status).toBe(403);
    expect(calls).toHaveLength(1);
    expect(
      (await handle(post('/live/api/remove', { session: SESSION, identity: 'Bongi' }), env, deps))
        .status
    ).toBe(400);
  });

  it('ends the session and closes the room, saying when the media server could not be reached', async () => {
    const { deps, calls } = fake({ live_control: { status: 200, body: 'room1' } }, 500);
    const res = await handle(post('/live/api/end', { session: SESSION }), env, deps);
    expect(await res.json()).toEqual({ media: false });
    expect(calls[0]?.body).toEqual({ p_session: SESSION, p_action: 'end' });
    expect(calls[1]?.url).toBe('https://media.example/twirp/livekit.RoomService/DeleteRoom');
  });
});

describe('live studio: the mic (LS-4a)', () => {
  const ID2 = 'f0e1d2c3b4a5968778';
  it('gives a learner the mic in a new token only while the database allows it', async () => {
    const { deps, calls } = fake({
      live_join: { status: 200, body: row() },
      live_my_mic: { status: 200, body: true }
    });
    const out = (await (
      await handle(post('/live/api/join', { session: SESSION }), env, deps)
    ).json()) as { token: string; mic: boolean };
    expect(out.mic).toBe(true);
    expect(calls[1]).toMatchObject({ auth: `Bearer ${PERSON}`, body: { p_session: SESSION } });
    expect(decode(out.token.split('.')[1] ?? '').video).toMatchObject({
      canPublish: true,
      canPublishSources: ['microphone'],
      canPublishData: false
    });
  });

  it('never asks about the mic for a coach', async () => {
    const { deps, calls } = fake({
      live_join: { status: 200, body: row({ role: 'coach' }) },
      live_my_mic: { status: 200, body: true }
    });
    await handle(post('/live/api/join', { session: SESSION }), env, deps);
    expect(calls.map((c) => c.url)).toEqual(['https://db.example/rest/v1/rpc/live_join']);
  });

  it('allows one learner, then changes their permission on the media server', async () => {
    const { deps, calls } = fake({
      live_mic: { status: 200, body: [{ room: 'room1', identities: [ID] }] }
    });
    const res = await handle(
      post('/live/api/mic', { session: SESSION, identity: ID, on: true }),
      env,
      deps
    );
    expect(await res.json()).toEqual({ media: true, changed: 1 });
    expect(calls[0]?.body).toEqual({ p_session: SESSION, p_identity: ID, p_on: true });
    expect(calls[1]?.url).toBe('https://media.example/twirp/livekit.RoomService/UpdateParticipant');
    expect(calls[1]?.body).toEqual({
      room: 'room1',
      identity: ID,
      permission: {
        canSubscribe: true,
        canPublish: true,
        canPublishData: false,
        canPublishSources: ['MICROPHONE'],
        canUpdateMetadata: false
      }
    });
  });

  it('mutes everyone the database names, and refuses bad input before asking it', async () => {
    const { deps, calls } = fake({
      live_mic: { status: 200, body: [{ room: 'room1', identities: [ID, ID2] }] }
    });
    const res = await handle(
      post('/live/api/mic', { session: SESSION, identity: null, on: false }),
      env,
      deps
    );
    expect(await res.json()).toEqual({ media: true, changed: 2 });
    expect(
      calls
        .slice(1)
        .map((c) => (c.body as { identity: string }).identity)
        .sort()
    ).toEqual([ID, ID2].sort());
    expect((calls[1]?.body as { permission: { canPublish: boolean } }).permission.canPublish).toBe(
      false
    );
    const before = calls.length;
    for (const body of [
      { session: SESSION, identity: 'Bongi', on: true },
      { session: SESSION, identity: ID },
      { session: SESSION, on: false }
    ]) {
      expect((await handle(post('/live/api/mic', body), env, deps)).status).toBe(400);
    }
    expect(calls).toHaveLength(before);
  });
});

describe('live studio: co-hosts (LS-4c)', () => {
  const USER = '0f1e2d3c-4b5a-4968-8776-a5b4c3d2e1f0';
  it('takes the co-host role back and ends their connection', async () => {
    const { deps, calls } = fake({
      live_cohost_remove: { status: 200, body: [{ room: 'room1', identity: ID }] }
    });
    const res = await handle(
      post('/live/api/uncohost', { session: SESSION, user: USER }),
      env,
      deps
    );
    expect(await res.json()).toEqual({ media: true });
    expect(calls[0]?.body).toEqual({ p_session: SESSION, p_user: USER });
    expect(calls[1]?.url).toBe('https://media.example/twirp/livekit.RoomService/RemoveParticipant');
    expect(calls[1]?.body).toEqual({ room: 'room1', identity: ID });
  });

  it('leaves the media server alone when they never joined or the database refuses', async () => {
    const quiet = fake({
      live_cohost_remove: { status: 200, body: [{ room: 'room1', identity: null }] }
    });
    const ok = await handle(
      post('/live/api/uncohost', { session: SESSION, user: USER }),
      env,
      quiet.deps
    );
    expect(await ok.json()).toEqual({ media: true });
    expect(quiet.calls).toHaveLength(1);
    const refused = fake({
      live_cohost_remove: { status: 403, body: { message: 'Only the host invites a co-host' } }
    });
    const no = await handle(
      post('/live/api/uncohost', { session: SESSION, user: USER }),
      env,
      refused.deps
    );
    expect(no.status).toBe(403);
    expect(refused.calls).toHaveLength(1);
    expect(
      (
        await handle(
          post('/live/api/uncohost', { session: SESSION, user: 'me' }),
          env,
          refused.deps
        )
      ).status
    ).toBe(400);
  });
});

describe('phone cameras (LS-5a)', () => {
  const CODE = 'ab'.repeat(32);
  it('claims a code as anon and gives a video-only token named after the camera', async () => {
    const { deps, calls } = fake({
      live_cam_claim: {
        status: 200,
        body: [
          { room: 'room1', identity: ID, name: 'Desk phone', view_choice: true, adaptive: false }
        ]
      }
    });
    const res = await handle(post('/live/api/cam', { code: CODE }, null), env, deps);
    const out = (await res.json()) as { token: string; name: string; adaptive: boolean };
    expect(out).toMatchObject({ name: 'Desk phone', adaptive: false, viewChoice: true });
    expect(calls[0]?.auth).toBe(`Bearer ${env.SUPABASE_ANON_KEY}`);
    expect(calls[0]?.body).toEqual({ p_code: CODE });
    const claims = decode(out.token.split('.')[1] ?? '');
    expect(claims.sub).toBe(ID);
    expect(claims.video).toMatchObject({
      room: 'room1',
      canPublish: true,
      canSubscribe: false,
      canPublishData: false,
      canPublishSources: ['camera']
    });
    expect(JSON.parse(claims.metadata as string)).toEqual({ role: 'phone' });
  });

  it('refuses a bad or used code without a token', async () => {
    const { deps, calls } = fake({
      live_cam_claim: {
        status: 400,
        body: { message: 'This code has expired. Ask for a new one.' }
      }
    });
    expect((await handle(post('/live/api/cam', { code: 'nope' }, null), env, deps)).status).toBe(
      400
    );
    expect(calls).toHaveLength(0);
    const res = await handle(post('/live/api/cam', { code: CODE }, null), env, deps);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ message: 'This code has expired. Ask for a new one.' });
  });

  it('removes a phone camera and ends its connection', async () => {
    const { deps, calls } = fake({
      live_cam_remove: { status: 200, body: [{ room: 'room1', identity: ID }] }
    });
    const res = await handle(post('/live/api/uncam', { session: SESSION, camera: 4 }), env, deps);
    expect(await res.json()).toEqual({ media: true });
    expect(calls[0]?.body).toEqual({ p_session: SESSION, p_id: 4 });
    expect(calls[1]?.body).toEqual({ room: 'room1', identity: ID });
    expect(
      (await handle(post('/live/api/uncam', { session: SESSION, camera: '4' }), env, deps)).status
    ).toBe(400);
    expect(
      (await handle(post('/live/api/uncam', { session: SESSION, camera: 4 }, null), env, deps))
        .status
    ).toBe(401);
  });
});
