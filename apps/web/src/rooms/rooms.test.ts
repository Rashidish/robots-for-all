// Build together BT-A2: the editor's calls before a room, and its line into the room.
import { describe, expect, it } from 'vitest';
import { circleMembers, invite, qrLink, ticket, ticketError } from './api';
import { backoff, type FromRoom, RoomConnection, type SocketLike, wsUrl } from './connection';

const reply = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), { status });

describe('Build together calls', () => {
  it('asks with the person’s own session, and says why it was refused', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const ok = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return reply(200, [{ id: 'l2', kind: 'learner', name: 'Sipho' }]);
    }) as typeof fetch;
    const members = await circleMembers(ok, 'tok', { kind: 'class', id: 'c1', name: 'Grade 5' });
    expect(members).toEqual({ ok: true, value: [{ id: 'l2', kind: 'learner', name: 'Sipho' }] });
    expect(seen[0]?.url).toBe('/db/rest/v1/rpc/room_circle_members');
    expect(new Headers(seen[0]?.init.headers).get('authorization')).toBe('Bearer tok');
    expect(JSON.parse(String(seen[0]?.init.body))).toEqual({ p_kind: 'class', p_circle: 'c1' });

    await invite(ok, 'tok', 'r1', [
      { id: 'l2', kind: 'learner', name: 'Sipho' },
      { id: 'u1', kind: 'adult', name: 'Ms' }
    ]);
    expect(JSON.parse(String(seen[1]?.init.body))).toEqual({
      p_room: 'r1',
      p_learners: ['l2'],
      p_users: ['u1']
    });

    const no = (async () => reply(403, { error: 'not in this group' })) as typeof fetch;
    expect(await ticket(no, 'tok', { qr: 'x' })).toEqual({
      ok: false,
      error: 'not in this group'
    });
    const offline = (async () => {
      throw new TypeError('offline');
    }) as typeof fetch;
    expect(await ticket(offline, 'tok', { qr: 'x' })).toEqual({ ok: false, error: 'offline' });
  });

  it('a room QR code opens the code editor in the page’s language', () => {
    expect(qrLink('https://robotsforall.org.za', '/zu/code/', 'a.b+c')).toBe(
      'https://robotsforall.org.za/zu/code/?room=a.b%2Bc'
    );
    expect(wsUrl('https://robotsforall.org.za', 'r1', 't.1')).toBe(
      'wss://robotsforall.org.za/rooms/ws/r1?ticket=t.1'
    );
  });
});

class FakeSocket implements SocketLike {
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  sent: string[] = [];
  closed = false;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

function setUp(tickets: ({ ok: true; ticket: string } | { ok: false; error: string })[]) {
  const sockets: FakeSocket[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const messages: FromRoom[] = [];
  const statuses: string[] = [];
  const conn = new RoomConnection(
    'r1',
    {
      ticket: async () => tickets.shift() ?? { ok: false, error: 'offline' },
      open: (url) => {
        const s = new FakeSocket(url);
        sockets.push(s);
        return s;
      },
      url: (room, t) => `${room}?${t}`,
      setTimer: (fn, ms) => timers.push({ fn, ms }),
      clearTimer: () => {}
    },
    (m) => messages.push(m),
    (s, reason) => statuses.push(reason ? `${s}:${reason}` : s)
  );
  return { conn, sockets, timers, messages, statuses };
}

describe('a refused ticket in words', () => {
  it('names the rooms-at-once limit (MOD-g4bc), offline, and anything else', () => {
    expect(
      ticketError(
        'your school or club already has 3 rooms open, the most it may have at once: join one, or try again when one closes'
      )
    ).toBe('rooms_at_once_full');
    expect(ticketError('offline')).toBe('rooms_offline');
    expect(ticketError('not in this group')).toBe('rooms_ended_refused');
  });
});

describe('the line into a room', () => {
  it('reconnects with a new ticket after a drop, and stops when the room ends it', async () => {
    const { conn, sockets, timers, messages, statuses } = setUp([{ ok: true, ticket: 't2' }]);
    await conn.connect('t1');
    sockets[0]?.onopen?.();
    sockets[0]?.onmessage?.({ data: JSON.stringify({ t: 'driver', id: 'l1' }) });
    sockets[0]?.onmessage?.({ data: 'not json' });
    expect(messages).toEqual([{ t: 'driver', id: 'l1' }]);
    expect(conn.send({ t: 'msg', id: 'thumbs' })).toBe(true);
    expect(sockets[0]?.sent).toEqual(['{"t":"msg","id":"thumbs"}']);

    // The line drops: "Reconnecting…", then a fresh ticket.
    sockets[0]?.onclose?.({ code: 1006, reason: '' });
    expect(statuses).toEqual(['open', 'reconnecting']);
    expect(conn.send({ t: 'ask' })).toBe(false);
    expect(timers[0]?.ms).toBe(1000);
    timers[0]?.fn();
    await Promise.resolve();
    await Promise.resolve();
    expect(sockets[1]?.url).toBe('r1?t2');
    sockets[1]?.onopen?.();

    // Moved out (one adult with one learner): ended for good, no retry.
    sockets[1]?.onclose?.({ code: 4000, reason: 'one_to_one' });
    expect(statuses.at(-1)).toBe('closed:one_to_one');
    expect(timers).toHaveLength(1);
  });

  it('a refused ticket ends it; offline keeps trying, more slowly', async () => {
    const refused = setUp([{ ok: false, error: 'Build together is switched off for you' }]);
    await refused.conn.connect();
    expect(refused.statuses).toEqual(['closed:refused']);

    const off = setUp([
      { ok: false, error: 'offline' },
      { ok: false, error: 'offline' }
    ]);
    await off.conn.connect();
    off.timers[0]?.fn();
    await Promise.resolve();
    await Promise.resolve();
    expect(off.timers.map((x) => x.ms)).toEqual([1000, 2000]);
    expect([0, 1, 2, 3, 4, 5].map(backoff)).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);
    off.conn.leave();
    expect(off.statuses.at(-1)).toBe('closed:left');
  });
});
