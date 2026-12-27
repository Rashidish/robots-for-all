// Live help sessions, the session service's database (LS-2a, migration 0236; spec §4, §8):
// behind the live_sessions legal switch and module; class staff or a verified coach host; learners
// in the audience wait to be admitted; observers are parents and class staff; removed learners
// stay out; a locked session takes no new learners; identities, never names.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const COACH = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let cls: string;
let org: string;
let thandi: string;
let sipho: string;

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

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [COACH]: 'coach@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [TEACHER, COACH, PARENT, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  const enrol = async (name: string) =>
    (
      await one(
        t.as<{ id: string }>(
          PARENT,
          `select public.enrol_child($1, $2, 5, 'rocket', 'en', '1.1', 'female') as id`,
          [enrol_token, name]
        )
      )
    ).id;
  thandi = await enrol('Thandi R');
  sipho = await enrol('Sipho M');
});

const switchOn = async () => {
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('live_sessions', $1)`, [
    'Coaches signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('live_sessions', true)`);
  await t.owner(
    `insert into public.module_org_settings (organisation_id, module, is_on, reason)
     values ($1, 'live_sessions', true, 'Pilot school for live help')`,
    [org]
  );
};
const schedule = (who: string, audience = 'class', starts = 'now()') =>
  t.as<{ id: string }>(
    who,
    `select public.live_schedule('Gears help', '{p1-gear-01}', 5, ${starts}, 45, 30, $1, $2, $3,
       true, true) as id`,
    [audience, audience === 'class' ? cls : null, audience === 'organisation' ? org : null]
  );

describe('live sessions (LS-2a)', () => {
  it('stays shut until the legal switch and the module are on', async () => {
    await expect(schedule(TEACHER)).rejects.toThrow(/not on/);
    await switchOn();
    const { id } = await one(schedule(TEACHER));
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await t.as(ROOT, `select public.set_legal_switch('live_sessions', false)`);
    await expect(asLearner(thandi, `select * from public.live_join($1)`, [id])).rejects.toThrow(
      /not on/
    );
  });

  it('lets class staff or a verified coach host, and nobody else', async () => {
    await switchOn();
    await expect(schedule(STRANGER)).rejects.toThrow(/can't host/);
    await expect(schedule(COACH, 'public')).rejects.toThrow(/can't host|not on/);
    await t.owner(`insert into public.live_coaches (user_id, verified_at) values ($1, now())`, [
      COACH
    ]);
    expect(await schedule(COACH, 'class')).toHaveLength(1);
    await t.owner(`update public.live_coaches set revoked_at = now() where user_id = $1`, [COACH]);
    await expect(schedule(COACH, 'class')).rejects.toThrow(/can't host/);
  });

  it('runs the waiting room, removal, lock and end, and logs identities only', async () => {
    await switchOn();
    const { id } = await one(schedule(TEACHER));
    const coach = await one(
      t.as<{ role: string; status: string; room: string }>(
        TEACHER,
        `select * from public.live_join($1)`,
        [id]
      )
    );
    expect(coach).toMatchObject({ role: 'coach', status: 'admitted' });
    expect(coach.room).toMatch(/^[0-9a-f]{32}$/);

    const me = await one(
      asLearner<{ identity: string; role: string; status: string; name: string }>(
        thandi,
        `select * from public.live_join($1)`,
        [id]
      )
    );
    expect(me).toMatchObject({ role: 'learner', status: 'waiting', name: 'Thandi R' });
    expect(me.identity).toMatch(/^[0-9a-f]{18}$/);
    expect(await asLearner(thandi, `select public.live_my_status($1) as s`, [id])).toEqual([
      { s: 'waiting' }
    ]);
    expect(await t.as(TEACHER, `select public.live_admit($1, null) as n`, [id])).toEqual([
      { n: 1 }
    ]);
    expect(await asLearner(thandi, `select public.live_my_status($1) as s`, [id])).toEqual([
      { s: 'admitted' }
    ]);
    const people = await t.as<{ name: string; role: string }>(
      TEACHER,
      `select name, role from public.live_people_in($1)`,
      [id]
    );
    expect(people.map((p) => p.name)).toContain('Thandi R');

    expect(
      await t.as(TEACHER, `select public.live_remove($1, $2) as room`, [id, me.identity])
    ).toEqual([{ room: coach.room }]);
    await expect(asLearner(thandi, `select * from public.live_join($1)`, [id])).rejects.toThrow(
      /removed/
    );
    await t.as(TEACHER, `select public.live_control($1, 'lock')`, [id]);
    await expect(asLearner(sipho, `select * from public.live_join($1)`, [id])).rejects.toThrow(
      /locked/
    );
    await expect(t.as(STRANGER, `select public.live_control($1, 'unlock')`, [id])).rejects.toThrow(
      /Not your session/
    );
    await t.as(TEACHER, `select public.live_control($1, 'end')`, [id]);
    await expect(asLearner(sipho, `select * from public.live_join($1)`, [id])).rejects.toThrow(
      /isn't open/
    );
    const log = await t.owner<{ action: string; actor: string | null; target: string | null }>(
      `select action, actor, target from public.live_log where session_id = $1 order by id`,
      [id]
    );
    expect(log.map((l) => l.action)).toEqual([
      'scheduled',
      'joined',
      'joined',
      'admitted',
      'removed',
      'locked',
      'ended'
    ]);
    expect(JSON.stringify(log)).not.toMatch(/Thandi|Sipho/);
  });

  it('lets parents and class staff observe, and keeps strangers and other classes out', async () => {
    await switchOn();
    const { id } = await one(schedule(TEACHER));
    expect(
      await t.as<{ role: string }>(PARENT, `select role from public.live_join($1)`, [id])
    ).toEqual([{ role: 'observer' }]);
    await expect(t.as(STRANGER, `select * from public.live_join($1)`, [id])).rejects.toThrow(
      /isn't for you/
    );
    expect(
      await t.as<{ title: string; my_role: string }>(
        PARENT,
        `select title, my_role from public.live_my_sessions()`
      )
    ).toEqual([{ title: 'Gears help', my_role: 'observer' }]);
    expect(
      await asLearner<{ my_role: string }>(thandi, `select my_role from public.live_my_sessions()`)
    ).toEqual([{ my_role: 'learner' }]);
    expect(await t.as(STRANGER, `select * from public.live_my_sessions()`)).toEqual([]);
  });

  it('opens 15 minutes before the start, keeps the platform limits and purges after a year', async () => {
    await switchOn();
    const { id } = await one(schedule(TEACHER, 'class', "now() + interval '1 hour'"));
    await expect(asLearner(thandi, `select * from public.live_join($1)`, [id])).rejects.toThrow(
      /isn't open/
    );
    await t.owner(`update public.live_settings set view_choice = false`);
    const { id: id2 } = await one(schedule(TEACHER));
    expect(
      await t.owner(
        `select view_choice, adaptive, max_learners from public.live_sessions where id = $1`,
        [id2]
      )
    ).toEqual([{ view_choice: false, adaptive: true, max_learners: 30 }]);
    await t.owner(
      `update public.live_sessions set starts_at = now() - interval '13 months', ended_at = now() - interval '13 months' where id = $1`,
      [id]
    );
    expect(await t.service(`select public.live_purge() as n`)).toEqual([{ n: 1 }]);
  });
});

describe('live sessions sized to the server (RS-6, migration 0417)', () => {
  const capacity = (quota: number | null) =>
    t.as(ROOT, `select public.set_telemetry_watermark('services.live_learners', $1, 80, 100, $2)`, [
      quota,
      'Tested capacity from the load test'
    ]);
  const at = (hours: number) => `now() + interval '${hours} hours'`;
  const booked = () =>
    t
      .service<{ value: string }>(
        `select value from public.telemetry_db_figures() where metric = 'services.live_learners'`
      )
      .then((r) => Number(r[0]?.value));

  it('refuses a session that would book more learners at once than the server carries', async () => {
    await switchOn();
    // No capacity set yet: nothing is refused.
    for (let i = 0; i < 3; i++) await schedule(TEACHER, 'class', at(1));
    await capacity(100);
    // Three sessions of 30 at that hour: one more would make 120.
    await expect(schedule(TEACHER, 'class', at(1))).rejects.toThrow(/live server is full/);
    // Another time is free, and a cancelled session gives its places back.
    await one(schedule(TEACHER, 'class', at(5)));
    const [first] = await t.owner<{ id: string }>(
      `select id from public.live_sessions where starts_at < now() + interval '2 hours' limit 1`
    );
    await t.as(TEACHER, `select public.live_cancel($1)`, [first?.id]);
    await one(schedule(TEACHER, 'class', at(1)));
  });

  it('counts the learners booked into sessions running now for Capacity', async () => {
    await switchOn();
    expect(await booked()).toBe(0);
    await one(schedule(TEACHER));
    await one(schedule(TEACHER, 'class', at(3)));
    expect(await booked()).toBe(30);
  });

  it('only owners set the capacity; hosts cannot read the bookings', async () => {
    await expect(
      t.as(
        TEACHER,
        `select public.set_telemetry_watermark('services.live_learners', 10, 80, 100, 'Not mine to set')`
      )
    ).rejects.toThrow(/only an owner/);
    await expect(t.as(TEACHER, `select public.live_booked(now(), now())`)).rejects.toThrow(
      /permission denied/
    );
  });
});

describe('live session limits (MOD-g4ay, MOD-g4az, MOD-g4ba)', () => {
  const limit = (id: string, level: string, value: number, kind: string | null, o: string | null) =>
    t.as(
      ROOT,
      `select public.set_module_limit($1, $2, $3, $4, null, null, $5, 'Testing live limits')`,
      [id, level, kind, o, value]
    );
  const at = (who: string, max: number, minutes = 45, starts = "now() + interval '1 hour'") =>
    t.as<{ id: string }>(
      who,
      `select public.live_schedule('Gears help', '{}', 5, ${starts}, $1, $2, 'organisation',
         null, $3, true, true) as id`,
      [minutes, max, org]
    );
  const size = async (id: string) =>
    (
      await one(
        t.owner<{ n: number; m: number }>(
          `select max_learners as n, duration_minutes as m from public.live_sessions where id = $1`,
          [id]
        )
      )
    ).n;

  it('people per session: 50 by default, refused in plain words past the value', async () => {
    await switchOn();
    expect(await size((await one(at(TEACHER, 50))).id)).toBe(50);
    await expect(at(TEACHER, 51)).rejects.toThrow(/at most 50 learners in one session here/);
    await expect(
      limit('live_sessions.people_per_session', 'platform', 201, null, null)
    ).rejects.toThrow(/between 1 and 200/);
    await limit('live_sessions.people_per_session', 'platform', 200, null, null);
    const big = (await one(at(TEACHER, 200))).id;
    expect(await size(big)).toBe(200);
    // Tightened for the school: refused above it; the session already booked keeps its size.
    await limit('live_sessions.people_per_session', 'organisation', 12, null, org);
    await expect(at(TEACHER, 13)).rejects.toThrow(/at most 12 learners/);
    expect(await size((await one(at(TEACHER, 12))).id)).toBe(12);
    expect(await size(big)).toBe(200);
    // A kind can't be widened by the organisation's own value.
    await limit('live_sessions.people_per_session', 'kind', 8, 'school', null);
    await expect(at(TEACHER, 9)).rejects.toThrow(/at most 8 learners/);
    await expect(
      limit('live_sessions.people_per_session', 'organisation', 10, null, org)
    ).rejects.toThrow(/level above/);
  });

  it('session length: 180 minutes by default, tightened for a school', async () => {
    await switchOn();
    await one(at(TEACHER, 10, 180));
    await limit('live_sessions.session_minutes', 'organisation', 60, null, org);
    await expect(at(TEACHER, 10, 61)).rejects.toThrow(/at most 60 minutes/);
    await one(at(TEACHER, 10, 60));
    await expect(
      limit('live_sessions.session_minutes', 'platform', 10, null, null)
    ).rejects.toThrow(/between 15 and 180/);
  });

  it("sessions at once: counts the school's overlapping sessions, cancelled and ended ones free a place", async () => {
    await switchOn();
    await limit('live_sessions.sessions_at_once', 'organisation', 2, null, org);
    const a = (await one(at(TEACHER, 10))).id;
    // A class session of the same school counts too.
    await one(schedule(TEACHER, 'class', "now() + interval '70 minutes'"));
    await expect(at(TEACHER, 10)).rejects.toThrow(
      /already has 2 sessions at that time, the most it may run at once/
    );
    // Another time doesn't overlap.
    await one(at(TEACHER, 10, 45, "now() + interval '5 hours'"));
    await t.owner(`update public.live_sessions set cancelled_at = now() where id = $1`, [a]);
    await one(at(TEACHER, 10));
    // Tightened below what is booked: nothing is cancelled.
    await limit('live_sessions.sessions_at_once', 'organisation', 1, null, org);
    expect(
      await t.owner(
        `select count(*)::int as n from public.live_sessions where cancelled_at is null`
      )
    ).toEqual([{ n: 3 }]);
  });
});
