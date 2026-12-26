// Live session recording storage (LS-REC4b2a, migration 0512; live sessions spec §4b, FR-32):
// each finished file's size, given with a replay, and the recordings' total in the capacity view.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
let t: TestDb;
let cls: string;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [TEACHER]: 'teacher@example.org' });
  await t.as(TEACHER, `select public.touch_adult()`);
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
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('live_sessions', $1)`, ['Coaches signed']);
  await t.as(ROOT, `select public.set_legal_switch('live_sessions', true)`);
  await t.owner(
    `insert into public.module_org_settings (organisation_id, module, is_on, reason)
     values ($1, 'live_sessions', true, 'Pilot school for live help')`,
    [org]
  );
  await t.as(ROOT, `select public.record_legal_signoff('live_recording', $1)`, ['Clause signed']);
  await t.as(ROOT, `select public.set_legal_switch('live_recording', true)`);
  await t.as(
    ROOT,
    `select public.live_recording_rule_set('platform', null, null, null, true, false, false)`
  );
});

const KEY = (rec: string, name: string) => `live-recordings/${rec}/${name}`;
async function recording() {
  const { id: s } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.live_schedule('Gears help', '{p1-gear-01}', 5, now(), 45, 30, 'class', $1,
         null, true, true) as id`,
      [cls]
    )
  );
  await t.as(TEACHER, `select public.live_join($1)`, [s]);
  await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
  const { recording_id: rec } = await one(
    t.service<{ recording_id: string }>(`select * from public.live_recording_plan($1, null)`, [s])
  );
  const add = (egress: string, track: string | null, name: string, version = 'full') =>
    t.service(`select public.live_recording_file_add($1, $2, $3, $4, $5, $6)`, [
      rec,
      egress,
      version,
      track,
      version === 'full' ? 'camera' : 'audio_screen',
      KEY(rec, name)
    ]);
  return { s, rec, add };
}
const stored = async () =>
  Number(
    (
      await one(
        t.service<{ value: string }>(
          `select value from public.telemetry_db_figures() where metric = 'services.live_recordings_bytes'`
        )
      )
    ).value
  );

describe('recording sizes and storage (FR-32)', () => {
  it('keeps the size of a file that ended well, gives it with the replay, sums it for Capacity', async () => {
    expect(await stored()).toBe(0);
    const { s, rec, add } = await recording();
    await add('EG_1', 'TR_cam', 'TR_cam.webm');
    await add('EG_2', null, 'audio-and-screen.mp4', 'audio_screen');
    await add('EG_3', 'TR_mic', 'TR_mic.webm');
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.service(`select public.live_recording_file_ended('EG_1', true, 52000000)`);
    await t.service(`select public.live_recording_file_ended('EG_2', true, 9000000)`);
    // A failed file keeps no size; a later webhook for the same file can't change it.
    await t.service(`select public.live_recording_file_ended('EG_3', false, 7000)`);
    await t.service(`select public.live_recording_file_ended('EG_1', true, 1)`);
    const files = await t.as<{ version: string; bytes: string | null }>(
      TEACHER,
      `select version, bytes from public.live_recording_play($1, 'organisation', null)`,
      [rec]
    );
    expect(files.map((f) => [f.version, Number(f.bytes)])).toEqual([
      ['audio_screen', 9000000],
      ['full', 52000000]
    ]);
    expect(await stored()).toBe(61000000);
    // The recording goes (its last copy past its time): its files and their sizes go with it.
    await t.owner(`delete from public.live_recordings where id = $1`, [rec]);
    expect(await stored()).toBe(0);
  });

  it('an old two-argument call and a size that makes no sense keep no size', async () => {
    const { rec, add } = await recording();
    await add('EG_1', 'TR_cam', 'TR_cam.webm');
    await add('EG_2', 'TR_mic', 'TR_mic.webm');
    await t.service(`select public.live_recording_file_ended('EG_1', true)`);
    await t.service(`select public.live_recording_file_ended('EG_2', true, -5)`);
    const rows = await t.owner<{ bytes: string | null }>(
      `select bytes from public.live_recording_files where recording_id = $1`,
      [rec]
    );
    expect(rows.map((r) => r.bytes)).toEqual([null, null]);
    expect(await stored()).toBe(0);
  });

  it('nobody signed in closes a file or sets a size', async () => {
    const { add } = await recording();
    await add('EG_1', 'TR_cam', 'TR_cam.webm');
    await expect(
      t.as(TEACHER, `select public.live_recording_file_ended('EG_1', true, 10)`)
    ).rejects.toThrow();
  });

  it('the figure is on Capacity with a bytes unit', async () => {
    const m = await one(
      t.owner<{ source: string; unit: string }>(
        `select source, unit from public.telemetry_metrics where id = 'services.live_recordings_bytes'`
      )
    );
    expect(m).toEqual({ source: 'services', unit: 'bytes' });
  });
});
