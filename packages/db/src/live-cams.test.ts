// Live help sessions, phone cameras (LS-5a, migration 0240; spec FR-6): a single-use code that
// expires after 5 minutes, claimed without an account, and removed by the host or a co-host.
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

async function asAnon<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, ['{"role":"anon"}']);
  await t.db.exec('set role anon');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

describe('phone cameras (LS-5a)', () => {
  const start = async () => {
    await switchOn();
    const { id } = await one(schedule(TEACHER));
    await t.as(TEACHER, `select * from public.live_join($1)`, [id]);
    return id;
  };
  const newCam = (who: string, id: string, name = 'Phone 1') =>
    one(
      t.as<{ id: string; code: string; expires_at: string }>(
        who,
        `select * from public.live_cam_new($1, $2)`,
        [id, name]
      )
    );
  const claim = (code: string) =>
    asAnon<{ room: string; identity: string; name: string; view_choice: boolean }>(
      `select * from public.live_cam_claim($1)`,
      [code]
    );

  it('gives a single-use code to the host, which a phone claims once without an account', async () => {
    const id = await start();
    await expect(newCam(STRANGER, id)).rejects.toThrow(/Not your session/);
    await expect(
      asLearner(thandi, `select * from public.live_cam_new($1, 'Phone')`, [id])
    ).rejects.toThrow(/Not your session/);
    await expect(newCam(TEACHER, id, '   ')).rejects.toThrow(/Name the camera/);
    const cam = await newCam(TEACHER, id, '  Desk   phone ');
    expect(cam.code).toMatch(/^[0-9a-f]{64}$/);
    const stored = await t.owner<{ name: string; code_hash: Uint8Array }>(
      `select name, code_hash from public.live_cams`
    );
    expect(stored[0]?.name).toBe('Desk phone');
    expect(Buffer.from(stored[0]?.code_hash ?? []).toString('hex')).not.toContain(cam.code);

    const got = await one(claim(cam.code));
    expect(got).toMatchObject({ name: 'Desk phone', view_choice: true });
    expect(got.identity).toMatch(/^[0-9a-f]{18}$/);
    expect(got.room).toMatch(/^[0-9a-f]{32}$/);
    await expect(claim(cam.code)).rejects.toThrow(/expired/);
    await expect(claim('not-a-code')).rejects.toThrow(/Not a camera code/);
    await expect(claim('0'.repeat(64))).rejects.toThrow(/expired/);

    const list = await t.as<{ name: string; claimed: boolean; identity: string }>(
      TEACHER,
      `select name, claimed, identity from public.live_cams_of($1)`,
      [id]
    );
    expect(list).toEqual([{ name: 'Desk phone', claimed: true, identity: got.identity }]);
  });

  it('refuses expired codes, ended sessions and a fourth camera', async () => {
    const id = await start();
    const old = await newCam(TEACHER, id);
    await t.owner(`update public.live_cams set expires_at = now() - interval '1 second'`);
    await expect(claim(old.code)).rejects.toThrow(/expired/);
    for (const n of [1, 2, 3]) await newCam(TEACHER, id, `Phone ${n}`);
    await expect(newCam(TEACHER, id, 'Phone 4')).rejects.toThrow(/Too many/);
    await t.as(TEACHER, `select public.live_control($1, 'end')`, [id]);
    await expect(newCam(TEACHER, id, 'Later')).rejects.toThrow(/has ended/);
  });

  it('removes a phone, logs it, and never lets the code back in', async () => {
    const id = await start();
    const cam = await newCam(TEACHER, id);
    const got = await one(claim(cam.code));
    await expect(
      t.as(STRANGER, `select * from public.live_cam_remove($1, $2)`, [id, cam.id])
    ).rejects.toThrow(/Not your session/);
    const r = await one(
      t.as<{ room: string; identity: string }>(
        TEACHER,
        `select * from public.live_cam_remove($1, $2)`,
        [id, cam.id]
      )
    );
    expect(r.identity).toBe(got.identity);
    expect(await t.as(TEACHER, `select * from public.live_cams_of($1)`, [id])).toEqual([]);
    await expect(
      t.as(TEACHER, `select * from public.live_cam_remove($1, $2)`, [id, cam.id])
    ).rejects.toThrow(/No such camera/);
    const log = await t.owner<{ action: string }>(
      `select action from public.live_log where session_id = $1 and action like 'camera%' order by id`,
      [id]
    );
    expect(log.map((l) => l.action)).toEqual(['camera_added', 'camera_removed']);
  });
});
