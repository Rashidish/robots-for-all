// Build together rooms (migration 0120, build together spec BT-A): who may join which room,
// the switches, invitations, and what is kept when a room closes.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OWNER = '00000000-0000-4000-8000-000000000031';
const NOTICE = '1.0';
let t: TestDb;
let org: string;
let otherOrg: string;
let cls: string;
let otherCls: string;
let thandi: string;
let sipho: string;
let stranger: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  params: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
interface Joined {
  room: string;
  id: string;
  kind: string;
  name: string;
  guardian_of: string[];
  max_people: number;
  max_learners: number;
  max_minutes: number;
}
const join = async (who: string, kind: string, circle: string, room: string | null = null) =>
  (
    await one(
      asLearner<{ j: Joined }>(who, `select public.room_join($1, $2, $3) as j`, [
        kind,
        circle,
        room
      ])
    )
  ).j;
const joinAdult = async (who: string, kind: string, circle: string, room: string | null = null) =>
  (
    await one(
      t.as<{ j: Joined }>(who, `select public.room_join($1, $2, $3) as j`, [kind, circle, room])
    )
  ).j;

async function enrol(token: string, nickname: string) {
  const { id } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, $2, 5, 'robot', 'en', $3, 'female') as id`,
      [token, nickname, NOTICE]
    )
  );
  return id;
}

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OWNER]: 'owner@example.org'
  });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  ));
  ({ id: otherOrg } = await one(
    t.as<{ id: string }>(
      OTHER_TEACHER,
      `select public.register_organisation('school', 'Other Primary', 'Gauteng', '700123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  ));
  ({ id: otherCls } = await one(
    t.as<{ id: string }>(
      OTHER_TEACHER,
      `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`,
      [otherOrg]
    )
  ));
  const token = async (c: string, who: string) =>
    (
      await one(
        t.as<{ enrol_token: string }>(who, `select enrol_token from public.classes where id = $1`, [
          c
        ])
      )
    ).enrol_token;
  thandi = await enrol(await token(cls, TEACHER), 'Thandi');
  sipho = await enrol(await token(cls, TEACHER), 'Sipho');
  stranger = await enrol(await token(otherCls, OTHER_TEACHER), 'Zola');
  for (const [c, l] of [
    [cls, thandi],
    [cls, sipho],
    [otherCls, stranger]
  ]) {
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [c, l]
    );
  }
  await t.as(OWNER, `select public.set_build_together(true)`);
  // BT-23 (0375): each class's teacher switches Build together on for it.
  await t.as(TEACHER, `select public.set_build_together_off('class', $1, false)`, [cls]);
  await t.as(OTHER_TEACHER, `select public.set_build_together_off('class', $1, false)`, [otherCls]);
});

describe('Build together rooms (migration 0120)', () => {
  it('says how many people and learners the room holds: the class may set fewer (MOD-f3b)', async () => {
    const first = await join(thandi, 'class', cls);
    expect([first.max_people, first.max_learners]).toEqual([5, 4]);
    await t.as(
      TEACHER,
      `select public.set_module_limit('build_together.people_per_room', 'unit', null, $1, 'class', $2, 3, 'Small groups in Grade 5')`,
      [org, cls]
    );
    await expect(
      t.as(
        TEACHER,
        `select public.set_module_limit('build_together.learners_per_room', 'unit', null, $1, 'class', $2, 9, 'More than the most')`,
        [org, cls]
      )
    ).rejects.toThrow();
    const again = await join(sipho, 'class', cls);
    expect([again.max_people, again.max_learners]).toEqual([3, 4]);
  });

  it('says how long the room stays open: the class may set it shorter, not under 15 minutes (MOD-g4a)', async () => {
    expect((await join(thandi, 'class', cls)).max_minutes).toBe(120);
    await expect(
      t.as(
        TEACHER,
        `select public.set_module_limit('build_together.room_minutes', 'unit', null, $1, 'class', $2, 10, 'Too short')`,
        [org, cls]
      )
    ).rejects.toThrow();
    await t.as(
      TEACHER,
      `select public.set_module_limit('build_together.room_minutes', 'unit', null, $1, 'class', $2, 40, 'One lesson')`,
      [org, cls]
    );
    expect((await join(sipho, 'class', cls)).max_minutes).toBe(40);
  });

  it('opens no more rooms than the organisation may have at once; joining is never refused (MOD-g4bc)', async () => {
    const limit = (level: string, value: number, o: string | null) =>
      t.as(
        OWNER,
        `select public.set_module_limit('build_together.rooms_at_once', $1, null, $2, null, null, $3, 'Testing rooms at once')`,
        [level, o, value]
      );
    // The default takes as many rooms as before.
    const first = await join(thandi, 'class', cls);
    await join(sipho, 'class', cls);
    await limit('organisation', 2, org);
    await expect(join(thandi, 'class', cls)).rejects.toThrow(/the most it may have at once/);
    // Joining a room already open still works, and another school isn't touched.
    await expect(joinAdult(TEACHER, 'class', cls, first.room)).resolves.toMatchObject({
      room: first.room
    });
    await expect(join(stranger, 'class', otherCls)).resolves.toMatchObject({ kind: 'learner' });
    // A closed room frees its place; a room left open past 2 hours isn't counted.
    await t.owner(`select public.room_closed($1, 2, 10, 0)`, [first.room]);
    const third = await join(thandi, 'class', cls);
    await t.owner(
      `update public.room_log set opened_at = now() - interval '3 hours' where id = $1`,
      [third.room]
    );
    await expect(join(sipho, 'class', cls)).resolves.toMatchObject({ kind: 'learner' });
    // Out of bounds is refused; the platform's value applies to every organisation.
    await expect(limit('organisation', 0, org)).rejects.toThrow();
    await limit('platform', 1, null);
    await expect(join(stranger, 'class', otherCls)).rejects.toThrow(/at once/);
    const open = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.room_log where closed_at is null`
    );
    expect(open[0]?.n).toBe(4);
  });

  it('starts switched off for the platform; only an owner switches it, audited', async () => {
    await t.as(OWNER, `select public.set_build_together(false)`);
    await expect(join(thandi, 'class', cls)).rejects.toThrow(/switched off/);
    await expect(t.as(TEACHER, `select public.set_build_together(true)`)).rejects.toThrow(
      /only an owner/
    );
    await t.as(OWNER, `select public.set_build_together(true)`);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'rooms.switch'`
    );
    expect(audit.length).toBeGreaterThanOrEqual(2);
    await expect(join(thandi, 'class', cls)).resolves.toMatchObject({ kind: 'learner' });
  });

  it('a learner opens a room in their class and a classmate joins; nobody else can', async () => {
    const opened = await join(thandi, 'class', cls);
    expect(opened).toMatchObject({ id: thandi, kind: 'learner', name: 'Thandi' });
    const joined = await join(sipho, 'class', cls, opened.room);
    expect(joined.room).toBe(opened.room);
    // Someone from another school, even holding the room's id (a copied QR code), is refused.
    await expect(join(stranger, 'class', cls, opened.room)).rejects.toThrow(/not in this group/);
    // A room can't be joined through another circle.
    await expect(join(stranger, 'class', otherCls, opened.room)).rejects.toThrow(/closed/);
    // The class's teacher can join; a teacher from elsewhere can't.
    const teacher = await joinAdult(TEACHER, 'class', cls, opened.room);
    expect(teacher).toMatchObject({ kind: 'adult', guardian_of: [] });
    await expect(joinAdult(OTHER_TEACHER, 'class', cls, opened.room)).rejects.toThrow(
      /not in this group/
    );
  });

  it('a parent who is a guardian in the circle is told whose guardian they are', async () => {
    await t.owner(`insert into public.class_staff (class_id, user_id) values ($1, $2)`, [
      cls,
      PARENT
    ]);
    const parent = await joinAdult(PARENT, 'class', cls);
    expect(parent.guardian_of.sort()).toEqual([sipho, thandi].sort());
  });

  it('teams: only the team and its class staff; staff rooms: adults of one organisation only', async () => {
    const { id: comp } = await one(
      t.owner<{ id: string }>(
        `insert into public.competitions (organisation_id, name, format, world_id, brackets,
           opens_at, closes_at, team_min, team_max, invite_code)
         values ($1, 'Maze Cup', 'sim_challenge', 'simple-maze', array['4-6'], now(),
           now() + interval '7 days', 1, 3, 'BCDFGHJK') returning id`,
        [org]
      )
    );
    const { id: team } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_teams (competition_id, class_id, name) values ($1, $2, 'Rhinos')
         returning id`,
        [comp, cls]
      )
    );
    await t.owner(
      `insert into public.competition_team_members (team_id, competition_id, learner_id) values ($1, $2, $3)`,
      [team, comp, thandi]
    );
    const room = await join(thandi, 'team', team);
    await expect(join(sipho, 'team', team, room.room)).rejects.toThrow(/not in this group/);
    await expect(joinAdult(TEACHER, 'team', team, room.room)).resolves.toMatchObject({
      kind: 'adult'
    });

    await expect(join(thandi, 'staff', org)).rejects.toThrow(/staff rooms are for adults/);
    await expect(joinAdult(TEACHER, 'staff', org)).resolves.toMatchObject({ kind: 'adult' });
    await expect(joinAdult(OTHER_TEACHER, 'staff', org)).rejects.toThrow(/not in this group/);
  });

  it('the organisation, class and parent switches turn it off at once', async () => {
    await t.as(TEACHER, `select public.set_build_together_off('class', $1, true)`, [cls]);
    await expect(join(thandi, 'class', cls)).rejects.toThrow(/switched off for this group/);
    await t.as(TEACHER, `select public.set_build_together_off('class', $1, false)`, [cls]);

    await expect(
      t.as(OTHER_TEACHER, `select public.set_build_together_off('class', $1, true)`, [cls])
    ).rejects.toThrow(/only the class/);

    await t.as(PARENT, `select public.set_build_together_off('learner', $1, true)`, [thandi]);
    await expect(join(thandi, 'class', cls)).rejects.toThrow(/switched off for you/);
    await expect(join(sipho, 'class', cls)).resolves.toMatchObject({ name: 'Sipho' });
    await expect(
      t.as(TEACHER, `select public.set_build_together_off('learner', $1, true)`, [sipho])
    ).rejects.toThrow(/parent or guardian/);

    await t.as(TEACHER, `select public.set_build_together_off('organisation', $1, true)`, [org]);
    await expect(join(sipho, 'class', cls)).rejects.toThrow(/switched off for this group/);
  });

  it('invitations stay in the circle; invited people and teachers see the open room', async () => {
    const room = await join(thandi, 'class', cls);
    await expect(
      asLearner(thandi, `select public.room_invite($1, $2::uuid[], '{}')`, [room.room, [stranger]])
    ).rejects.toThrow(/same group/);
    await asLearner(thandi, `select public.room_invite($1, $2::uuid[], '{}')`, [
      room.room,
      [sipho]
    ]);
    expect(await asLearner(sipho, `select opened_by, invited from public.my_rooms()`)).toEqual([
      { opened_by: 'Thandi', invited: true }
    ]);
    expect(await asLearner(stranger, `select * from public.my_rooms()`)).toEqual([]);
    expect(await t.as(TEACHER, `select opened_by, invited from public.my_rooms()`)).toEqual([
      { opened_by: 'Thandi', invited: false }
    ]);
  });

  it('closing keeps counts and times only; the opener and invitations are forgotten', async () => {
    const room = await join(thandi, 'class', cls);
    await asLearner(thandi, `select public.room_invite($1, $2::uuid[], '{}')`, [
      room.room,
      [sipho]
    ]);
    await expect(
      asLearner(thandi, `select public.room_closed($1, 2, 30, 0)`, [room.room])
    ).rejects.toThrow();
    await t.service(`select public.room_closed($1, 2, 30, 1)`, [room.room]);
    const [log] = await t.owner(
      `select peak_members, member_minutes, reports, opened_by_learner, opened_by_user,
              closed_at is not null as closed from public.room_log where id = $1`,
      [room.room]
    );
    expect(log).toEqual({
      peak_members: 2,
      member_minutes: 30,
      reports: 1,
      opened_by_learner: null,
      opened_by_user: null,
      closed: true
    });
    expect(await t.owner(`select * from public.room_invites`)).toEqual([]);
    await expect(join(sipho, 'class', cls, room.room)).rejects.toThrow(/closed/);
  });

  it('rooms left open past two hours are closed by the daily job', async () => {
    const room = await join(thandi, 'class', cls);
    await t.owner(
      `update public.room_log set opened_at = now() - interval '3 hours' where id = $1`,
      [room.room]
    );
    expect(await t.service(`select public.close_stale_rooms() as n`)).toEqual([{ n: 1 }]);
    expect(await t.as(TEACHER, `select * from public.my_rooms()`)).toEqual([]);
  });

  it('lists the circles a person can build in, and who to invite: nicknames and first names', async () => {
    expect(await asLearner(thandi, `select kind, name from public.room_circles()`)).toEqual([
      { kind: 'class', name: 'Grade 5' }
    ]);
    expect(await t.as(TEACHER, `select kind, name from public.room_circles()`)).toEqual([
      { kind: 'class', name: 'Grade 5' },
      { kind: 'staff', name: 'Sizwe Primary' }
    ]);
    const members = await asLearner(
      thandi,
      `select kind, name from public.room_circle_members('class', $1)`,
      [cls]
    );
    expect(members).toContainEqual({ kind: 'learner', name: 'Sipho' });
    expect(members).not.toContainEqual({ kind: 'learner', name: 'Thandi' });
    expect(members).not.toContainEqual({ kind: 'learner', name: 'Zola' });
    expect(members.filter((m) => m['kind'] === 'adult').length).toBeGreaterThan(0);
    await expect(
      asLearner(stranger, `select * from public.room_circle_members('class', $1)`, [cls])
    ).rejects.toThrow(/not in this group/);

    // A learner switched off isn't offered; a class switched off isn't listed; nor anything when
    // Build together is off.
    await t.owner(`update public.learners set build_together_off = true where id = $1`, [sipho]);
    expect(
      await asLearner(thandi, `select name from public.room_circle_members('class', $1)`, [cls])
    ).not.toContainEqual({ name: 'Sipho' });
    await t.owner(`update public.classes set build_together_off = true where id = $1`, [cls]);
    expect(await asLearner(thandi, `select * from public.room_circles()`)).toEqual([]);
    await t.as(OWNER, `select public.set_build_together(false)`);
    expect(await t.as(TEACHER, `select * from public.room_circles()`)).toEqual([]);
  });

  it('a teacher sees the class’s open rooms; the rooms service checks the switches (0122)', async () => {
    const room = await join(thandi, 'class', cls);
    expect(
      await t.as(TEACHER, `select circle_kind, opened_by from public.class_rooms($1)`, [cls])
    ).toEqual([{ circle_kind: 'class', opened_by: 'Thandi' }]);
    await expect(
      t.as(OTHER_TEACHER, `select * from public.class_rooms($1)`, [cls])
    ).rejects.toThrow(/only the class's teacher/);
    await expect(asLearner(thandi, `select * from public.class_rooms($1)`, [cls])).rejects.toThrow(
      /only the class's teacher/
    );

    const check = async () =>
      (
        await one(
          t.service<{ c: { open: boolean; off: string[] } }>(
            `select public.room_check($1, $2) as c`,
            [room.room, [thandi, sipho]]
          )
        )
      ).c;
    expect(await check()).toEqual({ open: true, off: [] });
    // Only the service may ask.
    await expect(
      t.as(TEACHER, `select public.room_check($1, $2)`, [room.room, [thandi]])
    ).rejects.toThrow();

    // A parent switches their child off: only that child leaves the room.
    expect(
      await t.as(PARENT, `select build_together_off from public.learners where id = $1`, [sipho])
    ).toEqual([{ build_together_off: false }]);
    await t.as(PARENT, `select public.set_build_together_off('learner', $1, true)`, [sipho]);
    expect(await check()).toEqual({ open: true, off: [sipho] });

    // The class, the organisation or the platform switched off closes the whole room.
    await t.as(TEACHER, `select public.set_build_together_off('class', $1, true)`, [cls]);
    expect((await check()).open).toBe(false);
    await t.as(TEACHER, `select public.set_build_together_off('class', $1, false)`, [cls]);
    await t.as(TEACHER, `select public.set_build_together_off('organisation', $1, true)`, [org]);
    expect((await check()).open).toBe(false);
    await t.as(TEACHER, `select public.set_build_together_off('organisation', $1, false)`, [org]);
    expect((await check()).open).toBe(true);
    await t.as(OWNER, `select public.set_build_together(false)`);
    expect((await check()).open).toBe(false);
  });

  it('the back office monitors rooms, switches an organisation, and counts rooms for impact (0123)', async () => {
    const room = await join(thandi, 'class', cls);
    await expect(t.as(TEACHER, `select public.rooms_monitor()`)).rejects.toThrow(/only owners/);
    const monitor = async () =>
      (await one(t.as<{ m: Record<string, unknown> }>(OWNER, `select public.rooms_monitor() as m`)))
        .m;
    expect(await monitor()).toMatchObject({
      on: true,
      open_now: { class: 1 },
      week: { rooms: 1, reports: 0 },
      organisations_off: []
    });

    // An owner finds the school by name and switches it off: audited, and listed as off.
    await expect(
      t.as(TEACHER, `select * from public.rooms_find_organisations('Sizwe')`)
    ).rejects.toThrow(/only an owner/);
    expect(
      await t.as(
        OWNER,
        `select name, build_together_off from public.rooms_find_organisations('sizwe')`
      )
    ).toEqual([{ name: 'Sizwe Primary', build_together_off: false }]);
    expect(await t.as(OWNER, `select * from public.rooms_find_organisations('%')`)).toEqual([]);
    await expect(
      t.as(TEACHER, `select public.admin_set_org_build_together($1, true)`, [org])
    ).rejects.toThrow(/only an owner/);
    await t.as(OWNER, `select public.admin_set_org_build_together($1, true)`, [org]);
    expect((await monitor())['organisations_off']).toEqual([{ id: org, name: 'Sizwe Primary' }]);
    expect(
      await t.owner(`select action, target from public.audit_log where action = 'rooms.org_switch'`)
    ).toEqual([{ action: 'rooms.org_switch', target: org }]);
    await expect(join(sipho, 'class', cls)).rejects.toThrow(/switched off for this group/);

    // Closed rooms are counted by circle type: rooms, members, minutes.
    await t.service(`select public.room_closed($1, 2, 30, 0)`, [room.room]);
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select measure, kind, value::int from public.stats_daily where measure like 'together_%' order by measure`
      )
    ).toEqual([
      { measure: 'together_members', kind: 'class', value: 2 },
      { measure: 'together_minutes', kind: 'class', value: 30 },
      { measure: 'together_rooms', kind: 'class', value: 1 },
      { measure: 'together_voice_minutes', kind: 'class', value: 0 }
    ]);
  });
});

describe('Build together as a module (migration 0180, modules MOD-14 to MOD-16)', () => {
  const setting = (state: string) =>
    t.as(OWNER, `select public.set_module_org_setting($1, 'build_together', $2, $3)`, [
      org,
      state,
      'Not in this school’s package'
    ]);

  it('switched off for an organisation: no circles, no new rooms, open rooms end; others carry on', async () => {
    const opened = await join(thandi, 'class', cls);
    await setting('off');
    await expect(join(sipho, 'class', cls, opened.room)).rejects.toThrow(/not switched on/);
    await expect(join(thandi, 'class', cls)).rejects.toThrow(/not switched on/);
    expect(await asLearner(thandi, `select * from public.room_circles()`)).toEqual([]);
    expect(await t.as(TEACHER, `select * from public.my_rooms()`)).toEqual([]);
    const check = await one(
      t.owner<{ c: { open: boolean } }>(`select public.room_check($1, '{}') as c`, [opened.room])
    );
    expect(check.c.open).toBe(false);
    // Nothing is deleted (MOD-15): the room's log is still there.
    expect(
      await t.owner(`select id from public.room_log where id = $1`, [opened.room])
    ).toHaveLength(1);
    // Another school is not affected.
    await expect(join(stranger, 'class', otherCls)).resolves.toMatchObject({ kind: 'learner' });
    // Back on: carries on as before.
    await setting('default');
    await expect(join(thandi, 'class', cls)).resolves.toMatchObject({ kind: 'learner' });
  });

  it('my_modules tells each person what is off for their organisations, and why', async () => {
    expect(
      await asLearner(thandi, `select * from public.my_modules() where module = 'build_together'`)
    ).toEqual([]);
    await setting('off');
    const learner = await asLearner<{ organisation: string; stopped_by: string }>(
      thandi,
      `select organisation, stopped_by from public.my_modules() where module = 'build_together'`
    );
    expect(learner).toEqual([{ organisation: 'Sizwe Primary', stopped_by: 'organisation' }]);
    const teacher = await t.as<{ organisation: string }>(
      TEACHER,
      `select organisation from public.my_modules() where module = 'build_together'`
    );
    expect(teacher).toEqual([{ organisation: 'Sizwe Primary' }]);
    // The parent sees it through their children's class; the other school's people don't.
    expect(
      await t.as(PARENT, `select 1 from public.my_modules() where module = 'build_together'`)
    ).toHaveLength(1);
    expect(
      await asLearner(stranger, `select 1 from public.my_modules() where module = 'build_together'`)
    ).toEqual([]);
    // A module the platform switched off shows for everyone, as 'platform'.
    await t.as(
      OWNER,
      `select public.set_module_switch('seasons', false, 'Seasons paused for now')`
    );
    const seasons = await asLearner<{ organisation: string | null; stopped_by: string }>(
      stranger,
      `select organisation, stopped_by from public.my_modules() where module = 'seasons'`
    );
    expect(seasons).toEqual([
      { organisation: null, stopped_by: 'platform' },
      { organisation: 'Other Primary', stopped_by: 'platform' }
    ]);
  });
});
