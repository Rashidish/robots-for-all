// Live session recording LS-REC2a (migration 0473; live sessions spec §4b, FR-26, FR-32): the
// egress records the service keeps, refused once a recording stops, one per track and one
// audio-and-screen version at a time, sizes and status, the tidy-up and the files to delete.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const SUPPORT = '00000000-0000-4000-8000-000000000042';
let t: TestDb;
let cls: string;
let org: string;
let thandi: string;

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
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org',
    [SUPPORT]: 'support@example.org'
  });
  for (const u of [TEACHER, PARENT, STRANGER, SUPPORT])
    await t.as(u, `select public.touch_adult()`);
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
  ({ id: thandi } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 5, 'rocket', 'en', '1.1', 'female') as id`,
      [enrol_token]
    )
  ));
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'support')`, [SUPPORT]);
  await t.as(ROOT, `select public.record_legal_signoff('live_sessions', $1)`, ['Coaches signed']);
  await t.as(ROOT, `select public.set_legal_switch('live_sessions', true)`);
  await t.owner(
    `insert into public.module_org_settings (organisation_id, module, is_on, reason)
     values ($1, 'live_sessions', true, 'Pilot school for live help')`,
    [org]
  );
});

const recordingOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('live_recording', $1)`, ['Clause signed']);
  await t.as(ROOT, `select public.set_legal_switch('live_recording', true)`);
};
const schedule = async () =>
  (
    await one(
      t.as<{ id: string }>(
        TEACHER,
        `select public.live_schedule('Gears help', '{p1-gear-01}', 5, now(), 45, 30, 'class', $1,
           null, true, true) as id`,
        [cls]
      )
    )
  ).id;
const rule = (
  scope: string,
  target: string | null,
  allow: boolean,
  always = false,
  reuse = false
) =>
  t.as(ROOT, `select public.live_recording_rule_set($1, $2, $3, $4, $5, $6, $7)`, [
    scope,
    scope === 'audience' ? target : null,
    scope === 'organisation' ? target : null,
    scope === 'session' ? target : null,
    allow,
    always,
    reuse
  ]);
const started = async () => {
  await recordingOn();
  const s = await schedule();
  await rule('platform', null, true);
  await t.as(TEACHER, `select public.live_join($1)`, [s]);
  await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
  const { id } = await one(t.owner<{ id: string }>(`select id from public.live_recordings`));
  return { s, rec: id };
};
const add = (rec: string, egress: string, kind: string, track: string | null, key: string) =>
  one(
    t.service<{ ok: boolean }>(
      `select public.live_recording_media_add($1, $2, $3, $4, null, $5) as ok`,
      [rec, egress, kind, track, `live/${rec}/${key}`]
    )
  ).then((r) => r.ok);
const status = async () =>
  (await one(t.owner<{ status: string }>(`select status from public.live_recordings`))).status;

describe('what the service records (FR-26)', () => {
  it('names the room and the coach only while recording; nobody signed in can ask', async () => {
    const { s } = await started();
    await asLearner(thandi, `select public.live_join($1)`, [s]);
    const room = await one(
      t.owner<{ room: string }>(`select room from public.live_sessions where id = $1`, [s])
    );
    const bySession = await t.service<{ room: string; kind: string }>(
      `select room, kind from public.live_recording_target($1, null)`,
      [s]
    );
    expect(bySession).toEqual([{ room: room.room, kind: 'coach' }]);
    const byRoom = await t.service(`select kind from public.live_recording_target(null, $1)`, [
      room.room
    ]);
    expect(byRoom).toEqual([{ kind: 'coach' }]);
    await expect(
      t.as(TEACHER, `select * from public.live_recording_target($1, null)`, [s])
    ).rejects.toThrow();
    await expect(
      t.as(
        TEACHER,
        `select * from public.live_recording_media_add($1, 'EG_x', 'track', null, null, 'k')`,
        [s]
      )
    ).rejects.toThrow();
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    expect(await t.service(`select * from public.live_recording_target($1, null)`, [s])).toEqual(
      []
    );
  });
});

describe('egress records (FR-26, FR-32)', () => {
  it('one egress per track and one version at a time; refused once the recording stops', async () => {
    const { s, rec } = await started();
    expect(await add(rec, 'EG_cam', 'track', 'TR_cam', 'track-TR_cam.webm')).toBe(true);
    // The same track twice (two webhooks at once) is refused.
    expect(await add(rec, 'EG_cam2', 'track', 'TR_cam', 'track-TR_cam-2.webm')).toBe(false);
    expect(await add(rec, 'EG_v1', 'audio_screen', 'TR_scr', 'version-1.mp4')).toBe(true);
    expect(await add(rec, 'EG_v2', 'audio_screen', 'TR_scr2', 'version-2.mp4')).toBe(false);
    // A new screen: the old version is being stopped, so a new one may start.
    await t.service(`select public.live_recording_media_stopping('EG_v1')`);
    expect(await add(rec, 'EG_v2', 'audio_screen', 'TR_scr2', 'version-2.mp4')).toBe(true);
    const active = await t.service<{ egress_id: string; recording_open: boolean }>(
      `select egress_id, recording_open from public.live_recording_media_active($1, null)
        order by egress_id`,
      [s]
    );
    expect(active).toEqual([
      { egress_id: 'EG_cam', recording_open: true },
      { egress_id: 'EG_v2', recording_open: true }
    ]);
    // A bad key never gets in.
    await expect(
      t.service(
        `select public.live_recording_media_add($1, 'EG_bad', 'track', 'TR_x', null, '../x')`,
        [rec]
      )
    ).rejects.toThrow();

    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    expect(await add(rec, 'EG_late', 'track', 'TR_mic', 'track-TR_mic.ogg')).toBe(false);
    // Still processing while egresses run; ready once they have ended.
    expect(await status()).toBe('processing');
    await t.service(`select public.live_recording_media_done('EG_cam', true, 1000)`);
    await t.service(`select public.live_recording_media_done('EG_v1', true, 200)`);
    expect(await status()).toBe('processing');
    await t.service(`select public.live_recording_media_done('EG_v2', false, null)`);
    expect(await status()).toBe('ready');
    // A second report of the same end changes nothing.
    const again = await one(
      t.service<{ ok: boolean }>(`select public.live_recording_media_done('EG_cam', true, 5) as ok`)
    );
    expect(again.ok).toBe(false);
    const sizes = await t.owner<{ egress_id: string; bytes: string | null }>(
      `select egress_id, bytes::text from public.live_recording_media order by egress_id`
    );
    expect(sizes).toEqual([
      { egress_id: 'EG_cam', bytes: '1000' },
      { egress_id: 'EG_v1', bytes: '200' },
      { egress_id: 'EG_v2', bytes: null }
    ]);
  });

  it('a recording that got no media fails; an egress never reported fails after 6 hours', async () => {
    const { s, rec } = await started();
    await add(rec, 'EG_cam', 'track', 'TR_cam', 'track-TR_cam.webm');
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.owner(`update public.live_recording_media set started_at = now() - interval '7 hours'`);
    await t.owner(`update public.live_recordings set stopped_at = now() - interval '2 hours'`);
    expect(
      (await one(t.service<{ n: number }>(`select public.live_recording_media_tidy() as n`))).n
    ).toBe(1);
    expect(await status()).toBe('failed');
  });
});

describe('files to delete (FR-29)', () => {
  it('only once no copy is left, and after the recording itself is purged', async () => {
    const { s, rec } = await started();
    await add(rec, 'EG_cam', 'track', 'TR_cam', 'track-TR_cam.webm');
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    const gone = () =>
      t.service<{ storage_key: string }>(`select * from public.live_recording_media_gone()`);
    // Still running: never deleted.
    expect(await gone()).toEqual([]);
    await t.service(`select public.live_recording_media_done('EG_cam', true, 10)`);
    expect(await gone()).toEqual([]);
    await t.owner(
      `update public.live_recording_copies set delete_after = now() - interval '1 day'`
    );
    await t.service(`select public.live_recordings_purge()`);
    expect(await t.owner(`select id from public.live_recordings`)).toEqual([]);
    const keys = await gone();
    expect(keys).toEqual([{ storage_key: `live/${rec}/track-TR_cam.webm` }]);
    await t.service(`select public.live_recording_media_removed($1)`, [
      keys.map((k) => k.storage_key)
    ]);
    expect(await gone()).toEqual([]);
    expect(await t.owner(`select * from public.live_recording_media`)).toEqual([]);
  });
});
