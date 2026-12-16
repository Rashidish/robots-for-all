// Live help sessions, co-hosts and names (LS-4c, migration 0239; spec FR-13, FR-23): the host's
// co-host list and taking the role back; learner ids only for the class's own staff.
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

describe('co-hosts and names (LS-4c)', () => {
  const start = async (who = TEACHER, audience = 'class') => {
    await switchOn();
    const { id } = await one(schedule(who, audience));
    await t.as(who, `select * from public.live_join($1)`, [id]);
    const a = await one(
      asLearner<{ identity: string }>(thandi, `select identity from public.live_join($1)`, [id])
    );
    return { id, thandi: a.identity };
  };
  const choices = (who: string, id: string) =>
    t.as<{ user_id: string; name: string; kind: string; invited: boolean }>(
      who,
      `select user_id, kind, invited from public.live_cohost_choices($1) order by kind, user_id`,
      [id]
    );

  it("lists the class's staff for the host only, and takes the role back", async () => {
    const s = await start();
    await t.owner(`insert into public.class_staff (class_id, user_id) values ($1, $2)`, [
      cls,
      COACH
    ]);
    expect(await choices(TEACHER, s.id)).toEqual([
      { user_id: COACH, kind: 'staff', invited: false }
    ]);
    await expect(choices(COACH, s.id)).rejects.toThrow(/Only the host/);
    await expect(choices(STRANGER, s.id)).rejects.toThrow(/Only the host/);
    await t.as(TEACHER, `select public.live_control($1, 'cohost', $2)`, [s.id, COACH]);
    expect(await choices(TEACHER, s.id)).toEqual([
      { user_id: COACH, kind: 'staff', invited: true }
    ]);
    const j = await one(
      t.as<{ role: string; identity: string }>(COACH, `select * from public.live_join($1)`, [s.id])
    );
    expect(j.role).toBe('cohost');
    expect(await t.as(COACH, `select title from public.live_studio_state($1)`, [s.id])).toEqual([
      { title: 'Gears help' }
    ]);
    await expect(
      t.as(COACH, `select * from public.live_cohost_remove($1, $2)`, [s.id, COACH])
    ).rejects.toThrow(/Only the host/);
    const r = await one(
      t.as<{ room: string; identity: string }>(
        TEACHER,
        `select * from public.live_cohost_remove($1, $2)`,
        [s.id, COACH]
      )
    );
    expect(r.identity).toBe(j.identity);
    await expect(
      t.as(COACH, `select title from public.live_studio_state($1)`, [s.id])
    ).rejects.toThrow(/Not your session/);
    await expect(
      t.as(TEACHER, `select * from public.live_cohost_remove($1, $2)`, [s.id, COACH])
    ).rejects.toThrow(/Not a co-host/);
    const log = await t.owner<{ action: string; target: string | null }>(
      `select action, target from public.live_log where session_id = $1 and action like 'cohost%'
        order by id`,
      [s.id]
    );
    expect(log).toEqual([
      { action: 'cohost', target: null },
      { action: 'cohost_removed', target: j.identity }
    ]);
  });

  it('offers verified coaches only for a public session', async () => {
    await t.owner(`insert into public.live_coaches (user_id, verified_at) values ($1, now())`, [
      COACH
    ]);
    await t.owner(`insert into public.live_coaches (user_id, verified_at) values ($1, now())`, [
      STRANGER
    ]);
    await switchOn();
    const { id } = await one(schedule(COACH, 'public'));
    expect(await choices(COACH, id)).toEqual([
      { user_id: STRANGER, kind: 'coach', invited: false }
    ]);
    await t.owner(`update public.live_coaches set revoked_at = now() where user_id = $1`, [
      STRANGER
    ]);
    expect(await choices(COACH, id)).toEqual([]);
  });

  it("gives learner ids to the class's own staff only (FR-23)", async () => {
    const s = await start();
    const mine = await t.as<{ identity: string; learner_id: string }>(
      TEACHER,
      `select * from public.live_class_learners($1)`,
      [s.id]
    );
    expect(mine).toEqual([{ identity: s.thandi, learner_id: thandi }]);
    expect(await t.as(TEACHER, `select public.live_names_class($1) as c`, [s.id])).toEqual([
      { c: cls }
    ]);
    // A co-host who is not on the class's staff runs the session but sees nicknames only.
    await t.owner(`insert into public.live_coaches (user_id, verified_at) values ($1, now())`, [
      COACH
    ]);
    await t.as(TEACHER, `select public.live_control($1, 'cohost', $2)`, [s.id, COACH]);
    expect(await t.as(COACH, `select * from public.live_class_learners($1)`, [s.id])).toEqual([]);
    expect(await t.as(COACH, `select public.live_names_class($1) as c`, [s.id])).toEqual([
      { c: null }
    ]);
    await expect(
      t.as(STRANGER, `select * from public.live_class_learners($1)`, [s.id])
    ).rejects.toThrow(/Not your session/);
    await expect(
      asLearner(thandi, `select * from public.live_class_learners($1)`, [s.id])
    ).rejects.toThrow(/Not your session/);
  });
});
