// Submissions S1 part a (migration 0072; spec §5, §7, §9, FR-S12): handing in a lesson's work,
// upload tickets for the files service, who may see what, the quota, and clean-up on deletion.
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
const begin = (who: string, bytes = 1000, id = ID) =>
  asLearner<{ ticket: string }>(
    who,
    `select public.begin_upload($1, 'code', 8, 'application/json', $2, $3,
       '{"runs": true, "source": "editor"}'::jsonb) as ticket`,
    [id, bytes, SHA]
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

describe('handing in (§4.1, §5)', () => {
  it('keeps the text items, repeats harmlessly, and numbers versions', async () => {
    expect(await handIn(learner)).toEqual([{ v: 1 }]);
    expect(await handIn(learner)).toEqual([{ v: 1 }]);
    expect(await handIn(learner, 'b'.repeat(64))).toEqual([{ v: 2 }]);
    const items = await t.owner(
      `select type, prompt, body, sheet_code from public.submission_items
       where submission_id = $1 order by position`,
      [ID]
    );
    expect(items).toEqual([
      { type: 'notes', prompt: 'made', body: 'A robot that waves.', sheet_code: null },
      { type: 'answer_sheet', prompt: null, body: null, sheet_code: 'p2-mcu-01-81feed' }
    ]);
    expect(
      await t.owner(
        `select submitted_by_learner, learner_ids from public.submissions where id = $1`,
        [ID]
      )
    ).toEqual([{ submitted_by_learner: learner, learner_ids: [learner] }]);
  });

  it('refuses empty hand-ins, files as text and notes that are too long', async () => {
    await expect(
      asLearner(learner, `select public.hand_in($1, 'p2-mcu-01', now(), '[]', 0)`, [ID])
    ).rejects.toThrow(/Nothing to hand in/);
    await expect(
      asLearner(
        learner,
        `select public.hand_in($1, 'p2-mcu-01', now(), '[{"type": "photo"}]', 0)`,
        [ID]
      )
    ).rejects.toThrow(/files service/);
    await expect(
      asLearner(learner, `select public.hand_in($1, 'p2-mcu-01', now(), $2::jsonb, 0)`, [
        ID,
        JSON.stringify([{ type: 'notes', prompt: 'made', body: 'x'.repeat(501) }])
      ])
    ).rejects.toThrow();
  });

  it('a learner cannot write submissions directly', async () => {
    await expect(
      asLearner(
        learner,
        `insert into public.submissions (id, context_ref, learner_ids, version, recorded_at)
         values ($1, 'p2-mcu-01', array[$2::uuid], 1, now())`,
        [ID, learner]
      )
    ).rejects.toThrow(/permission denied/);
  });
});

describe('files through the files service (§9, ADR-0023)', () => {
  it('a ticket, then the service records the file and counts it against the quota', async () => {
    await handIn(learner);
    const [{ ticket }] = (await begin(learner)) as [{ ticket: string }];
    const key = `sub/${ID}/${ticket}`;
    expect(await t.service(`select public.finish_upload($1, $2) as k`, [ticket, key])).toEqual([
      { k: key }
    ]);
    // Repeating is harmless.
    expect(await t.service(`select public.finish_upload($1, $2) as k`, [ticket, key])).toEqual([
      { k: key }
    ]);
    expect(await asLearner(learner, `select used_bytes, warn from public.my_storage()`)).toEqual([
      { used_bytes: 1000, warn: false }
    ]);
    // All expected files are in.
    await expect(begin(learner)).rejects.toThrow(/files are in/);
  });

  it('the wrong key, someone else’s submission and a learner calling finish are refused', async () => {
    await handIn(learner);
    const [{ ticket }] = (await begin(learner)) as [{ ticket: string }];
    await expect(
      t.service(`select public.finish_upload($1, $2)`, [ticket, `sub/${ID}/x`])
    ).rejects.toThrow(/Wrong key/);
    await expect(begin(other)).rejects.toThrow(/Not your submission/);
    await expect(
      asLearner(learner, `select public.finish_upload($1, $2)`, [ticket, `sub/${ID}/${ticket}`])
    ).rejects.toThrow(/permission denied/);
  });

  it('photos need their face check and a description', async () => {
    await handIn(learner);
    await expect(
      asLearner(
        learner,
        `select public.begin_upload($1, 'photo', 8, 'image/webp', 900, $2, '{}'::jsonb)`,
        [ID, SHA]
      )
    ).rejects.toThrow(/face check/);
    await expect(
      asLearner(
        learner,
        `select public.begin_upload($1, 'photo', 8, 'application/json', 900, $2,
           '{"face_check": "passed", "description": "The whole robot"}'::jsonb)`,
        [ID, SHA]
      )
    ).rejects.toThrow(/Wrong kind/);
  });

  it('a full quota blocks new uploads (FR-S12)', async () => {
    await handIn(learner);
    await t.owner(
      `insert into public.learner_quota (learner_id, used_bytes) values ($1, 52428000)`,
      [learner]
    );
    expect(await asLearner(learner, `select warn, full_now from public.my_storage()`)).toEqual([
      { warn: true, full_now: false }
    ]);
    await expect(begin(learner, 1000)).rejects.toThrow(/quota/);
  });

  it('the school or club’s storage is a limit; another school is not touched (MOD-g4bi)', async () => {
    await handIn(learner);
    await handIn(other, 'b'.repeat(64));
    // Each learner has stored 10 000 bytes.
    await t.owner(
      `insert into public.learner_quota (learner_id, used_bytes) values ($1, 10000), ($2, 10000)`,
      [learner, other]
    );
    expect(await begin(learner, 1000)).toHaveLength(1);
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    const [org] = await t.owner<{ id: string }>(
      `select organisation_id as id from public.classes where enrol_token = $1`,
      [classToken]
    );
    await t.as(
      ROOT,
      `select public.set_module_limit('submissions.storage_per_organisation', 'organisation',
         null, $1, null, null, 10500, 'Small store for this school')`,
      [org?.id]
    );
    await expect(begin(learner, 1000)).rejects.toThrow(/quota: the school's storage is full/);
    expect(await begin(other, 1000, 'b'.repeat(64))).toHaveLength(1);
    // A file deleted frees its space again.
    await t.owner(`update public.learner_quota set used_bytes = 9000 where learner_id = $1`, [
      learner
    ]);
    expect(await begin(learner, 1000)).toHaveLength(1);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_limit('submissions.storage_per_organisation', 'platform', null,
           null, null, null, 2199023255552, 'Above the ceiling')`
      )
    ).rejects.toThrow();
  });
});

describe('who may see (§2, §7)', () => {
  it('the learner, their parent and their class teacher; not another class’s teacher', async () => {
    await handIn(learner);
    const [{ ticket }] = (await begin(learner)) as [{ ticket: string }];
    const key = `sub/${ID}/${ticket}`;
    await t.service(`select public.finish_upload($1, $2)`, [ticket, key]);
    const sees = `select public.files_i_may_see(array[$1]) as k`;
    expect(await asLearner(learner, sees, [key])).toEqual([{ k: key }]);
    expect(await t.as(PARENT, sees, [key])).toEqual([{ k: key }]);
    expect(await t.as(TEACHER, sees, [key])).toEqual([{ k: key }]);
    expect(await t.as(OTHER_TEACHER, sees, [key])).toEqual([]);
    expect(await asLearner(other, sees, [key])).toEqual([]);
    expect(await t.as(OTHER_TEACHER, `select id from public.submissions`)).toEqual([]);
    expect(await t.as(TEACHER, `select id from public.submissions`)).toEqual([{ id: ID }]);
    // Hidden files are seen by nobody.
    await t.owner(`update public.submission_items set hidden_at = now() where object_key = $1`, [
      key
    ]);
    expect(await t.as(TEACHER, sees, [key])).toEqual([]);
  });
});

describe('deletion (§7 retention)', () => {
  it('deleting a learner deletes their work and queues their files for removal', async () => {
    await handIn(learner);
    const [{ ticket }] = (await begin(learner)) as [{ ticket: string }];
    const key = `sub/${ID}/${ticket}`;
    await t.service(`select public.finish_upload($1, $2)`, [ticket, key]);
    await t.owner(`delete from public.learners where id = $1`, [learner]);
    expect(await t.owner(`select count(*)::int as n from public.submissions`)).toEqual([{ n: 0 }]);
    expect(await t.service(`select public.files_to_remove() as k`)).toEqual([{ k: key }]);
    await t.service(`select public.files_removed(array[$1])`, [key]);
    expect(await t.service(`select public.files_to_remove() as k`)).toEqual([]);
  });
});

describe('feedback (FR-S14, migration 0073)', () => {
  it('the class teacher gives feedback; the learner sees it; another teacher cannot', async () => {
    await handIn(learner);
    await t.as(TEACHER, `select public.give_feedback($1, 'try_again', ' Add a pause ', true)`, [
      ID
    ]);
    expect(
      await asLearner(
        learner,
        `select version, status, feedback, comment from public.my_hand_ins('p2-mcu-01')`
      )
    ).toEqual([
      { version: 1, status: 'changes_requested', feedback: 'try_again', comment: 'Add a pause' }
    ]);
    await expect(
      t.as(OTHER_TEACHER, `select public.give_feedback($1, 'well_done', null, false)`, [ID])
    ).rejects.toThrow(/Not a learner in your class/);
    await expect(
      t.as(TEACHER, `select public.give_feedback($1, 'well_done', $2, false)`, [
        ID,
        'x'.repeat(281)
      ])
    ).rejects.toThrow(/short/);
    expect(
      await t.owner(`select after from public.audit_log where action = 'submissions.feedback'`)
    ).toEqual([{ after: { kind: 'try_again', changes: true } }]);
  });
});

describe('counts into impact reporting (FR-S15)', () => {
  it('counts hand-ins by lesson and on time, never names', async () => {
    await handIn(learner);
    await handIn(learner, 'b'.repeat(64));
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select item, kind, grade, value from public.stats_daily where measure = 'submissions'`
      )
    ).toEqual([{ item: 'p2-mcu-01', kind: 'on_time', grade: 4, value: 2 }]);
  });
});

describe('the face blur switch (§3.2, SUB-1c2, migration 0076)', () => {
  const photo = (face: string) =>
    asLearner(
      learner,
      `select public.begin_upload($1, 'photo', 9, 'image/webp', 900, $2, $3::jsonb)`,
      [ID, SHA, JSON.stringify({ face_check: face, description: 'The whole robot' })]
    );

  it('is on for everyone; while on, a photo that was not checked is refused', async () => {
    expect((await one(t.anon<{ on: boolean }>(`select public.face_blur_on() as on`))).on).toBe(
      true
    );
    await handIn(learner, ID, 2);
    await expect(photo('off')).rejects.toThrow(/faces must be blurred/);
    await expect(photo('maybe')).rejects.toThrow(/face check/);
    expect(await photo('blurred')).toHaveLength(1);
  });

  it('off only for an owner, after the lawyer’s sign-off, with a justification; audited', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    const why = 'Robotics club photos for the parents evening, consent forms on file';
    await expect(t.as(TEACHER, `select public.set_face_blur(false, $1)`, [why])).rejects.toThrow(
      /owner/
    );
    await expect(t.as(ROOT, `select public.set_face_blur(false, $1)`, [why])).rejects.toThrow(
      /lawyer/
    );
    await expect(
      t.as(TEACHER, `select public.record_photo_wording_signoff('Signed 2027-01-10 by counsel')`)
    ).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.record_photo_wording_signoff('Signed 2027-01-10 by counsel')`);
    await expect(t.as(ROOT, `select public.set_face_blur(false, 'because')`)).rejects.toThrow(
      /justification/
    );
    await t.as(ROOT, `select public.set_face_blur(false, $1)`, [why]);
    expect((await one(t.anon<{ on: boolean }>(`select public.face_blur_on() as on`))).on).toBe(
      false
    );
    const view = await one(
      t.as<{ face_blur: boolean; justification: string }>(
        ROOT,
        `select * from public.photo_settings_view()`
      )
    );
    expect(view).toMatchObject({ face_blur: false, justification: why });
    await expect(t.as(TEACHER, `select * from public.photo_settings_view()`)).rejects.toThrow(
      /owner/
    );
    // While off, an unchecked photo is accepted.
    await handIn(learner, ID, 2);
    expect(await photo('off')).toHaveLength(1);
    // Back on needs no justification.
    await t.as(ROOT, `select public.set_face_blur(true, null)`);
    expect((await one(t.anon<{ on: boolean }>(`select public.face_blur_on() as on`))).on).toBe(
      true
    );
    const audit = await t.owner<{ action: string; why: string | null }>(
      `select action, after->>'justification' as why from public.audit_log
        where action in ('submissions.face_blur', 'submissions.photo_wording_signoff')
        order by id`
    );
    expect(audit).toEqual([
      { action: 'submissions.photo_wording_signoff', why: null },
      { action: 'submissions.face_blur', why },
      { action: 'submissions.face_blur', why: null }
    ]);
    // Nobody reads the table directly.
    await expect(t.as(ROOT, `select * from public.photo_settings`)).rejects.toThrow(
      /permission denied/
    );
  });
});

describe('Collect mode (§4.2, FR-S8, SUB-2a, migration 0077)', () => {
  const classOf = async (who: string) =>
    (
      await one(
        t.owner<{ class_id: string }>(
          `select class_id from public.class_learners where learner_id = $1`,
          [who]
        )
      )
    ).class_id;
  const collect = (adult: string, cls: string, learners: string[], id = ID, files = 1) =>
    t.as<{ v: number }>(
      adult,
      `select public.collect_hand_in($1, 'p1-gear-01', $2, $3::uuid[], now(), true,
         '[]'::jsonb, $4) as v`,
      [id, cls, `{${learners.join(',')}}`, files]
    );

  it('the class teacher hands in for a team; each member is credited and sees it', async () => {
    const mate = await enrol(classToken, 'Lindi K');
    const cls = await classOf(learner);
    expect((await one(collect(TEACHER, cls, [learner, mate]))).v).toBe(1);
    // Repeating is harmless; the next one is version 2 for both.
    expect((await one(collect(TEACHER, cls, [learner, mate]))).v).toBe(1);
    expect((await one(collect(TEACHER, cls, [mate], 'b'.repeat(64)))).v).toBe(2);
    const row = await one(
      t.owner<{ built_working: boolean; submitted_by_adult: string; class_id: string }>(
        `select built_working, submitted_by_adult, class_id from public.submissions where id = $1`,
        [ID]
      )
    );
    expect(row).toEqual({ built_working: true, submitted_by_adult: TEACHER, class_id: cls });
    for (const who of [learner, mate])
      expect(
        await asLearner<{ id: string }>(who, `select id from public.my_hand_ins('p1-gear-01')`)
      ).toContainEqual({ id: ID });
    expect(await asLearner(other, `select id from public.submissions`)).toEqual([]);
  });

  it('only the class’s staff, only its learners, 1 to 6 different ones', async () => {
    const cls = await classOf(learner);
    await expect(collect(OTHER_TEACHER, cls, [learner])).rejects.toThrow(/teachers and coaches/);
    await expect(collect(PARENT, cls, [learner])).rejects.toThrow(/teachers and coaches/);
    await expect(collect(TEACHER, cls, [other])).rejects.toThrow(/in this class/);
    await expect(collect(TEACHER, cls, [learner, learner])).rejects.toThrow(/different/);
    await expect(
      asLearner(
        learner,
        `select public.collect_hand_in($1, 'p1-gear-01', $2, $3::uuid[], now(), true,
           '[]'::jsonb, 1)`,
        [ID, cls, `{${learner}}`]
      )
    ).rejects.toThrow(/teachers and coaches/);
  });

  it('the teacher’s phone uploads the files; the first member’s quota counts them', async () => {
    const cls = await classOf(learner);
    await collect(TEACHER, cls, [learner]);
    const { ticket } = await one(
      t.as<{ ticket: string }>(
        TEACHER,
        `select public.begin_upload($1, 'photo', 9, 'image/webp', 1200, $2,
           '{"face_check": "blurred", "description": "The whole robot", "source": "collect"}'::jsonb)
           as ticket`,
        [ID, SHA]
      )
    );
    await t.service(`select public.finish_upload($1, $2)`, [ticket, `sub/${ID}/${ticket}`]);
    expect(
      await one(
        t.owner<{ used_bytes: number }>(
          `select used_bytes from public.learner_quota where learner_id = $1`,
          [learner]
        )
      )
    ).toEqual({ used_bytes: 1200 });
    // Not another teacher, and not the learner (they didn't hand this one in).
    await expect(
      t.as(
        OTHER_TEACHER,
        `select public.begin_upload($1, 'code', 8, 'application/json', 10, $2, '{}'::jsonb)`,
        [ID, SHA]
      )
    ).rejects.toThrow(/Not your submission/);
    await expect(
      asLearner(
        learner,
        `select public.begin_upload($1, 'code', 8, 'application/json', 10, $2, '{}'::jsonb)`,
        [ID, SHA]
      )
    ).rejects.toThrow(/Not your submission/);
  });
});

describe('Collect mode as a sub-switch (migration 0422, modules MOD-g4l)', () => {
  const collect = (cls: string, id: string) =>
    t.as<{ v: number }>(
      TEACHER,
      `select public.collect_hand_in($1, 'p1-gear-01', $2, $3::uuid[], now(), true,
         '[]'::jsonb, 0) as v`,
      [id, cls, `{${learner}}`]
    );

  it('off for the platform, the school or the class, Collect is refused; nothing is lost', async () => {
    const { cls, org } = await one(
      t.owner<{ cls: string; org: string }>(
        `select c.id as cls, c.organisation_id as org from public.class_learners cl
           join public.classes c on c.id = cl.class_id where cl.learner_id = $1`,
        [learner]
      )
    );
    expect(await collect(cls, ID)).toEqual([{ v: 1 }]);
    const off = async (level: string, extra: string, values: unknown[]) => {
      await t.owner(
        `insert into public.module_sub_values (sub, level, ${extra} is_on, reason)
         values ('submissions.collect', $1, ${values.map((_, i) => `$${i + 2},`).join(' ')}
           false, 'Paused for testing')`,
        [level, ...values]
      );
      await expect(collect(cls, 'b'.repeat(64))).rejects.toThrow(/Collect mode is switched off/);
      // The hand-in already collected, sent again from the outbox, still answers.
      expect(await collect(cls, ID)).toEqual([{ v: 1 }]);
      await t.owner(`delete from public.module_sub_values where sub = 'submissions.collect'`);
    };
    await off('platform', '', []);
    await off('organisation', 'organisation_id,', [org]);
    await off('unit', 'organisation_id, unit_kind, unit_id,', [org, 'class', cls]);
    expect(await collect(cls, 'b'.repeat(64))).toEqual([{ v: 2 }]);
  });

  it('a learner’s own hand-in is not Collect and still goes while it is off', async () => {
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('submissions.collect', 'platform', false, 'Paused for testing')`
    );
    expect(await handIn(learner)).toEqual([{ v: 1 }]);
  });
});

describe('photos in hand-ins as a sub-switch (migration 0465, modules MOD-g4aj)', () => {
  const photo = async (position: number) => {
    const [{ ticket }] = (await asLearner<{ ticket: string }>(
      learner,
      `select public.begin_upload($1, 'photo', $2, 'image/webp', 900, $3, $4::jsonb) as ticket`,
      [ID, position, SHA, JSON.stringify({ face_check: 'passed', description: 'The robot' })]
    )) as [{ ticket: string }];
    return t.service<{ k: string }>(`select public.finish_upload($1, $2) as k`, [
      ticket,
      `sub/${ID}/${ticket}`
    ]);
  };
  const offFor = (level: string, extra: string, values: unknown[]) =>
    t.owner(
      `insert into public.module_sub_values (sub, level, ${extra} is_on, reason)
       values ('submissions.photos', $1, ${values.map((_, i) => `$${i + 2},`).join(' ')}
         false, 'Paused for testing')`,
      [level, ...values]
    );

  it('off for the platform or the school, a new photo is refused; photos already in stay', async () => {
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.learner_school($1)`, [
        learner
      ])
    );
    await handIn(learner, ID, 4);
    expect(await photo(8)).toHaveLength(1);
    await offFor('platform', '', []);
    await expect(photo(9)).rejects.toThrow(/Photos in hand-ins are switched off/);
    await t.owner(`delete from public.module_sub_values where sub = 'submissions.photos'`);
    await offFor('organisation', 'organisation_id,', [org]);
    await expect(photo(9)).rejects.toThrow(/Photos in hand-ins are switched off/);
    // Code still goes, and the photo already handed in is kept.
    expect(await begin(learner)).toHaveLength(1);
    expect(
      await t.owner(
        `select count(*)::int as n from public.submission_items
          where submission_id = $1 and type = 'photo'`,
        [ID]
      )
    ).toEqual([{ n: 1 }]);
    await t.owner(`delete from public.module_sub_values where sub = 'submissions.photos'`);
    expect(await photo(9)).toHaveLength(1);
  });

  it('another school switching photos off does not stop this learner', async () => {
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.learner_school($1)`, [
        other
      ])
    );
    await offFor('organisation', 'organisation_id,', [org]);
    await handIn(learner, ID, 2);
    expect(await photo(8)).toHaveLength(1);
  });
});

describe('photos per hand-in as a module limit (migration 0546, modules MOD-g4bj)', () => {
  const ticket = (position: number, who = learner, id = ID) =>
    asLearner<{ ticket: string }>(
      who,
      `select public.begin_upload($1, 'photo', $2, 'image/webp', 900, $3, $4::jsonb) as ticket`,
      [id, position, SHA, JSON.stringify({ face_check: 'passed', description: 'The robot' })]
    );
  const limit = (level: string, org: string | null, value: number) =>
    t.as(
      ROOT,
      `select public.set_module_limit('submissions.photos_per_hand_in', $1, null, $2, null, null, $3, 'Less data on phones')`,
      [level, org, value]
    );
  const rules = (who: string) =>
    asLearner<{ max_photos: number }>(who, `select max_photos from public.my_photo_rules()`);

  beforeEach(async () => {
    await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  });

  it('five by default; the school’s tighter value stops one more photo and the phone is told', async () => {
    expect(await rules(learner)).toEqual([{ max_photos: 5 }]);
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.learner_school($1)`, [
        learner
      ])
    );
    await limit('organisation', org, 2);
    expect(await rules(learner)).toEqual([{ max_photos: 2 }]);
    // Another school's learner keeps the platform's five.
    expect(await rules(other)).toEqual([{ max_photos: 5 }]);
    await handIn(learner, ID, 3);
    expect(await ticket(8)).toHaveLength(1);
    expect(await ticket(9)).toHaveLength(1);
    // The same photo sent again to its place is not one more.
    expect(await ticket(9)).toHaveLength(1);
    await expect(ticket(10)).rejects.toThrow(/photos: at most 2 in one hand-in/);
    // The program still goes.
    expect(await begin(learner)).toHaveLength(1);
  });

  it('the platform value applies everywhere, and the bounds are kept', async () => {
    await limit('platform', null, 1);
    expect(await rules(other)).toEqual([{ max_photos: 1 }]);
    await handIn(other, ID, 2);
    expect(await ticket(8, other)).toHaveLength(1);
    await expect(ticket(9, other)).rejects.toThrow(/at most 1/);
    await expect(limit('platform', null, 0)).rejects.toThrow();
    await expect(limit('platform', null, 6)).rejects.toThrow();
  });
});

describe('submissions as a module (migration 0182, modules MOD-14, MOD-15)', () => {
  it('a school with submissions off refuses new hand-ins and keeps the old ones', async () => {
    const { class_id: cls } = await one(
      t.owner<{ class_id: string }>(
        `select id as class_id from public.classes where enrol_token = $1`,
        [classToken]
      )
    );
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [cls, learner]
    );
    await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.classes where id = $1`, [
        cls
      ])
    );
    const set = (state: string) =>
      t.as(ROOT, `select public.set_module_org_setting($1, 'submissions', $2, $3)`, [
        org,
        state,
        'Not in this school’s package'
      ]);
    expect(await handIn(learner)).toEqual([{ v: 1 }]);
    await set('off');
    await expect(handIn(learner, 'b'.repeat(64))).rejects.toThrow(/not switched on/);
    // The same hand-in sent again still answers with its version; nothing is deleted.
    expect(await handIn(learner)).toEqual([{ v: 1 }]);
    // The other school carries on.
    expect(await handIn(other, 'c'.repeat(64))).toEqual([{ v: 1 }]);
    await set('default');
    expect(await handIn(learner, 'b'.repeat(64))).toEqual([{ v: 2 }]);
  });
});
