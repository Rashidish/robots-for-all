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
