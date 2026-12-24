// The rooms service (build together spec BT-A): the room's rules and the tickets.
import { describe, expect, it } from 'vitest';
import { type Env, handle, roomCheck, sign, verify } from './handler';
import {
  ASK_MS,
  MIN_ROOM_MINUTES,
  type Outgoing,
  type Person,
  ROOM_MS,
  type RoomLimits,
  Room,
  roomLimit
} from './room';

const learner = (id: string, name = id): Person => ({
  id,
  kind: 'learner',
  name,
  avatar: 'robot',
  guardianOf: []
});
const adult = (id: string, guardianOf: string[] = []): Person => ({
  id,
  kind: 'adult',
  name: id,
  avatar: 'robot',
  guardianOf
});

function setUp(kind: 'class' | 'team' | 'staff' = 'class', limits: RoomLimits = {}) {
  let clock = 1_000_000;
  const sent: { to: string; m: Outgoing }[] = [];
  const closed: { to: string; reason: string }[] = [];
  const room = new Room(
    {
      send: (to, m) => sent.push({ to, m }),
      close: (to, reason) => closed.push({ to, reason })
    },
    () => clock,
    kind,
    limits
  );
  return {
    room,
    sent,
    closed,
    advance: (ms: number) => {
      clock += ms;
    },
    to: (id: string, t: string) => sent.filter((s) => s.to === id && s.m.t === t).map((s) => s.m)
  };
}
const say = (room: Room, from: string, m: object) => room.message(from, JSON.stringify(m));

describe('a Build together room', () => {
  it('the first in drives; only the driver’s changes go to the others', () => {
    const { room, to, advance } = setUp();
    expect(room.join(learner('thandi'))).toEqual({ ok: true });
    expect(room.join(learner('sipho'))).toEqual({ ok: true });
    expect(room.driver).toBe('thandi');
    // The driver is asked for a fresh copy for the newcomer, who gets it.
    expect(to('thandi', 'need_snapshot')).toHaveLength(1);
    say(room, 'thandi', { t: 'snapshot', program: { blocks: [] } });
    expect(to('sipho', 'snapshot')).toEqual([{ t: 'snapshot', program: { blocks: [] } }]);
    say(room, 'thandi', { t: 'ops', ops: [{ type: 'create', blockId: 'a' }] });
    expect(to('sipho', 'ops')).toHaveLength(1);
    expect(to('thandi', 'ops')).toHaveLength(0);
    // A navigator's changes are dropped.
    say(room, 'sipho', { t: 'ops', ops: [{ type: 'delete' }] });
    expect(to('thandi', 'ops')).toHaveLength(0);
    // A navigator whose copy went wrong asks for the whole program again.
    advance(1000);
    say(room, 'sipho', { t: 'resync' });
    expect(to('thandi', 'need_snapshot')).toHaveLength(2);
    // Asking for the program doesn't use up the picture message budget.
    say(room, 'sipho', { t: 'msg', id: 'look' });
    expect(to('thandi', 'msg')).toEqual([{ t: 'msg', by: 'sipho', id: 'look' }]);
  });

  it('Ask for control: the driver passes, says Not now, or control passes after 30 seconds', () => {
    const { room, to, advance } = setUp();
    room.join(learner('thandi'));
    room.join(learner('sipho'));
    say(room, 'sipho', { t: 'ask' });
    expect(to('thandi', 'ask')).toEqual([{ t: 'ask', by: 'sipho' }]);
    say(room, 'thandi', { t: 'not_now' });
    expect(to('sipho', 'not_now')).toHaveLength(1);
    expect(room.driver).toBe('thandi');

    say(room, 'sipho', { t: 'ask' });
    say(room, 'thandi', { t: 'pass', to: 'sipho' });
    expect(room.driver).toBe('sipho');
    expect(to('thandi', 'driver')).toEqual([{ t: 'driver', id: 'sipho' }]);

    say(room, 'thandi', { t: 'ask' });
    advance(ASK_MS - 1);
    room.tick();
    expect(room.driver).toBe('sipho');
    advance(1);
    room.tick();
    expect(room.driver).toBe('thandi');
  });

  it('when the driver leaves, someone else drives; a teacher can take control', () => {
    const { room } = setUp();
    room.join(learner('thandi'));
    room.join(learner('sipho'));
    room.join(learner('ayo'));
    room.join(adult('teacher'));
    room.leave('thandi');
    expect(room.driver).toBe('sipho');
    say(room, 'ayo', { t: 'take' });
    expect(room.driver).toBe('sipho');
    say(room, 'teacher', { t: 'take' });
    expect(room.driver).toBe('teacher');
  });

  it('pointing, picture messages and Run together go to everyone; nothing else is understood', () => {
    const { room, to, advance } = setUp();
    room.join(learner('thandi'));
    room.join(learner('sipho'));
    say(room, 'sipho', { t: 'point', block: 'a1b2' });
    expect(to('thandi', 'point')).toEqual([{ t: 'point', by: 'sipho', block: 'a1b2' }]);
    advance(1000);
    say(room, 'sipho', { t: 'msg', id: 'look' });
    expect(to('thandi', 'msg')).toEqual([{ t: 'msg', by: 'sipho', id: 'look' }]);
    // No free text: an unknown picture, or a message with words, goes nowhere.
    advance(1000);
    say(room, 'sipho', { t: 'msg', id: 'hello there' });
    say(room, 'sipho', { t: 'chat', text: 'hi' });
    expect(to('thandi', 'msg')).toHaveLength(1);
    expect(to('thandi', 'chat')).toHaveLength(0);
    // At most one a second.
    say(room, 'sipho', { t: 'run', seed: 42 });
    say(room, 'sipho', { t: 'run', seed: 43 });
    expect(to('thandi', 'run')).toEqual([{ t: 'run', by: 'sipho', seed: 42 }]);
    room.message('sipho', 'not json');
    room.message('nobody', JSON.stringify({ t: 'msg', id: 'look' }));
  });

  it('picture messages switched off (MOD-g4u): dropped, and the phones are told', () => {
    const { room, to } = setUp('class', { pictures: false });
    room.join(learner('thandi'));
    room.join(learner('sipho'));
    say(room, 'sipho', { t: 'msg', id: 'look' });
    expect(to('thandi', 'msg')).toHaveLength(0);
    expect(to('sipho', 'state').at(-1)).toMatchObject({ pictures: false, swap: true });
  });

  it('passing switched off (MOD-g4v): no asking or passing; an adult can still take control', () => {
    const { room, to, advance } = setUp('class', { swap: false });
    room.join(learner('thandi'));
    room.join(learner('sipho'));
    room.join(adult('teacher'));
    say(room, 'sipho', { t: 'ask' });
    expect(to('thandi', 'ask')).toHaveLength(0);
    say(room, 'thandi', { t: 'pass', to: 'sipho' });
    advance(ASK_MS);
    room.tick();
    expect(room.driver).toBe('thandi');
    expect(to('sipho', 'state').at(-1)).toMatchObject({ pictures: true, swap: false });
    say(room, 'teacher', { t: 'take' });
    expect(room.driver).toBe('teacher');
    // Someone still drives when the driver leaves.
    room.leave('teacher');
    expect(room.driver).toBe('thandi');
  });

  it('holds 4 learners, and 5 with a teacher', () => {
    const { room } = setUp();
    for (const id of ['a', 'b', 'c', 'd']) expect(room.join(learner(id)).ok).toBe(true);
    expect(room.join(learner('e'))).toEqual({ ok: false, reason: 'full' });
    expect(room.join(adult('teacher')).ok).toBe(true);
    expect(room.join(adult('coach'))).toEqual({ ok: false, reason: 'full' });
  });

  it('never leaves a teacher alone with one child; a parent with their own child is fine', () => {
    const { room, closed } = setUp();
    room.join(learner('thandi'));
    expect(room.join(adult('teacher'))).toEqual({ ok: false, reason: 'one_to_one' });
    room.join(learner('sipho'));
    expect(room.join(adult('teacher')).ok).toBe(true);
    // Sipho leaves: the teacher is moved out, Thandi stays.
    room.leave('sipho');
    expect(closed).toEqual([{ to: 'teacher', reason: 'one_to_one' }]);
    expect([...room.members.keys()]).toEqual(['thandi']);
    expect(room.join(adult('mum', ['thandi'])).ok).toBe(true);

    // Teachers on their own may plan together in a staff room.
    const staff = setUp('staff');
    expect(staff.room.join(adult('t1')).ok).toBe(true);
    expect(staff.room.join(adult('t2')).ok).toBe(true);
  });

  it('a rejoin gets the program again; an empty room forgets it and reports counts only', () => {
    const { room, to, advance } = setUp();
    room.join(learner('thandi'));
    room.join(learner('sipho'));
    say(room, 'thandi', { t: 'snapshot', program: { v: 1 } });
    room.join(learner('sipho'));
    expect(to('sipho', 'snapshot')).toHaveLength(2);
    say(room, 'sipho', { t: 'report' });
    advance(10 * 60_000);
    room.leave('sipho');
    room.leave('thandi');
    expect(room.isEmpty).toBe(true);
    expect(room.stats()).toEqual({ peak: 2, memberMinutes: 20, reports: 1 });
  });

  it('closes everyone out after 2 hours', () => {
    const { room, closed, advance } = setUp();
    room.join(learner('thandi'));
    advance(ROOM_MS);
    room.tick();
    expect(closed).toEqual([{ to: 'thandi', reason: 'time' }]);
    expect(room.join(learner('sipho'))).toEqual({ ok: false, reason: 'closed' });
  });

  it('a switched-off child is taken out; the room carries on, safe (BT-5)', () => {
    const { room, closed } = setUp();
    room.join(learner('thandi'));
    room.join(learner('sipho'));
    room.join(adult('teacher'));
    expect(room.learnerIds()).toEqual(['thandi', 'sipho']);
    room.remove('sipho', 'off');
    expect(closed).toContainEqual({ to: 'sipho', reason: 'off' });
    // A teacher alone with one child who isn't theirs is moved out too.
    expect(closed).toContainEqual({ to: 'teacher', reason: 'one_to_one' });
    expect([...room.members.keys()]).toEqual(['thandi']);
    room.remove('nobody', 'off');
    expect(closed).toHaveLength(2);
  });
});

const ROOM = '11111111-1111-4111-8111-111111111111';
const CIRCLE = '22222222-2222-4222-8222-222222222222';
const SESSION = 'a'.repeat(40);

function env(dbReply: { status: number; body: unknown }, seen: Request[] = []) {
  const forwarded: Request[] = [];
  const e: Env = {
    SUPABASE_URL: 'https://db.example',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_KEY: 'service',
    ROOM_KEY: 'k'.repeat(48),
    ROOMS: {
      idFromName: (n) => n,
      get: () => ({
        fetch: (r: Request) => {
          forwarded.push(r);
          return Promise.resolve(new Response(null, { status: 200 }));
        }
      })
    }
  };
  const fetcher = ((input: RequestInfo | URL, init?: RequestInit) => {
    seen.push(new Request(input, init));
    return Promise.resolve(new Response(JSON.stringify(dbReply.body), { status: dbReply.status }));
  }) as typeof fetch;
  return { e, fetcher, forwarded };
}
const post = (path: string, body: unknown, auth = `Bearer ${SESSION}`) =>
  new Request(`https://robotsforall.org.za${path}`, {
    method: 'POST',
    headers: { authorization: auth, 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });

describe('the rooms service', () => {
  const joined = {
    room: ROOM,
    id: 'learner-1',
    kind: 'learner',
    name: 'Thandi',
    avatar: 'robot',
    guardian_of: []
  };

  it('a ticket needs the database to say yes, with the person’s own session', async () => {
    const seen: Request[] = [];
    const { e, fetcher } = env({ status: 200, body: joined }, seen);
    const res = await handle(post('/rooms/ticket', { kind: 'class', circle: CIRCLE }), e, {
      fetch: fetcher
    });
    expect(res.status).toBe(200);
    const { ticket, ...rest } = (await res.json()) as { ticket: string };
    expect(rest).toEqual({ room: ROOM, kind: 'class', circle: CIRCLE });
    expect(seen[0]?.headers.get('authorization')).toBe(`Bearer ${SESSION}`);
    expect(await seen[0]?.json()).toEqual({ p_kind: 'class', p_circle: CIRCLE, p_room: null });
    const value = await verify<{ exp: number; name: string }>(e.ROOM_KEY, 'ticket', ticket, 0);
    expect(value?.name).toBe('Thandi');

    const refused = env({ status: 403, body: { message: 'not in this group' } });
    const no = await handle(post('/rooms/ticket', { kind: 'class', circle: CIRCLE }), refused.e, {
      fetch: refused.fetcher
    });
    expect(no.status).toBe(403);
    expect(await no.json()).toEqual({ error: 'not in this group' });
    expect(
      (
        await handle(post('/rooms/ticket', { kind: 'class', circle: CIRCLE }, ''), e, {
          fetch: fetcher
        })
      ).status
    ).toBe(401);
  });

  it('the ticket carries the room’s picture messages and passing switches (MOD-g4u, MOD-g4v)', async () => {
    const { e, fetcher } = env({ status: 200, body: { ...joined, pictures: false, swap: true } });
    const res = await handle(post('/rooms/ticket', { kind: 'class', circle: CIRCLE }), e, {
      fetch: fetcher
    });
    const { ticket } = (await res.json()) as { ticket: string };
    const value = await verify<{ exp: number; pictures: boolean; swap: boolean }>(
      e.ROOM_KEY,
      'ticket',
      ticket,
      0
    );
    expect(value).toMatchObject({ pictures: false, swap: true });
  });

  it('a room QR code lasts 10 minutes and still goes through the membership check', async () => {
    const seen: Request[] = [];
    const { e, fetcher } = env({ status: 200, body: joined }, seen);
    const t0 = 1_800_000_000_000;
    const made = await handle(post('/rooms/qr', { kind: 'class', circle: CIRCLE, room: ROOM }), e, {
      fetch: fetcher,
      now: () => t0
    });
    const { qr } = (await made.json()) as { qr: string };
    const scan = (at: number) =>
      handle(post('/rooms/ticket', { qr }), e, { fetch: fetcher, now: () => at });
    const scanned = await scan(t0 + 9 * 60_000);
    expect(scanned.status).toBe(200);
    // The phone learns the circle, to ask for a new ticket when it reconnects.
    expect(await scanned.json()).toMatchObject({ room: ROOM, kind: 'class', circle: CIRCLE });
    expect(await seen.at(-1)?.json()).toEqual({ p_kind: 'class', p_circle: CIRCLE, p_room: ROOM });
    expect((await scan(t0 + 10 * 60_000)).status).toBe(403);
    // A QR code isn't a ticket, and a ticket isn't a QR code.
    const asTicket = await verify(e.ROOM_KEY, 'ticket', qr, 0);
    expect(asTicket).toBeNull();
  });

  it('the WebSocket needs a fresh ticket for that room, and the room gets who it is for', async () => {
    const { e, fetcher, forwarded } = env({ status: 200, body: joined });
    const ws = (room: string, ticket: string) =>
      handle(
        new Request(
          `https://robotsforall.org.za/rooms/ws/${room}?ticket=${encodeURIComponent(ticket)}`,
          {
            headers: { upgrade: 'websocket' }
          }
        ),
        e,
        { fetch: fetcher, now: () => 1000_000 }
      );
    const good = await sign(e.ROOM_KEY, 'ticket', { room: ROOM, id: 'learner-1', exp: 1060 });
    expect((await ws(ROOM, good)).status).toBe(200);
    expect(JSON.parse(forwarded[0]?.headers.get('x-rooms-member') ?? '{}')).toMatchObject({
      id: 'learner-1'
    });
    const other = '33333333-3333-4333-8333-333333333333';
    expect((await ws(other, good)).status).toBe(403);
    const stale = await sign(e.ROOM_KEY, 'ticket', { room: ROOM, id: 'learner-1', exp: 999 });
    expect((await ws(ROOM, stale)).status).toBe(403);
    const forged = await sign('x'.repeat(48), 'ticket', { room: ROOM, id: 'teacher', exp: 1060 });
    expect((await ws(ROOM, forged)).status).toBe(403);
  });

  it('asks the database, as the service, whether a room is still allowed', async () => {
    const seen: Request[] = [];
    const { e, fetcher } = env({ status: 200, body: { open: true, off: ['sipho'] } }, seen);
    expect(await roomCheck(e, { fetch: fetcher }, ROOM, ['thandi', 'sipho'])).toEqual({
      open: true,
      off: ['sipho']
    });
    expect(seen[0]?.url).toBe('https://db.example/rest/v1/rpc/room_check');
    expect(seen[0]?.headers.get('authorization')).toBe('Bearer service');
    expect(await seen[0]?.json()).toEqual({ p_room: ROOM, p_learners: ['thandi', 'sipho'] });
    const down = env({ status: 500, body: {} });
    expect(await roomCheck(down.e, { fetch: down.fetcher }, ROOM, [])).toBeNull();
    const odd = env({ status: 200, body: { off: [1, 'a'] } });
    expect(await roomCheck(odd.e, { fetch: odd.fetcher }, ROOM, [])).toBeNull();
  });
});

describe('room size limits (modules MOD-f3b)', () => {
  it('a class that set fewer people is full sooner, and plain words say so', () => {
    const room = new Room({ send: () => undefined, close: () => undefined }, () => 0, 'class', {
      people: 3,
      learners: 2
    });
    expect(room.join(learner('a'))).toEqual({ ok: true });
    expect(room.join(learner('b'))).toEqual({ ok: true });
    expect(room.join(learner('c'))).toEqual({ ok: false, reason: 'full' });
    expect(room.join(adult('teacher'))).toEqual({ ok: true });
    expect(room.join(adult('coach'))).toEqual({ ok: false, reason: 'full' });
  });

  it('a limit is kept between the hard floor and ceiling; none means the ceiling', () => {
    expect(roomLimit(undefined, 2, 5)).toBe(5);
    expect(roomLimit(null, 2, 5)).toBe(5);
    expect(roomLimit(9, 2, 5)).toBe(5);
    expect(roomLimit(1, 2, 5)).toBe(2);
    expect(roomLimit(3.5, 2, 5)).toBe(5);
    expect(roomLimit(3, 2, 5)).toBe(3);
  });
});

describe('room length (modules MOD-g4a)', () => {
  const timed = (minutes: number | null) => {
    let clock = 0;
    const closed: string[] = [];
    const room = new Room(
      { send: () => undefined, close: (to) => closed.push(to) },
      () => clock,
      'class',
      { minutes }
    );
    room.join(learner('thandi'));
    return {
      closed,
      after: (ms: number) => {
        clock = ms;
        room.tick();
      }
    };
  };

  it('a class that set 30 minutes closes its room after 30 minutes', () => {
    const { closed, after } = timed(30);
    after(29 * 60_000);
    expect(closed).toEqual([]);
    after(30 * 60_000);
    expect(closed).toEqual(['thandi']);
  });

  it('never longer than 2 hours, never shorter than the floor', () => {
    const long = timed(600);
    long.after(ROOM_MS - 1);
    expect(long.closed).toEqual([]);
    long.after(ROOM_MS);
    expect(long.closed).toEqual(['thandi']);
    const short = timed(1);
    short.after((MIN_ROOM_MINUTES - 1) * 60_000);
    expect(short.closed).toEqual([]);
    short.after(MIN_ROOM_MINUTES * 60_000);
    expect(short.closed).toEqual(['thandi']);
  });
});

describe('a parent listening (BT-25, BT-D3)', () => {
  const KID = '33333333-3333-4333-8333-333333333333';

  it('asks the database as the parent, then the room, which alone lets them listen', async () => {
    const seen: Request[] = [];
    const { e, fetcher, forwarded } = env(
      { status: 200, body: { user: 'parent-1', children: [KID] } },
      seen
    );
    const res = await handle(post('/rooms/listen', { room: ROOM }), e, { fetch: fetcher });
    expect(res.status).toBe(200);
    expect(seen[0]?.url).toBe('https://db.example/rest/v1/rpc/room_voice_listen');
    expect(seen[0]?.headers.get('authorization')).toBe(`Bearer ${SESSION}`);
    expect(await seen[0]?.json()).toEqual({ p_room: ROOM });
    expect(forwarded[0]?.method).toBe('POST');
    expect(JSON.parse(forwarded[0]?.headers.get('x-rooms-listen') ?? '')).toEqual({
      user: 'parent-1',
      children: [KID]
    });
  });

  it('refused by the database, or with no child of theirs: the room is never asked', async () => {
    const no = env({
      status: 403,
      body: { message: 'you can listen only where your own child is' }
    });
    const res = await handle(post('/rooms/listen', { room: ROOM }), no.e, { fetch: no.fetcher });
    expect(res.status).toBe(403);
    expect(no.forwarded).toHaveLength(0);
    const none = env({ status: 200, body: { user: 'parent-1', children: [] } });
    expect(
      (await handle(post('/rooms/listen', { room: ROOM }), none.e, { fetch: none.fetcher })).status
    ).toBe(403);
    expect(
      (await handle(post('/rooms/listen', { room: 'nope' }), none.e, { fetch: none.fetcher }))
        .status
    ).toBe(400);
    expect(none.forwarded).toHaveLength(0);
  });

  it('a WebSocket can’t carry the listen header into the room', async () => {
    const { e, fetcher, forwarded } = env({ status: 200, body: {} });
    const ticket = await sign(e.ROOM_KEY, 'ticket', { room: ROOM, exp: 9_999_999_999 });
    await handle(
      new Request(`https://robotsforall.org.za/rooms/ws/${ROOM}?ticket=${ticket}`, {
        headers: { upgrade: 'websocket', 'x-rooms-listen': '{"user":"x","children":["y"]}' }
      }),
      e,
      { fetch: fetcher }
    );
    expect(forwarded[0]?.headers.get('x-rooms-listen')).toBeNull();
  });
});
