// Live session recording replay (LS-REC4b1, migration 0505; live sessions spec §4b, FR-28,
// FR-32): the finished files of a copy, audio and screen first, for whoever may open it; audited.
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
const recording = async () => {
  await recordingOn();
  const s = await schedule();
  await rule('platform', null, true);
  await t.as(TEACHER, `select public.live_join($1)`, [s]);
  await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
  const p = await one(plan(s));
  return { s, rec: p.recording_id, room: p.room };
};

const add = (rec: string, egress: string, track: string | null, name: string, version = 'full') =>
  t.service(`select public.live_recording_file_add($1, $2, $3, $4, $5, $6)`, [
    rec,
    egress,
    version,
    track,
    version === 'full' ? 'camera' : 'audio_screen',
    KEY(rec, name)
  ]);
const play = (who: string, rec: string, use: string, why: string | null = null) =>
  t.as<{ file_id: number; version: string; source: string; key: string }>(
    who,
    `select * from public.live_recording_play($1, $2, $3)`,
    [rec, use, why]
  );
const plays = () =>
  t.owner<{ use: string; why: string | null }>(
    `select after->>'use' as use, after->>'why' as why from public.audit_log
      where action = 'live.recording_played' order by id`
  );

describe('replay (FR-28, FR-32)', () => {
  it('finished files only, audio and screen first; every play audited', async () => {
    const { s, rec } = await recording();
    await add(rec, 'EG_1', 'TR_cam', 'TR_cam.webm');
    await add(rec, 'EG_2', null, 'audio-and-screen.mp4', 'audio_screen');
    await add(rec, 'EG_3', 'TR_mic', 'TR_mic.webm');
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    // Nothing has ended yet: nothing to play.
    expect(await play(TEACHER, rec, 'organisation')).toEqual([]);
    await t.service(`select public.live_recording_file_ended('EG_1', true)`);
    await t.service(`select public.live_recording_file_ended('EG_2', true)`);
    await t.service(`select public.live_recording_file_ended('EG_3', false)`);
    const files = await play(TEACHER, rec, 'organisation');
    expect(files.map((f) => [f.version, f.key])).toEqual([
      ['audio_screen', KEY(rec, 'audio-and-screen.mp4')],
      ['full', KEY(rec, 'TR_cam.webm')]
    ]);
    expect(await plays()).toEqual([
      { use: 'organisation', why: null },
      { use: 'organisation', why: null }
    ]);
  });

  it('safeguarding needs a reason; nobody else plays a copy that is not theirs', async () => {
    const { s, rec } = await recording();
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await expect(play(SUPPORT, rec, 'safeguarding')).rejects.toThrow(/say why/);
    expect(await play(SUPPORT, rec, 'safeguarding', 'A parent reported the session')).toEqual([]);
    await expect(play(STRANGER, rec, 'organisation')).rejects.toThrow(/no such recording/);
    await expect(play(TEACHER, rec, 'safeguarding', 'Looking')).rejects.toThrow(
      /no such recording/
    );
    await expect(play(PARENT, rec, 'organisation')).rejects.toThrow(/no such recording/);
    await expect(
      asLearner(thandi, `select * from public.live_recording_play($1, 'organisation', null)`, [rec])
    ).rejects.toThrow();
    // A learner (no adult) is refused opening or reading the timeline too.
    await expect(
      asLearner(thandi, `select public.live_recording_open($1, 'organisation', null)`, [rec])
    ).rejects.toThrow(/no such recording/);
    await expect(
      asLearner(thandi, `select * from public.live_recording_timeline($1, 'organisation')`, [rec])
    ).rejects.toThrow(/no such recording/);
    expect(await plays()).toEqual([{ use: 'safeguarding', why: 'A parent reported the session' }]);
  });

  it('nothing once the switch is off or the copy is deleted', async () => {
    const { s, rec } = await recording();
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.owner(
      `update public.live_recording_copies set deleted_at = now() where use = 'organisation'`
    );
    await expect(play(TEACHER, rec, 'organisation')).rejects.toThrow(/no such recording/);
    await t.as(ROOT, `select public.set_legal_switch('live_recording', false)`);
    await expect(play(ROOT, rec, 'platform')).rejects.toThrow(/recording is off/);
    expect(await plays()).toEqual([]);
  });
});

describe('recording storage (FR-32, LS-REC4b2a, migration 0506)', () => {
  const figure = async () =>
    Number(
      (
        await one(
          t.service<{ value: string }>(
            `select value from public.telemetry_db_figures()
              where metric = 'services.live_recording_bytes'`
          )
        )
      ).value
    );
  const sizes = () =>
    t.owner<{ key: string; bytes: string | null }>(
      `select key, bytes::text from public.live_recording_files order by id`
    );

  it('sizes from the media server, then from the bucket; the figure is the total', async () => {
    const { s, rec } = await recording();
    expect(await figure()).toBe(0);
    await add(rec, 'EG_1', 'TR_cam', 'TR_cam.webm');
    await add(rec, 'EG_2', null, 'audio-and-screen.mp4', 'audio_screen');
    await add(rec, 'EG_3', 'TR_mic', 'TR_mic.webm');
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.service(`select public.live_recording_file_ended('EG_1', true, 5000000)`);
    await t.service(`select public.live_recording_file_ended('EG_2', true, -4)`);
    await t.service(`select public.live_recording_file_ended('EG_3', false)`);
    expect((await sizes()).map((f) => f.bytes)).toEqual(['5000000', null, null]);
    // Only the finished, good file without a size is asked about.
    const unsized = await t.service<{ live_recording_files_unsized: string }>(
      `select public.live_recording_files_unsized(100)`
    );
    expect(unsized.map((u) => u.live_recording_files_unsized)).toEqual([
      KEY(rec, 'audio-and-screen.mp4')
    ]);
    const done = await one(
      t.service<{ n: number }>(`select public.live_recording_files_sized($1::jsonb) as n`, [
        JSON.stringify([
          { key: KEY(rec, 'audio-and-screen.mp4'), bytes: 700000 },
          { key: KEY(rec, 'TR_cam.webm'), bytes: 1 },
          { key: 'live-recordings/elsewhere.webm', bytes: 9 },
          { key: KEY(rec, 'TR_mic.webm'), bytes: 'lots' }
        ])
      ])
    );
    expect(done.n).toBe(1);
    expect((await sizes()).map((f) => f.bytes)).toEqual(['5000000', '700000', null]);
    expect(await figure()).toBe(5700000);
    // A deleted recording's files leave the total with it.
    await t.owner(`delete from public.live_recordings where id = $1`, [rec]);
    expect(await figure()).toBe(0);
  });

  it('only the session service writes sizes', async () => {
    await expect(
      t.as(ROOT, `select public.live_recording_files_sized('[]'::jsonb)`)
    ).rejects.toThrow();
    await expect(t.as(ROOT, `select public.live_recording_files_unsized(10)`)).rejects.toThrow();
    await expect(
      t.as(ROOT, `select public.live_recording_file_ended('EG_1', true, 10)`)
    ).rejects.toThrow();
  });
});
