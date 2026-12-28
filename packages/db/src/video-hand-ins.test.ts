// Video hand-ins (SUB-6a, migration 0233; submissions §3.3, §6.1): behind the video switch and the
// parent's own consent, at most 15 seconds and 2 MB, sound as the settings allow, a face check
// passed; seen by the learner and their teachers, never parents.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learner: string;
let other: string;
let classToken: string;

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

const ID = 'a'.repeat(64);
const SHA = 'f'.repeat(64);
const handIn = (who: string, id = ID, files = 1) =>
  asLearner<{ v: number }>(
    who,
    `select public.hand_in($1, 'p2-mcu-01', now(), $2::jsonb, $3) as v`,
    [
      id,
      JSON.stringify([
        { type: 'notes', prompt: 'made', body: 'A robot that waves.' },
        { type: 'answer_sheet', sheet_code: 'p2-mcu-01-81feed' }
      ]),
      files
    ]
  );
async function enrol(token: string, name: string): Promise<string> {
  const { id } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, $2, 4, 'rocket', 'en', '1.1', 'female') as id`,
      [token, name]
    )
  );
  return id;
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const tokenFor = async (teacher: string, school: string, emis: string) => {
    const { id: org } = await one(
      t.as<{ id: string }>(
        teacher,
        `select public.register_organisation('school', $1, 'Limpopo', $2, null) as id`,
        [school, emis]
      )
    );
    const { id: cls } = await one(
      t.as<{ id: string }>(
        teacher,
        `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`,
        [org]
      )
    );
    const { enrol_token } = await one(
      t.as<{ enrol_token: string }>(
        teacher,
        `select enrol_token from public.classes where id = $1`,
        [cls]
      )
    );
    return enrol_token;
  };
  classToken = await tokenFor(TEACHER, 'Sizwe Primary', '500123456');
  learner = await enrol(classToken, 'Thandi R');
  other = await enrol(await tokenFor(OTHER_TEACHER, 'Hope Primary', '500123457'), 'Sipho M');
});

const switchOn = async () => {
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('video', $1)`, ['Video signed off']);
  await t.as(ROOT, `select public.set_legal_switch('video', true)`);
};
const consent = (on = true) =>
  t.as(PARENT, `select public.set_video_consent($1, $2, '1.3')`, [learner, on]);
const video = (
  who: string,
  opts: { secs?: number; bytes?: number; audio?: boolean; face?: string; id?: string } = {}
) =>
  asLearner<{ ticket: string }>(
    who,
    `select public.begin_video_upload($1, 8, 'video/webm', $2, $3, $4, $5, $6, 'camera', now())
       as ticket`,
    [
      opts.id ?? ID,
      opts.bytes ?? 1500000,
      SHA,
      opts.secs ?? 12,
      opts.audio ?? false,
      opts.face ?? 'passed'
    ]
  );
const settings = (changes: unknown) =>
  t.as(ROOT, `select public.video_settings_update($1::jsonb, 'testing the settings')`, [
    JSON.stringify(changes)
  ]);

describe('video hand-ins (SUB-6a)', () => {
  it("needs the switch and the parent's consent, then takes a short silent clip", async () => {
    await handIn(learner);
    await expect(video(learner)).rejects.toThrow(/not on/);
    await switchOn();
    await expect(video(learner)).rejects.toThrow(/has not agreed/);
    await consent();
    await expect(video(learner, { secs: 20 })).rejects.toThrow(/15 seconds/);
    await expect(video(learner, { bytes: 3000000 })).rejects.toThrow(/2 MB/);
    await expect(video(learner, { face: 'blurred' })).rejects.toThrow(/re-record/);
    await expect(video(learner, { face: 'off' })).rejects.toThrow(/re-record/);
    await expect(video(other)).rejects.toThrow(/Not your submission/);
    const [rules] = await asLearner<{ allowed: boolean; sound_locked: boolean }>(
      learner,
      `select * from public.video_rules($1)`,
      [ID]
    );
    expect(rules).toMatchObject({ allowed: true, sound_locked: false });

    const [{ ticket } = { ticket: '' }] = await video(learner, { audio: true });
    const key = `sub/${ID}/${ticket}`;
    expect(
      await t.service<{ k: string }>(`select public.finish_video_upload($1, $2) as k`, [
        ticket,
        key
      ])
    ).toEqual([{ k: key }]);
    const [item] = await t.owner<{ type: string; is_test: boolean; has_audio: boolean }>(
      `select type::text, is_test, has_audio from public.submission_items where object_key = $1`,
      [key]
    );
    expect(item).toEqual({ type: 'video', is_test: true, has_audio: true });

    // The learner and the teacher may watch it; the parent may not.
    const sees = async (who: string, asKid = false) =>
      (asKid
        ? await asLearner<{ k: string }>(who, `select public.files_i_may_see($1) as k`, [[key]])
        : await t.as<{ k: string }>(who, `select public.files_i_may_see($1) as k`, [[key]])
      ).length;
    expect(await sees(learner, true)).toBe(1);
    expect(await sees(TEACHER)).toBe(1);
    expect(await sees(PARENT)).toBe(0);
    expect(await sees(OTHER_TEACHER)).toBe(0);
    await settings({ hide_existing: true });
    expect(await sees(learner, true)).toBe(0);
    expect(await sees(TEACHER)).toBe(1);
  });

  it('refuses sound when it is forced off, and stops when switched off or consent goes', async () => {
    await switchOn();
    await consent();
    await handIn(learner);
    await settings({ force_sound_off: true });
    await expect(video(learner, { audio: true })).rejects.toThrow(/must be silent/);
    expect(await video(learner)).toHaveLength(1);
    await settings({ force_sound_off: false, enabled: false });
    await expect(video(learner)).rejects.toThrow(/not on/);
    await settings({ enabled: true });
    await consent(false);
    await expect(video(learner)).rejects.toThrow(/has not agreed/);
    await expect(settings({ colour: true })).rejects.toThrow(/unknown setting/);
    await expect(
      t.as(TEACHER, `select public.video_settings_update('{}'::jsonb, 'a long enough reason')`)
    ).rejects.toThrow(/owner/);
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'video.settings'`
    );
    expect(audit[0]?.n).toBe(3);
  });

  it('lets a school switch video off, and the owner purge test clips', async () => {
    await switchOn();
    await consent();
    await handIn(learner);
    const [{ ticket } = { ticket: '' }] = await video(learner);
    await t.service(`select public.finish_video_upload($1, $2)`, [ticket, `sub/${ID}/${ticket}`]);
    const [org] = await t.owner<{ id: string }>(
      `select organisation_id as id from public.classes where enrol_token = $1`,
      [classToken]
    );
    await t.as(ROOT, `select public.video_org_set($1, false, false, 'the school asked us')`, [
      org?.id
    ]);
    const [rules] = await asLearner<{ allowed: boolean }>(
      learner,
      `select * from public.video_rules($1)`,
      [ID]
    );
    expect(rules?.allowed).toBe(false);
    const [o] = await t.as<{ o: { weeks: { clips: number; tests: number }[] } }>(
      ROOT,
      `select public.video_overview() as o`
    );
    expect(o?.o.weeks[0]).toMatchObject({ clips: 1, tests: 1 });
    expect(
      await t.as<{ n: number }>(ROOT, `select public.purge_test_videos('purge before launch') as n`)
    ).toEqual([{ n: 1 }]);
    expect(
      await t.owner(`select 1 from public.files_to_delete where object_key like 'sub/%'`)
    ).toHaveLength(1);
  });

  it('tells the phone before recording whether video is allowed (SUB-6b2a)', async () => {
    const rules = async () =>
      (
        await asLearner<{ allowed: boolean; sound_locked: boolean; max_clips: number }>(
          learner,
          `select allowed, sound_locked, max_clips from public.my_video_rules()`
        )
      )[0];
    expect(await rules()).toMatchObject({ allowed: false, max_clips: 1 });
    await switchOn();
    expect((await rules())?.allowed).toBe(false);
    await consent();
    expect(await rules()).toMatchObject({ allowed: true, sound_locked: false });
    const [org] = await t.owner<{ id: string }>(
      `select organisation_id as id from public.classes where enrol_token = $1`,
      [classToken]
    );
    await t.as(ROOT, `select public.video_org_set($1, true, true, 'sound off at this school')`, [
      org?.id
    ]);
    expect(await rules()).toMatchObject({ allowed: true, sound_locked: true });
    await t.as(ROOT, `select public.video_org_set($1, false, false, 'the school asked us')`, [
      org?.id
    ]);
    expect((await rules())?.allowed).toBe(false);
  });

  it('is a sub-switch of submissions for the platform, a kind and the school (MOD-g4al)', async () => {
    await switchOn();
    await consent();
    await handIn(learner, ID, 2);
    const [{ ticket } = { ticket: '' }] = await video(learner);
    await t.service(`select public.finish_video_upload($1, $2)`, [ticket, `sub/${ID}/${ticket}`]);
    const [org] = await t.owner<{ id: string }>(
      `select organisation_id as id from public.classes where enrol_token = $1`,
      [classToken]
    );
    const allowed = async () => ({
      before: (
        await asLearner<{ allowed: boolean }>(learner, `select * from public.my_video_rules()`)
      )[0]?.allowed,
      here: (
        await asLearner<{ allowed: boolean }>(learner, `select * from public.video_rules($1)`, [ID])
      )[0]?.allowed
    });
    expect(await allowed()).toEqual({ before: true, here: true });
    const off = async (level: string, extra: string, values: unknown[]) => {
      await t.owner(
        `insert into public.module_sub_values (sub, level, ${extra} is_on, reason)
         values ('submissions.video', $1, ${values.map((_, i) => `$${i + 2},`).join(' ')}
           false, 'Paused for testing')`,
        [level, ...values]
      );
      expect(await allowed()).toEqual({ before: false, here: false });
      await expect(video(learner)).rejects.toThrow(/not on/);
      await t.owner(`delete from public.module_sub_values where sub = 'submissions.video'`);
    };
    await off('platform', '', []);
    await off('kind', 'org_kind,', ['school']);
    await off('organisation', 'organisation_id,', [org?.id]);
    // Another school's switch doesn't touch this learner.
    const [otherOrg] = await t.owner<{ id: string }>(
      `select c.organisation_id as id from public.class_learners cl
         join public.classes c on c.id = cl.class_id where cl.learner_id = $1`,
      [other]
    );
    await t.owner(
      `insert into public.module_sub_values (sub, level, organisation_id, is_on, reason)
       values ('submissions.video', 'organisation', $1, false, 'Paused for testing')`,
      [otherOrg?.id]
    );
    expect(await allowed()).toEqual({ before: true, here: true });
    expect(await video(learner)).toHaveLength(1);
    // The clip already handed in stays.
    expect(
      await t.owner(`select 1 from public.submission_items where type = 'video'`)
    ).toHaveLength(1);
  });

  it('lets a task ask for one short video, with sound allowed or locked off (SUB-6b2c)', async () => {
    const ok = async (e: unknown) =>
      (
        await t.owner<{ ok: boolean }>(`select public.task_evidence_ok($1::jsonb) as ok`, [
          JSON.stringify(e)
        ])
      )[0]?.ok;
    const base = { code: 'off', notes: 'off', answer_sheet: 'off', photos: null };
    expect(await ok(base)).toBe(true);
    expect(await ok({ ...base, video: { sound: 'off' } })).toBe(true);
    expect(await ok({ ...base, video: { sound: 'on' } })).toBe(true);
    expect(await ok({ ...base, video: null })).toBe(false);
    expect(await ok({ ...base, video: { sound: 'loud' } })).toBe(false);
    expect(await ok({ ...base, video: { sound: 'on', max: 5 } })).toBe(false);
  });

  it('stops a clip at the video length the school sets (MOD-g4bh)', async () => {
    await switchOn();
    await consent();
    await handIn(learner);
    const most = async () =>
      (
        await asLearner<{ max_seconds: number }>(
          learner,
          `select max_seconds from public.my_video_rules()`
        )
      )[0]?.max_seconds;
    expect(await most()).toBe(15);
    const [org] = await t.owner<{ id: string }>(
      `select organisation_id as id from public.classes where enrol_token = $1`,
      [classToken]
    );
    await t.as(
      ROOT,
      `select public.set_module_limit('submissions.video_seconds', 'organisation', null, $1,
         null, null, 8, 'Eight seconds at this school')`,
      [org?.id]
    );
    expect(await most()).toBe(8);
    await expect(video(learner, { secs: 12 })).rejects.toThrow(/at most 8 seconds/);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_limit('submissions.video_seconds', 'platform', null, null,
           null, null, 4, 'Too short for a clip')`
      )
    ).rejects.toThrow();
    const [{ ticket } = { ticket: '' }] = await video(learner, { secs: 8 });
    expect(ticket).toMatch(/^[0-9a-f-]{36}$/);
  });
});
