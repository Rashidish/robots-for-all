// The Follow ticket (migration 0388; event builder EV-71, EV-FO-b3c): per event, following is free
// or needs a Follow ticket. Its holders (by account or the email they bought it with) and the
// organiser see the announcements and follow teams; a Follow ticket's pass is never for entry.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const FAN = '00000000-0000-4000-8000-000000000021';
const OTHER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;
let team: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

interface Info {
  ticket: boolean;
  may_follow: boolean;
  announcements: { body: string }[];
}
const info = async (who: string | null) => {
  const sql = `select public.event_follow($1) as i`;
  const rows = who
    ? await t.as<{ i: Info }>(who, sql, [comp])
    : await t.anon<{ i: Info }>(sql, [comp]);
  const row = rows[0];
  if (!row) throw new Error('no row');
  return row.i;
};
const saveType = async (p: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_ticket_type($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
const order = async (type: string, email: string) =>
  (
    await one(
      t.service<{ o: { reference: string; status: string } }>(
        `select public.ticket_order_create($1::jsonb) as o`,
        [
          JSON.stringify({
            adult: true,
            name: 'Sam Buyer',
            email,
            type,
            seats: 1,
            method: 'free'
          })
        ]
      )
    )
  ).o;
const access = (on: boolean, who = LEAD) =>
  t.as(who, `select public.set_event_follow_access($1, $2)`, [comp, on]);
const followTeam = (who: string) =>
  t.as(who, `select public.follow_event_team($1, $2, true)`, [comp, team]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [FAN]: 'fan@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, FAN, OTHER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key = 'guest_teams'`
  );
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('organiser', 'Robot League SA', 'Gauteng', now(), 'official_email') returning id`
    )
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: team } = await one(
    t.owner<{ id: string }>(
      `insert into public.competition_teams (competition_id, class_id, name, created_by, walk_in)
       values ($1, null, 'Rhino Rangers', $2, true) returning id`,
      [comp, LEAD]
    )
  ));
  await t.as(LEAD, `select public.post_event_announcement($1, 'Lunch until 13:00')`, [comp]);
});

describe('the Follow ticket (EV-FO-b3c)', () => {
  it('is free by default: everyone who can see the event follows it', async () => {
    expect(await info(null)).toMatchObject({ ticket: false, may_follow: true });
    expect((await info(FAN)).announcements.map((a) => a.body)).toEqual(['Lunch until 13:00']);
    await followTeam(FAN);
  });

  it('needs a Follow ticket on sale before the organiser asks for one', async () => {
    await expect(access(true)).rejects.toThrow(/Follow ticket that is on sale first/);
    const type = await saveType({ name: 'Follow from home', kind: 'free', capacity: 500 });
    await expect(t.as(OTHER, `select public.set_follow_ticket($1, true)`, [type])).rejects.toThrow(
      /only the organiser/
    );
    await t.as(LEAD, `select public.set_follow_ticket($1, true)`, [type]);
    await expect(access(true, OTHER)).rejects.toThrow(/only the organiser/);
    await access(true);
    // The event's only Follow ticket can't stop being one while following needs it.
    await expect(t.as(LEAD, `select public.set_follow_ticket($1, false)`, [type])).rejects.toThrow(
      /make following free first/
    );
    const setup = await one(
      t.as<{ s: { follow_on: boolean; follow_ticket: boolean; types: { follow: boolean }[] } }>(
        LEAD,
        `select public.event_ticket_setup($1) as s`,
        [comp]
      )
    );
    expect(setup.s).toMatchObject({ follow_on: true, follow_ticket: true });
    expect(setup.s.types[0]?.follow).toBe(true);
  });

  it('lets ticket holders and the organiser follow; others see no announcements', async () => {
    const type = await saveType({ name: 'Follow from home', kind: 'free', capacity: 500 });
    await t.as(LEAD, `select public.set_follow_ticket($1, true)`, [type]);
    await access(true);

    expect(await info(null)).toMatchObject({ ticket: true, may_follow: false, announcements: [] });
    expect(await info(FAN)).toMatchObject({ may_follow: false, announcements: [] });
    await expect(followTeam(FAN)).rejects.toThrow(/needs a Follow ticket/);
    expect(await info(LEAD)).toMatchObject({ may_follow: true });

    // Bought signed out with the fan's email address: theirs once they sign in.
    const o = await order(type, 'Fan@Example.org');
    expect(o.status).toBe('paid');
    expect((await info(FAN)).announcements.map((a) => a.body)).toEqual(['Lunch until 13:00']);
    await followTeam(FAN);
    expect(await info(OTHER)).toMatchObject({ may_follow: false });

    // A Follow ticket's pass is not for the venue.
    const { pass } = await one(
      t.owner<{ pass: string }>(
        `select k.pass_id as pass from public.tickets k
           join public.ticket_orders o on o.id = k.order_id where o.reference = $1`,
        [o.reference]
      )
    );
    await expect(
      t.owner(
        `insert into public.event_pass_scans (pass_id, competition_id, day, at, direction, method)
         values ($1, $2, current_date, now(), 'in', 'scan')`,
        [pass, comp]
      )
    ).rejects.toThrow(/following from home, not entry/);

    // Back to free following: everyone again.
    await access(false);
    expect(await info(OTHER)).toMatchObject({ ticket: false, may_follow: true });
  });

  it('keeps a ticket type with orders as it is', async () => {
    const type = await saveType({ name: 'Visitor', kind: 'free', capacity: 50 });
    await order(type, 'sam@example.org');
    await expect(t.as(LEAD, `select public.set_follow_ticket($1, true)`, [type])).rejects.toThrow(
      /keeps what it is for/
    );
  });
});
