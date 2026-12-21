// Booking sessions with seats and Now and next (migration 0295; event builder EV-58, EV-k2b):
// ticket holders book one seat per ticket, never past the seats, never two sessions at once; a
// cancelled ticket frees its seats; the organiser can't cut seats below the bookings; the big
// screen reads today's sessions still to finish.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const SAM = '00000000-0000-4000-8000-000000000021';
const ZOE = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;
let type: string;
let orders = 0;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
/** Free tickets for an adult: one pass each, held by their account. */
const tickets = async (who: string, seats: number) => {
  orders += 1;
  const { id: order } = await one(
    t.owner<{ id: string }>(
      `insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_user,
         buyer_name, buyer_email, seats, unit_cents, total_cents, pay_method, status, paid_at)
       values ($1, $2, $3, $4, 'Buyer', 'buyer@example.org', $5, 0, 0, 'free', 'paid', now())
       returning id`,
      [`T-2027-ABCDE${'FGHJK'[orders - 1] ?? 'M'}`, comp, type, who, seats]
    )
  );
  const passes: string[] = [];
  for (let seat = 1; seat <= seats; seat++) {
    const { id: pass } = await one(
      t.owner<{ id: string }>(
        `insert into public.event_passes (competition_id, kind, user_id)
         values ($1, 'ticket', $2) returning id`,
        [comp, who]
      )
    );
    await t.owner(
      `insert into public.tickets (order_id, competition_id, pass_id, seat) values ($1, $2, $3, $4)`,
      [order, comp, pass, seat]
    );
    passes.push(pass);
  }
  return passes;
};
const session = async (p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_event_session($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
const book = (who: string, s: string, pass: string | undefined) =>
  t.as(who, `select public.book_event_session($1, $2)`, [s, pass]);
const booked = async (s: string) =>
  (
    await one(
      t.anon<{ p: { sessions: { id: string; booked: number }[] } }>(
        `select public.event_programme($1) as p`,
        [comp]
      )
    )
  ).p.sessions.find((x) => x.id === s)?.booked;
const later = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

beforeEach(async () => {
  orders = 0;
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [SAM]: 'sam@example.org',
    [ZOE]: 'zoe@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, SAM, ZOE, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Robot Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  ({ id: type } = await one(
    t.owner<{ id: string }>(
      `insert into public.ticket_types (competition_id, name, kind, capacity)
       values ($1, 'Spectator', 'free', 50) returning id`,
      [comp]
    )
  ));
});

describe('booking sessions (EV-58)', () => {
  it('a seat per ticket, never past the seats, never two sessions at once', async () => {
    const clinic = await session({
      title: 'Robot clinic',
      starts_at: later(24),
      ends_at: later(25),
      capacity: 2
    });
    const talk = await session({ title: 'Open talk', starts_at: later(24.5), ends_at: later(26) });
    const sam = await tickets(SAM, 2);
    const [zoe] = await tickets(ZOE, 1);

    // Only a ticket of your own books.
    await expect(book(STRANGER, clinic, sam[0])).rejects.toThrow(/ticket of your own/);
    await expect(book(SAM, clinic, zoe)).rejects.toThrow(/ticket of your own/);
    await expect(book(SAM, talk, sam[0])).rejects.toThrow(/no bookings/);

    await book(SAM, clinic, sam[0]);
    await book(SAM, clinic, sam[0]); // twice is still one seat
    await book(SAM, clinic, sam[1]);
    expect(await booked(clinic)).toBe(2);
    await expect(book(ZOE, clinic, zoe)).rejects.toThrow(/full/);

    // The holder sees their own tickets and bookings; nobody else sees who booked.
    const mine = await one(
      t.as<{ v: { passes: { pass: string; ticket: string }[]; bookings: unknown[] } }>(
        SAM,
        `select public.my_session_bookings($1) as v`,
        [comp]
      )
    );
    expect(mine.v.passes.map((p) => p.ticket)).toEqual(['Spectator', 'Spectator']);
    expect(mine.v.bookings).toHaveLength(2);
    const theirs = await one(
      t.as<{ v: { bookings: unknown[] } }>(ZOE, `select public.my_session_bookings($1) as v`, [
        comp
      ])
    );
    expect(theirs.v.bookings).toEqual([]);

    // The organiser can't cut the seats below the bookings.
    await expect(
      t.as(LEAD, `select public.save_event_session($1, $2, $3::jsonb)`, [
        comp,
        clinic,
        JSON.stringify({
          title: 'Robot clinic',
          starts_at: later(24),
          ends_at: later(25),
          capacity: 1
        })
      ])
    ).rejects.toThrow(/2 seats are booked/);

    // Cancelling frees the seat for someone else.
    await t.as(SAM, `select public.cancel_session_booking($1, $2)`, [clinic, sam[1]]);
    await book(ZOE, clinic, zoe);
    expect(await booked(clinic)).toBe(2);

    // A ticket can't hold two sessions at once.
    const lab = await session({
      title: 'Lab',
      starts_at: later(24.5),
      ends_at: later(25.5),
      capacity: 5
    });
    await expect(book(SAM, lab, sam[0])).rejects.toThrow(/another session/);
    await book(SAM, lab, sam[1]);

    // A refunded (cancelled) ticket frees every seat it booked.
    await t.owner(`update public.event_passes set cancelled_at = now() where id = $1`, [sam[0]]);
    expect(await booked(clinic)).toBe(1);
    await expect(book(SAM, lab, sam[0])).rejects.toThrow(/ticket of your own/);
  });

  it('a room gives its seats to sessions with none of their own', async () => {
    const { id: hall } = await one(
      t.as<{ id: string }>(LEAD, `select public.save_event_room($1, null, 'Hall', 1) as id`, [comp])
    );
    const s = await session({
      title: 'Keynote',
      starts_at: later(30),
      ends_at: later(31),
      room: hall
    });
    const [sam] = await tickets(SAM, 1);
    await book(SAM, s, sam);
    await expect(
      t.as(LEAD, `select public.save_event_room($1, $2, 'Hall', null)`, [comp, hall])
    ).rejects.toThrow(/booked in this room/);
    // Removing the room takes its seats, and their bookings, with it.
    await t.as(LEAD, `select public.delete_event_room($1, $2)`, [comp, hall]);
    expect(await booked(s)).toBe(0);
  });
});

describe('Now and next (EV-58)', () => {
  it("today's sessions still to finish, for the big screen", async () => {
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    await session({ title: 'Over', starts_at: at(-9), ends_at: at(-6) });
    await session({ title: 'Now on', starts_at: at(-5), ends_at: at(5) });
    await session({ title: 'Up next', starts_at: at(6), ends_at: at(8) });
    // Only sessions that start on the venue's today count: just after the venue's midnight,
    // 'Now on' started yesterday (and just before it, 'Up next' starts tomorrow).
    const today = async (iso: string) =>
      (
        await one(
          t.owner<{ ok: boolean }>(`select public.venue_day($1) = public.venue_day(now()) as ok`, [
            iso
          ])
        )
      ).ok;
    const expected: string[] = [];
    if (await today(at(-5))) expected.push('Now on');
    if (await today(at(6))) expected.push('Up next');
    expect(expected.length).toBeGreaterThan(0);
    const v = await one(
      t.anon<{ v: { title: string }[] | null }>(`select public.event_now_next($1) as v`, [comp])
    );
    expect(v.v?.map((s) => s.title)).toEqual(expected);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_programme' and kind = 'club'`
    );
    const off = await one(t.anon<{ v: unknown }>(`select public.event_now_next($1) as v`, [comp]));
    expect(off.v).toBeNull();
  });
});
