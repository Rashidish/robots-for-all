// Live session recording files (LS-REC2a, migration 0478; live sessions spec §4b, FR-26, FR-32):
// the plan the egress works from, the files it writes, and their deletion with the recording.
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

const KEY = (rec: string, name: string) => `live-recordings/${rec}/${name}`;
const plan = (s: string) =>
  t.service<{
    session_id: string;
    room: string;
    recording_id: string;
    sources: { identity: string; kind: string }[];
    tracks: string[];
    audio_screen: boolean;
  }>(`select * from public.live_recording_plan($1, null)`, [s]);
const add = (rec: string, egress: string, track: string | null, name: string, version = 'full') =>
  t.service<{ ok: boolean }>(
    `select public.live_recording_file_add($1, $2, $3, $4, $5, $6) as ok`,
    [rec, egress, version, track, version === 'full' ? 'camera' : 'audio_screen', KEY(rec, name)]
  );
const recording = async () => {
  await recordingOn();
  const s = await schedule();
  await rule('platform', null, true);
  await t.as(TEACHER, `select public.live_join($1)`, [s]);
  await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
  const p = await one(plan(s));
  return { s, rec: p.recording_id, room: p.room };
};

describe('the plan (FR-26)', () => {
  it('only while a recording is open and the switch is on; found by session or by room', async () => {
    const s0 = await schedule();
    expect(await plan(s0)).toEqual([]);
    const { s, rec, room } = await recording();
    const host = await one(
      t.owner<{ identity: string }>(
        `select identity from public.live_people where session_id = $1 and role = 'coach'`,
        [s]
      )
    );
    expect(await one(plan(s))).toMatchObject({
      session_id: s,
      recording_id: rec,
      sources: [{ identity: host.identity, kind: 'coach' }],
      tracks: [],
      audio_screen: false
    });
    expect(
      (await t.service(`select * from public.live_recording_plan(null, $1)`, [room])).length
    ).toBe(1);
    await t.as(ROOT, `select public.set_legal_switch('live_recording', false)`);
    expect(await plan(s)).toEqual([]);
    // Signed-in people (learners above all) can't read the plan or add a file.
    await expect(
      asLearner(thandi, `select * from public.live_recording_plan($1, null)`, [s])
    ).rejects.toThrow();
    await expect(
      t.as(TEACHER, `select * from public.live_recording_plan($1, null)`, [s])
    ).rejects.toThrow();
  });
});

describe('files (FR-32)', () => {
  it('adds each track once, under its own recording only, and the plan says what is done', async () => {
    const { s, rec } = await recording();
    expect((await one(add(rec, 'EG_1', 'TR_cam', 'TR_cam.webm'))).ok).toBe(true);
    // The same track again (another request got there first) isn't taken.
    expect((await one(add(rec, 'EG_2', 'TR_cam', 'TR_cam.webm'))).ok).toBe(false);
    expect((await one(add(rec, 'EG_3', null, 'audio-and-screen.mp4', 'audio_screen'))).ok).toBe(
      true
    );
    expect(await one(plan(s))).toMatchObject({ tracks: ['TR_cam'], audio_screen: true });
    // Another recording's prefix, or an odd name, is refused.
    const other = '00000000-0000-4000-8000-0000000000ff';
    await expect(
      t.service(`select public.live_recording_file_add($1, 'EG_9', 'full', 'TR_x', 'camera', $2)`, [
        rec,
        KEY(other, 'TR_x.webm')
      ])
    ).rejects.toThrow(/not this recording/);
    await expect(add(rec, 'EG_8', 'TR_y', '../TR_y.webm')).rejects.toThrow(/not this recording/);
    await expect(
      t.as(
        TEACHER,
        `select public.live_recording_file_add($1, 'EG_7', 'full', 'TR_z', 'camera', $2)`,
        [rec, KEY(rec, 'TR_z.webm')]
      )
    ).rejects.toThrow();
  });

  it('stopping lists the running files; the recording is ready when every file has ended', async () => {
    const { s, rec } = await recording();
    await add(rec, 'EG_1', 'TR_cam', 'TR_cam.webm');
    await add(rec, 'EG_2', 'TR_mic', 'TR_mic.ogg');
    // Still recording: nothing to stop, and no file may be added once it stops.
    expect(await t.service(`select * from public.live_recording_files_stop($1)`, [s])).toEqual([]);
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await expect(add(rec, 'EG_3', 'TR_scr', 'TR_scr.webm')).rejects.toThrow(/isn't open/);
    const stopped = await t.service<{ live_recording_files_stop: string }>(
      `select * from public.live_recording_files_stop($1)`,
      [s]
    );
    expect(stopped.map((r) => r.live_recording_files_stop).sort()).toEqual(['EG_1', 'EG_2']);
    await t.service(`select public.live_recording_file_ended('EG_1', true)`);
    const status = async () =>
      (await one(t.owner<{ status: string }>(`select status from public.live_recordings`))).status;
    expect(await status()).toBe('processing');
    await t.service(`select public.live_recording_file_ended('EG_2', false)`);
    expect(await status()).toBe('ready');
    expect(
      (
        await one(
          t.service<{ ok: boolean }>(`select public.live_recording_file_ended('EG_x1', true) as ok`)
        )
      ).ok
    ).toBe(false);
  });

  it('a recording whose files all failed is marked failed', async () => {
    const { s, rec } = await recording();
    await add(rec, 'EG_1', 'TR_cam', 'TR_cam.webm');
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.service(`select public.live_recording_file_ended('EG_1', false)`);
    expect(
      (await one(t.owner<{ status: string }>(`select status from public.live_recordings`))).status
    ).toBe('failed');
  });

  it('keeps each finished file’s size and adds them up for the capacity view (LS-REC4b2a)', async () => {
    const { s, rec } = await recording();
    await add(rec, 'EG_1', 'TR_cam', 'TR_cam.webm');
    await add(rec, 'EG_2', null, 'audio-and-screen.mp4', 'audio_screen');
    const size = (egress: string, bytes: number) =>
      one(
        t.service<{ ok: boolean }>(`select public.live_recording_file_size($1, $2) as ok`, [
          egress,
          bytes
        ])
      );
    const storage = async () =>
      Number(
        (
          await one(
            t.service<{ value: string }>(
              `select value from public.telemetry_db_figures()
                where metric = 'services.recording_storage'`
            )
          )
        ).value
      );
    expect(await storage()).toBe(0);
    // A file still being written has no size yet.
    expect((await size('EG_1', 1000)).ok).toBe(false);
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.service(`select public.live_recording_file_ended('EG_1', true)`);
    await t.service(`select public.live_recording_file_ended('EG_2', true)`);
    // Finished files without a size are for the bucket to measure.
    const unsized = await t.service<{ egress_id: string; key: string }>(
      `select * from public.live_recording_files_unsized(10)`
    );
    expect(unsized.map((u) => u.key).sort()).toEqual([
      KEY(rec, 'TR_cam.webm'),
      KEY(rec, 'audio-and-screen.mp4')
    ]);
    expect((await size('EG_1', 5_000_000)).ok).toBe(true);
    expect((await size('EG_2', 1_200_000)).ok).toBe(true);
    expect((await size('EG_x9', 1)).ok).toBe(false);
    await expect(size('EG_1', -1)).rejects.toThrow(/0 bytes or more/);
    expect(await t.service(`select * from public.live_recording_files_unsized(10)`)).toEqual([]);
    expect(await storage()).toBe(6_200_000);
    // Nobody signed in sets a size or reads the keys.
    await expect(
      t.as(TEACHER, `select public.live_recording_file_size('EG_1', 1)`)
    ).rejects.toThrow();
    await expect(
      t.as(TEACHER, `select * from public.live_recording_files_unsized(10)`)
    ).rejects.toThrow();
    await expect(
      asLearner(thandi, `select * from public.live_recording_files_unsized(10)`)
    ).rejects.toThrow();
    // A deleted recording's files leave the figure.
    await t.owner(
      `update public.live_recording_copies set delete_after = now() - interval '1 day'`
    );
    await t.service(`select public.live_recordings_purge()`);
    expect(await storage()).toBe(0);
  });

  it("a deleted recording's files are queued for the storage to delete", async () => {
    const { s, rec } = await recording();
    await add(rec, 'EG_1', 'TR_cam', 'TR_cam.webm');
    await add(rec, 'EG_2', null, 'audio-and-screen.mp4', 'audio_screen');
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.owner(
      `update public.live_recording_copies set delete_after = now() - interval '1 day'`
    );
    await t.service(`select public.live_recordings_purge()`);
    expect(await t.owner(`select * from public.live_recordings`)).toEqual([]);
    const taken = await t.service<{ live_recording_storage_take: string }>(
      `select * from public.live_recording_storage_take(10)`
    );
    expect(taken.map((r) => r.live_recording_storage_take).sort()).toEqual([
      KEY(rec, 'TR_cam.webm'),
      KEY(rec, 'audio-and-screen.mp4')
    ]);
    // Taken keys leave the queue; nobody signed in can take them.
    expect(await t.service(`select * from public.live_recording_storage_take(10)`)).toEqual([]);
    await expect(
      t.as(TEACHER, `select * from public.live_recording_storage_take(10)`)
    ).rejects.toThrow();
  });
});
