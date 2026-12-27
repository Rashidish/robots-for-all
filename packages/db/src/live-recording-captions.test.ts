// Live session recording captions (LS-REC4b2c1, migration 0518; live sessions spec §4b, FR-33):
// added by someone who may reuse the recording, read by whoever may open a copy, audited, gone
// with the recording.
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
  await rule('platform', null, true, false, true);
  await t.as(TEACHER, `select public.live_join($1)`, [s]);
  await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
  const p = await one(plan(s));
  return { s, rec: p.recording_id, room: p.room };
};

const VTT = 'WEBVTT\n\n00:00.000 --> 00:02.000\nToday we build a gear train.\n';
const set = (who: string, rec: string, use: string, vtt: string | null, lang = 'en') =>
  t.as(who, `select public.live_recording_captions_set($1, $2, $3, $4)`, [rec, use, lang, vtt]);
const get = (who: string, rec: string, use: string) =>
  t.as<{ lang: string; vtt: string }>(who, `select * from public.live_recording_captions($1, $2)`, [
    rec,
    use
  ]);
const audits = () =>
  t.owner<{ use: string; lang: string; chars: number }>(
    `select after->>'use' as use, after->>'lang' as lang, (after->>'chars')::int as chars
       from public.audit_log where action = 'live.recording_captions' order by id`
  );

describe('captions for replays (FR-33)', () => {
  it('the teacher adds them, every use that may open a copy reads them; audited', async () => {
    const { s, rec } = await recording();
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    expect(await get(TEACHER, rec, 'organisation')).toEqual([]);
    await set(TEACHER, rec, 'organisation', VTT);
    expect(await get(TEACHER, rec, 'organisation')).toEqual([{ lang: 'en', vtt: VTT.trim() }]);
    expect(await get(SUPPORT, rec, 'safeguarding')).toHaveLength(1);
    expect(await get(ROOT, rec, 'platform')).toHaveLength(1);
    // Adding again replaces; an empty file removes.
    await set(ROOT, rec, 'platform', 'WEBVTT\n\n00:01.000 --> 00:03.000\nGears.');
    expect((await get(TEACHER, rec, 'organisation'))[0]?.vtt).toContain('Gears.');
    await set(TEACHER, rec, 'organisation', '');
    expect(await get(TEACHER, rec, 'organisation')).toEqual([]);
    expect(await audits()).toEqual([
      { use: 'organisation', lang: 'en', chars: VTT.trim().length },
      { use: 'platform', lang: 'en', chars: 38 },
      { use: 'organisation', lang: 'en', chars: 0 }
    ]);
  });

  it('only WebVTT in a language; safeguarding, strangers and learners never write', async () => {
    const { s, rec } = await recording();
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await expect(set(TEACHER, rec, 'organisation', 'Hello')).rejects.toThrow(/WebVTT/);
    await expect(set(TEACHER, rec, 'organisation', VTT, 'EN!')).rejects.toThrow(/language/);
    await expect(set(SUPPORT, rec, 'safeguarding', VTT)).rejects.toThrow(/no such recording/);
    await expect(set(STRANGER, rec, 'organisation', VTT)).rejects.toThrow(/no such recording/);
    await expect(set(PARENT, rec, 'organisation', VTT)).rejects.toThrow(/no such recording/);
    await expect(get(STRANGER, rec, 'organisation')).rejects.toThrow(/no such recording/);
    await expect(
      asLearner(thandi, `select public.live_recording_captions_set($1, 'organisation', 'en', $2)`, [
        rec,
        VTT
      ])
    ).rejects.toThrow();
    await expect(
      asLearner(thandi, `select * from public.live_recording_captions($1, 'organisation')`, [rec])
    ).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.live_recording_captions`)).rejects.toThrow(
      /permission denied/
    );
    expect(await audits()).toEqual([]);
  });

  it('nothing once the switch is off; gone with the recording', async () => {
    const { s, rec } = await recording();
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await set(TEACHER, rec, 'organisation', VTT);
    await t.as(ROOT, `select public.set_legal_switch('live_recording', false)`);
    await expect(get(TEACHER, rec, 'organisation')).rejects.toThrow(/recording is off|no such/);
    await expect(set(TEACHER, rec, 'organisation', VTT)).rejects.toThrow(/recording is off/);
    await t.as(ROOT, `select public.set_legal_switch('live_recording', true)`);
    await t.owner(`update public.live_recording_copies set deleted_at = now()`);
    await t.owner(`select public.live_recordings_purge()`);
    expect(
      await t.owner(`select 1 from public.live_recording_captions where recording_id = $1`, [rec])
    ).toEqual([]);
  });
});
