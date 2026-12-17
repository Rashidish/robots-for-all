// Live help sessions, the coach studio's server side (LS-4a, migration 0238; spec FR-4, FR-14,
// FR-18): a learner's mic only when the host or a co-host allows it, mute everyone, and the
// streaming switches per session within the admin's limits.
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

describe('live studio (LS-4a)', () => {
  const start = async () => {
    await switchOn();
    const { id } = await one(schedule(TEACHER));
    await t.as(TEACHER, `select * from public.live_join($1)`, [id]);
    const a = await one(
      asLearner<{ identity: string }>(thandi, `select identity from public.live_join($1)`, [id])
    );
    const b = await one(
      asLearner<{ identity: string }>(sipho, `select identity from public.live_join($1)`, [id])
    );
    return { id, thandi: a.identity, sipho: b.identity };
  };
  const mic = (who: string, id: string, identity: string | null, on: boolean) =>
    t.as<{ room: string; identities: string[] }>(
      who,
      `select room, identities from public.live_mic($1, $2, $3)`,
      [id, identity, on]
    );

  it("allows a learner's mic only from the host, and only once admitted", async () => {
    const s = await start();
    await expect(mic(TEACHER, s.id, s.thandi, true)).rejects.toThrow(/No such learner/);
    await t.as(TEACHER, `select public.live_admit($1, null)`, [s.id]);
    await expect(mic(STRANGER, s.id, s.thandi, true)).rejects.toThrow(/Not your session/);
    await expect(
      asLearner(thandi, `select * from public.live_mic($1, $2, true)`, [s.id, s.thandi])
    ).rejects.toThrow(/Not your session/);
    const r = await one(mic(TEACHER, s.id, s.thandi, true));
    expect(r.identities).toEqual([s.thandi]);
    expect(r.room).toMatch(/^[0-9a-f]{32}$/);
    expect(await asLearner(thandi, `select public.live_my_mic($1) as on`, [s.id])).toEqual([
      { on: true }
    ]);
    expect(await asLearner(sipho, `select public.live_my_mic($1) as on`, [s.id])).toEqual([
      { on: false }
    ]);
    expect(await t.as(TEACHER, `select public.live_mics($1) as who`, [s.id])).toEqual([
      { who: s.thandi }
    ]);
    await expect(mic(TEACHER, s.id, null, true)).rejects.toThrow(/one learner at a time/);
  });

  it('mutes everyone, and a learner who leaves comes back with the mic off', async () => {
    const s = await start();
    await t.as(TEACHER, `select public.live_admit($1, null)`, [s.id]);
    await mic(TEACHER, s.id, s.thandi, true);
    await mic(TEACHER, s.id, s.sipho, true);
    const all = await one(mic(TEACHER, s.id, null, false));
    expect([...all.identities].sort()).toEqual([s.thandi, s.sipho].sort());
    expect(await t.as(TEACHER, `select * from public.live_mics($1)`, [s.id])).toEqual([]);
    expect((await one(mic(TEACHER, s.id, null, false))).identities).toEqual([]);
    await mic(TEACHER, s.id, s.thandi, true);
    await asLearner(thandi, `select public.live_leave($1)`, [s.id]);
    await asLearner(thandi, `select * from public.live_join($1)`, [s.id]);
    expect(await asLearner(thandi, `select public.live_my_mic($1) as on`, [s.id])).toEqual([
      { on: false }
    ]);
    expect(
      await t.owner<{ action: string }>(
        `select action from public.live_log where session_id = $1
           and action in ('mic_on', 'mic_off', 'muted_all') order by id`,
        [s.id]
      )
    ).toEqual([
      { action: 'mic_on' },
      { action: 'mic_on' },
      { action: 'muted_all' },
      { action: 'muted_all' },
      { action: 'mic_on' }
    ]);
  });

  it('turns the streaming switches off and on for the session, never above the admin', async () => {
    const s = await start();
    expect(
      await t.as(TEACHER, `select * from public.live_session_set($1, false, null)`, [s.id])
    ).toEqual([{ view_choice: false, adaptive: true }]);
    expect(
      await t.as(
        TEACHER,
        `select title, locked, waiting_room, view_choice, ended, is_host
           from public.live_studio_state($1)`,
        [s.id]
      )
    ).toEqual([
      {
        title: 'Gears help',
        locked: false,
        waiting_room: true,
        view_choice: false,
        ended: false,
        is_host: true
      }
    ]);
    await expect(
      asLearner(thandi, `select * from public.live_studio_state($1)`, [s.id])
    ).rejects.toThrow(/Not your session/);
    await t.owner(`update public.live_settings set adaptive = false`);
    expect(
      await t.as(TEACHER, `select * from public.live_session_set($1, true, true)`, [s.id])
    ).toEqual([{ view_choice: true, adaptive: false }]);
    await expect(
      t.as(STRANGER, `select * from public.live_session_set($1, true, true)`, [s.id])
    ).rejects.toThrow(/Not your session/);
    await t.as(TEACHER, `select public.live_control($1, 'end')`, [s.id]);
    await expect(
      t.as(TEACHER, `select * from public.live_session_set($1, true, true)`, [s.id])
    ).rejects.toThrow(/has ended/);
    await expect(mic(TEACHER, s.id, s.thandi, true)).rejects.toThrow(/has ended/);
  });
});
