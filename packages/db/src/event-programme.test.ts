// The programme and stream link blocks (migration 0294; event builder EV-58, EV-k2a): rooms and
// sessions changed only by the organiser while the module is on, a room never double-booked, the
// agenda for anyone who can see the event, and an https stream link.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Programme {
  can_edit: boolean;
  programme_on: boolean;
  stream_on: boolean;
  stream_url: string | null;
  rooms: { id: string; name: string; capacity: number | null }[];
  sessions: {
    title: string;
    room: string | null;
    capacity: number | null;
    speakers: string[];
  }[];
}
const programmeAs = async (who: string | null) => {
  const sql = `select public.event_programme($1) as p`;
  const rows = who
    ? await t.as<{ p: Programme | null }>(who, sql, [comp])
    : await t.anon<{ p: Programme | null }>(sql, [comp]);
  return rows[0]?.p ?? null;
};
const room = async (name: string, capacity: number | null = null) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_event_room($1, null, $2, $3) as id`, [
        comp,
        name,
        capacity
      ])
    )
  ).id;
const session = (p: Record<string, unknown>, who = LEAD) =>
  t.as<{ id: string }>(who, `select public.save_event_session($1, null, $2::jsonb) as id`, [
    comp,
    JSON.stringify(p)
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  ));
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
});

describe('the programme (EV-58)', () => {
  it('rooms and sessions by the organiser only; anyone who sees the event sees the agenda', async () => {
    await expect(
      t.as(STRANGER, `select public.save_event_room($1, null, 'Hall', null)`, [comp])
    ).rejects.toThrow(/organiser/);
    const hall = await room('Main hall', 120);
    await room('Lab 2');
    await expect(room('Main hall')).rejects.toThrow(/already/);
    await session({
      title: 'Opening',
      starts_at: '2027-03-06T08:00:00Z',
      ends_at: '2027-03-06T08:30:00Z',
      room: hall,
      speakers: ['Ms Dlamini', '  ', 'Team Rhino Rangers']
    });
    await session({
      title: 'Robot clinic',
      starts_at: '2027-03-06T09:00:00Z',
      ends_at: '2027-03-06T10:00:00Z',
      capacity: 20
    });
    // A room can't hold two sessions at once.
    await expect(
      session({
        title: 'Clash',
        starts_at: '2027-03-06T08:15:00Z',
        ends_at: '2027-03-06T08:45:00Z',
        room: hall
      })
    ).rejects.toThrow(/another session/);
    await expect(
      session({
        title: 'Back to front',
        starts_at: '2027-03-06T09:00:00Z',
        ends_at: '2027-03-06T08:00:00Z'
      })
    ).rejects.toThrow(/ends after/);
    await expect(
      session({
        title: 'Too many',
        starts_at: '2027-03-06T11:00:00Z',
        ends_at: '2027-03-06T12:00:00Z',
        speakers: ['Aa', 'Bb', 'Cc', 'Dd', 'Ee', 'Ff', 'Gg']
      })
    ).rejects.toThrow(/six speakers/);

    const p = await programmeAs(null);
    expect(p?.can_edit).toBe(false);
    expect(p?.rooms.map((r) => r.name)).toEqual(['Lab 2', 'Main hall']);
    expect(p?.sessions.map((s) => [s.title, s.room, s.capacity, s.speakers])).toEqual([
      ['Opening', 'Main hall', 120, ['Ms Dlamini', 'Team Rhino Rangers']],
      ['Robot clinic', null, 20, []]
    ]);
    expect((await programmeAs(LEAD))?.can_edit).toBe(true);
    const listed = await one(
      t.anon<{ ids: string[] }>(`select public.events_with_programme() as ids`)
    );
    expect(listed.ids).toEqual([comp]);

    // Removing a room keeps its sessions, with no room.
    await t.as(LEAD, `select public.delete_event_room($1, $2)`, [comp, hall]);
    expect((await programmeAs(null))?.sessions[0]?.room).toBeNull();
  });

  it('is hidden with its module off, and for events nobody may see', async () => {
    await room('Main hall');
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_programme' and kind = 'club'`
    );
    await expect(room('Lab 2')).rejects.toThrow(/switched off/);
    const p = await programmeAs(null);
    expect(p?.programme_on).toBe(false);
    expect(p?.rooms).toEqual([]);
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    expect(await programmeAs(STRANGER)).toBeNull();
  });
});

describe('the stream link (EV-58)', () => {
  it('takes an https address from the organiser, audited, and shows it', async () => {
    await expect(
      t.as(STRANGER, `select public.set_event_stream($1, 'https://stream.example.org/live')`, [
        comp
      ])
    ).rejects.toThrow(/organiser/);
    await expect(
      t.as(LEAD, `select public.set_event_stream($1, 'http://stream.example.org/live')`, [comp])
    ).rejects.toThrow(/https/);
    await expect(
      t.as(LEAD, `select public.set_event_stream($1, 'javascript:alert(1)')`, [comp])
    ).rejects.toThrow(/https/);
    await t.as(LEAD, `select public.set_event_stream($1, 'https://stream.example.org/live')`, [
      comp
    ]);
    expect((await programmeAs(null))?.stream_url).toBe('https://stream.example.org/live');
    await t.as(LEAD, `select public.set_event_stream($1, null)`, [comp]);
    expect((await programmeAs(null))?.stream_url).toBeNull();
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'events.stream_set'`
    );
    expect(audit).toHaveLength(2);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_stream' and kind = 'club'`
    );
    await expect(
      t.as(LEAD, `select public.set_event_stream($1, 'https://stream.example.org/live')`, [comp])
    ).rejects.toThrow(/switched off/);
  });
});

describe('slots in one go (EV-93, EV-SF-g2b; migration 0456)', () => {
  const slots = (p: Record<string, unknown>, who = LEAD) =>
    t.as<{ n: number }>(who, `select public.make_event_slots($1, $2::jsonb) as n`, [
      comp,
      JSON.stringify(p)
    ]);

  it('makes back-to-back interview slots with a seat each, and the public viewing', async () => {
    const hall = await room('Judging hall');
    await expect(
      slots(
        { title: 'Interview', starts_at: '2027-03-06T07:00:00Z', ends_at: '2027-03-06T08:00:00Z' },
        STRANGER
      )
    ).rejects.toThrow(/organiser/);
    const [made] = await slots({
      title: 'Interview',
      starts_at: '2027-03-06T07:00:00Z',
      ends_at: '2027-03-06T07:55:00Z',
      minutes: 10,
      seats: 1,
      room: hall,
      viewing: {
        title: 'Public viewing',
        starts_at: '2027-03-06T10:00:00Z',
        ends_at: '2027-03-06T12:00:00Z'
      }
    });
    // 07:00 to 07:55 holds five 10-minute slots; the viewing is the sixth session.
    expect(made?.n).toBe(6);
    const p = await programmeAs(null);
    expect(p?.sessions.map((s) => [s.title, s.room, s.capacity])).toEqual([
      ['Interview 1', 'Judging hall', 1],
      ['Interview 2', 'Judging hall', 1],
      ['Interview 3', 'Judging hall', 1],
      ['Interview 4', 'Judging hall', 1],
      ['Interview 5', 'Judging hall', 1],
      ['Public viewing', null, null]
    ]);
  });

  it('leaves a gap when asked, and makes none when any slot clashes or is out of bounds', async () => {
    const hall = await room('Judging hall');
    const [gapped] = await slots({
      title: 'Talk',
      starts_at: '2027-03-06T07:00:00Z',
      ends_at: '2027-03-06T08:00:00Z',
      minutes: 15,
      gap: 5
    });
    expect(gapped?.n).toBe(3);
    await session({
      title: 'Lunch',
      starts_at: '2027-03-06T09:25:00Z',
      ends_at: '2027-03-06T09:35:00Z',
      room: hall
    });
    await expect(
      slots({
        title: 'Interview',
        starts_at: '2027-03-06T09:00:00Z',
        ends_at: '2027-03-06T10:00:00Z',
        room: hall
      })
    ).rejects.toThrow(/another session/);
    expect((await programmeAs(null))?.sessions.map((s) => s.title)).toEqual([
      'Talk 1',
      'Talk 2',
      'Talk 3',
      'Lunch'
    ]);
    const base = { title: 'Interview', starts_at: '2027-03-06T09:00:00Z' };
    await expect(slots({ ...base, ends_at: '2027-03-06T09:05:00Z' })).rejects.toThrow(/no slot/);
    await expect(slots({ ...base, ends_at: '2027-03-06T10:00:00Z', minutes: 2 })).rejects.toThrow(
      /5 to 60/
    );
    await expect(slots({ ...base, ends_at: '2027-03-06T21:00:00Z', minutes: 5 })).rejects.toThrow(
      /at most 60/
    );
    await expect(slots({ ...base, ends_at: '2027-03-06T08:00:00Z' })).rejects.toThrow(/end after/);
    await expect(slots({ ...base, title: 'X', ends_at: '2027-03-06T10:00:00Z' })).rejects.toThrow(
      /2 to 90/
    );
  });
});
