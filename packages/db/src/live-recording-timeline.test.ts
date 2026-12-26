// Live session recording timeline (LS-REC2b, migration 0491; live sessions spec §4b, FR-26):
// the shared code, and learner questions and hands as "A learner asked…", never who asked.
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

const PROGRAM = { version: 1, handlers: [] };
const code = (s: string, m: object) =>
  t.as<{ ok: boolean }>(TEACHER, `select public.live_recording_code($1, $2) as ok`, [s, m]);
const events = () =>
  t.owner<{ kind: string; body: string | null; program: Record<string, unknown> | null }>(
    `select kind, body, program from public.live_recording_events order by at, id`
  );
const older = () =>
  t.owner(`update public.live_recording_events set at = at - interval '5 seconds'`);
const learnerIn = async (s: string) => {
  await asLearner(thandi, `select * from public.live_join($1)`, [s]);
  await t.as(TEACHER, `select public.live_admit($1, null)`, [s]);
};

describe('the shared code (FR-26)', () => {
  it('kept only while recording, by the host, at most one entry every 2 seconds', async () => {
    const s0 = await schedule();
    await t.as(TEACHER, `select public.live_join($1)`, [s0]);
    // Not recording: nothing kept, and no error.
    expect((await one(code(s0, { t: 'code', name: 'Go', program: PROGRAM }))).ok).toBe(false);
    const { s } = await recording();
    expect((await one(code(s, { t: 'code', name: 'Go', program: PROGRAM }))).ok).toBe(true);
    // A change within 2 seconds replaces the last entry.
    const changed = { version: 1, handlers: [{ type: 'on_start', body: [] }] };
    await code(s, { t: 'code', name: 'Go 2', program: changed });
    expect(await events()).toEqual([
      { kind: 'code', body: null, program: { name: 'Go 2', program: changed } }
    ]);
    await older();
    // The same program again adds nothing; hiding it is kept.
    await code(s, { t: 'code', name: 'Go 2', program: changed });
    expect(await events()).toHaveLength(1);
    await code(s, { t: 'hide' });
    expect((await events()).map((e) => e.kind)).toEqual(['code', 'hide']);
  });

  it('refuses anyone but the host, odd messages and programs over 64 KB', async () => {
    const { s } = await recording();
    await learnerIn(s);
    await expect(
      asLearner(thandi, `select public.live_recording_code($1, $2)`, [
        s,
        { t: 'code', program: PROGRAM }
      ])
    ).rejects.toThrow();
    await expect(
      t.as(STRANGER, `select public.live_recording_code($1, $2)`, [
        s,
        { t: 'code', program: PROGRAM }
      ])
    ).rejects.toThrow(/Not your session/);
    await expect(code(s, { t: 'board', display: 'x' })).rejects.toThrow(/not a code message/);
    await expect(code(s, { t: 'code', program: 'x' })).rejects.toThrow(/not a code message/);
    const big = { version: 1, handlers: [], note: 'x'.repeat(70000) };
    await expect(code(s, { t: 'code', program: big })).rejects.toThrow(/too big/);
    expect(await events()).toEqual([]);
  });
});

describe('questions and hands (FR-26)', () => {
  it('"A learner asked…": never who asked; words only once shown, never when held back', async () => {
    const { s } = await recording();
    await learnerIn(s);
    await asLearner(thandi, `select public.live_hand($1, true)`, [s]);
    const { q } = await one(
      asLearner<{ q: number }>(
        thandi,
        `select public.live_ask($1, 'Why does the gear slip?') as q`,
        [s]
      )
    );
    await t.owner(`update public.live_questions set created_at = created_at - interval '1 minute'`);
    await asLearner(thandi, `select public.live_ask($1, 'add me on whatsapp')`, [s]);
    await t.as(TEACHER, `select public.live_question_set($1, $2, 'show')`, [s, q]);
    expect(await events()).toEqual([
      { kind: 'hand', body: null, program: null },
      { kind: 'question', body: null, program: null },
      { kind: 'question_shown', body: 'Why does the gear slip?', program: null }
    ]);
    // Nothing in the timeline names the learner.
    const all = JSON.stringify(await t.owner(`select * from public.live_recording_events`));
    const me = await one(
      t.owner<{ identity: string }>(
        `select identity from public.live_people where session_id = $1 and role = 'learner'`,
        [s]
      )
    );
    expect(all).not.toContain(me.identity);
    expect(all).not.toContain('Thandi');
    expect(all).not.toContain(thandi);
  });

  it('nothing is kept when no recording is open or the switch is off', async () => {
    const { s } = await recording();
    await learnerIn(s);
    await t.as(ROOT, `select public.set_legal_switch('live_recording', false)`);
    await asLearner(thandi, `select public.live_hand($1, true)`, [s]);
    await asLearner(thandi, `select public.live_ask($1, 'Hello coach')`, [s]);
    expect(await events()).toEqual([]);
  });
});

describe('replay and deletion', () => {
  it('the timeline for whoever may open a copy; deleted with the recording', async () => {
    const { s, rec } = await recording();
    await code(s, { t: 'code', name: 'Go', program: PROGRAM });
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    const rows = await t.as<{ at_ms: number; kind: string }>(
      TEACHER,
      `select * from public.live_recording_timeline($1, 'organisation')`,
      [rec]
    );
    expect(rows.map((r) => r.kind)).toEqual(['code']);
    expect(Number(rows[0]?.at_ms)).toBeGreaterThanOrEqual(0);
    await expect(
      t.as(STRANGER, `select * from public.live_recording_timeline($1, 'organisation')`, [rec])
    ).rejects.toThrow(/no such recording/);
    await expect(
      t.as(TEACHER, `select * from public.live_recording_timeline($1, 'safeguarding')`, [rec])
    ).rejects.toThrow(/no such recording/);
    await t.owner(
      `update public.live_recording_copies set delete_after = now() - interval '1 day'`
    );
    await t.service(`select public.live_recordings_purge()`);
    expect(await events()).toEqual([]);
  });

  it('keys the storage could not delete go back on the queue, ours only', async () => {
    const { rec } = await recording();
    await t.service(`select public.live_recording_storage_requeue($1)`, [
      [KEY(rec, 'TR_cam.webm'), 'other/thing.webm']
    ]);
    const taken = await t.service<{ live_recording_storage_take: string }>(
      `select * from public.live_recording_storage_take(10)`
    );
    expect(taken.map((r) => r.live_recording_storage_take)).toEqual([KEY(rec, 'TR_cam.webm')]);
    await expect(
      t.as(TEACHER, `select public.live_recording_storage_requeue($1)`, [[KEY(rec, 'x.webm')]])
    ).rejects.toThrow();
  });
});
