// Marks in the database (assessment ASM-5b, FR-M1–M4; migrations 0087, 0088): marks per question,
// rubric criterion or checklist criterion worked out on the server as the engine does, only on
// authenticated evidence, excused and missing non-submissions, the Staff ID and history, offline
// saves that never overwrite a newer mark, and release only with feedback.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const PRINCIPAL = '00000000-0000-4000-8000-000000000012';
const TEACHER = '00000000-0000-4000-8000-000000000013';
const DH = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000015';
const VERIFIER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let school: string;
let cls: string;
let task: string;
let programme: string;
let kids: string[];
let k0 = '';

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

const SLOTS = [
  { id: 't1-practical', term: 1, type: 'practical', share: 7.5, title: 'Crank rhino', week: 8 }
];
const EVIDENCE = {
  code: 'off',
  photos: { min: 1, max: 3 },
  notes: 'required',
  answer_sheet: 'off'
};

const allocate = (
  mode: 'individual' | 'pairs' | 'groups',
  learners: string[] | null,
  groups: string[][] | null,
  opens = "now() - interval '1 hour'",
  due = "now() + interval '7 days'"
) =>
  one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.allocate_task($1, $2, $3, $4, $5, ${opens}, ${due}) as id`,
      [task, cls, mode, learners, groups === null ? null : JSON.stringify(groups)]
    )
  );
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [PRINCIPAL]: 'principal@example.org',
    [TEACHER]: 'teacher@example.org',
    [DH]: 'dh@example.org',
    [PARENT]: 'parent@example.org',
    [VERIFIER]: 'verifier@example.org'
  });
  for (const u of [ADMIN, PRINCIPAL, TEACHER, DH, PARENT])
    await t.as(u, `select public.touch_adult()`);
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  ({ id: school } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456',
         null) as id`
    )
  ));
  await t.as(ADMIN, `select public.add_staff($1, $2, 'principal')`, [school, PRINCIPAL]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'dh')`, [school, DH]);
  await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [school]);
  await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
  ({ id: programme } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.save_programme($1, 2027, 5, 'intermediate', '0.1', 'caps-2025', $2) as id`,
      [school, JSON.stringify(SLOTS)]
    )
  ));
  await t.as(TEACHER, `select public.submit_programme($1)`, [programme]);
  await t.as(DH, `select public.approve_programme($1)`, [programme]);
  ({ id: task } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.save_task($1, 't1-practical', 'Crank rhino build', array['R.5'], 'Mechanisms',
         20, 90, 'Build a rhino whose head nods when you turn the crank.',
         'Award 2 marks for a working crank.', null, 'p1-crank-01', $2, null, 'en') as id`,
      [programme, JSON.stringify(EVIDENCE)]
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  kids = [];
  for (const name of ['Thandi R', 'Sipho M', 'Lindi K', 'Ayanda N'])
    kids.push(
      (
        await one(
          t.as<{ id: string }>(
            PARENT,
            `select public.enrol_child($1, $2, 5, 'rocket', 'en', '1.1', 'female') as id`,
            [enrol_token, name]
          )
        )
      ).id
    );
  [k0] = kids as [string];
});

const approveTask = async () => {
  await t.as(TEACHER, `select public.submit_task($1)`, [task]);
  await t.as(DH, `select public.moderate_task($1, true, null)`, [task]);
};

const ID1 = 'a'.repeat(64);
const SHA = 'f'.repeat(64);
const notes = [{ type: 'notes', prompt: 'made', body: 'A rhino that nods.' }];
const handIn = (who: string, id: string, alloc: string, items: unknown[] = notes, files = 1) =>
  asLearner<{ version: number; late: boolean }>(
    who,
    `select * from public.hand_in_task($1, $2, now(), $3::jsonb, $4)`,
    [id, alloc, JSON.stringify(items), files]
  );
const begin = (who: string, id: string, type: string, source = 'camera') =>
  asLearner<{ ticket: string }>(
    who,
    `select public.begin_upload($1, $2, 8, $3, 1000, $4, $5::jsonb) as ticket`,
    [
      id,
      type,
      type === 'photo' ? 'image/webp' : 'application/json',
      SHA,
      JSON.stringify(
        type === 'photo'
          ? { face_check: 'passed', description: 'The rhino from the side', source }
          : { runs: true, source: 'editor' }
      )
    ]
  );
const finish = async (who: string, id: string, type: string) => {
  const [row] = await begin(who, id, type);
  await t.service(`select public.finish_upload($1, $2)`, [row?.ticket, `sub/${id}/${row?.ticket}`]);
};

const ready = async (opens = "now() - interval '1 hour'", due = "now() + interval '7 days'") => {
  await approveTask();
  await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
  return (await allocate('individual', null, null, opens, due)).id;
};

const save = (
  alloc: string,
  learner: string,
  base: number,
  status: 'marked' | 'excused' | 'missing',
  scores: unknown,
  reason: string | null = null,
  feedback: string | null = null,
  who = TEACHER
) =>
  t.as<{ version: number; percent: number | null }>(
    who,
    `select * from public.save_mark($1, $2, $3, $4, $5::jsonb, $6, $7, now())`,
    [
      alloc,
      learner,
      base,
      status,
      scores === null ? null : JSON.stringify(scores),
      reason,
      feedback
    ]
  );
const marks = (questions: number[]) => ({ kind: 'marks', marks: questions });

describe('marks in the database (ASM-5b)', () => {
  it('marks only on authenticated evidence, worked out on the server as the engine does', async () => {
    const [, k1, k2] = kids as [string, string, string];
    const alloc = await ready();
    await expect(save(alloc, k0, 0, 'marked', marks([5]), null, null, DH)).rejects.toThrow(
      /class's teacher/
    );
    // k0 has handed in but it isn't authenticated yet.
    await handIn(k0, ID1, alloc);
    await expect(save(alloc, k0, 0, 'marked', marks([5]))).rejects.toThrow(/authenticate/);
    await finish(k0, ID1, 'photo');
    await t.as(TEACHER, `select public.lock_hand_in($1)`, [ID1]);
    // The task is out of 20.
    await expect(save(alloc, k0, 0, 'marked', marks([15, 6]))).rejects.toThrow(/more than/);
    await expect(save(alloc, k0, 0, 'marked', { kind: 'rubric', levels: [4, 4] })).rejects.toThrow(
      /marked out of 20/
    );
    expect(await save(alloc, k0, 0, 'marked', marks([12, 3.5]))).toEqual([
      { version: 1, percent: 77.5 }
    ]);
    // A paper test with no hand-in can be marked; excused needs a reason type.
    expect(await save(alloc, k1, 0, 'marked', marks([10]))).toMatchObject([{ version: 1 }]);
    await expect(save(alloc, k2, 0, 'excused', null)).rejects.toThrow(/reason type/);
    expect(await save(alloc, k2, 0, 'excused', null, 'illness')).toEqual([
      { version: 1, percent: null }
    ]);

    const rows = await t.as<{ nickname: string; status: string; staff_code: string }>(
      TEACHER,
      `select nickname, status, staff_code, submission_id from public.task_marks_for($1)`,
      [alloc]
    );
    expect(rows).toHaveLength(4);
    expect(rows.find((r) => r.nickname === 'Thandi R')).toMatchObject({
      status: 'marked',
      submission_id: ID1
    });
    expect(rows.filter((r) => r.status).every((r) => /^RFS-/.test(r.staff_code))).toBe(true);
    // How the markbook marks it (0088): out of 20, for the class's staff only.
    expect(
      await t.as(TEACHER, `select title, marks, rubric_id, slot_id from public.task_marking($1)`, [
        alloc
      ])
    ).toEqual([
      { title: 'Crank rhino build', marks: 20, rubric_id: null, slot_id: 't1-practical' }
    ]);
    await expect(t.as(DH, `select * from public.task_marking($1)`, [alloc])).rejects.toThrow(
      /class's teacher/
    );
    // The audit log keeps who and which version, never the mark or the reason.
    const audit = await t.service<{ after: unknown }>(
      `select after from public.audit_log where action = 'mark.save'`
    );
    expect(audit).toHaveLength(3);
    // Random staff codes can contain "77", so look for the mark itself (77.5) and its keys.
    expect(JSON.stringify(audit)).not.toMatch(/77\.5|"percent"|"reason"|illness/);
  });

  it('keeps every version and never overwrites a newer mark saved offline elsewhere', async () => {
    const alloc = await ready();
    await save(alloc, k0, 0, 'missing', null);
    expect(await save(alloc, k0, 1, 'marked', marks([20]))).toMatchObject([{ version: 2 }]);
    // A second phone still holds version 1.
    await expect(save(alloc, k0, 1, 'marked', marks([2]))).rejects.toThrow(/newer mark/);
    expect(
      await t.owner(`select version, status from public.task_mark_history order by version`)
    ).toEqual([{ version: 1, status: 'missing' }]);
    await expect(save(alloc, k0, 2, 'missing', marks([2]))).rejects.toThrow(/only a marked/);
  });

  it('rubrics and checklists, as the school’s rubric says', async () => {
    const { id: rubric } = await one(
      t.as<{ id: string }>(
        TEACHER,
        `select public.save_school_rubric($1, null, 'checklist', 'Our checklist', null, $2::jsonb,
           'en') as id`,
        [
          school,
          JSON.stringify([
            { name: 'Builds it', levels: [] },
            { name: 'Tests it', levels: [] },
            { name: 'Explains it', levels: [] }
          ])
        ]
      )
    );
    await t.owner(
      `update public.assessment_tasks set school_rubric_id = $1, marks = null where id = $2`,
      [rubric, task]
    );
    const alloc = await ready();
    await expect(
      save(alloc, k0, 0, 'marked', { kind: 'checklist', seen: [true, false] })
    ).rejects.toThrow(/every criterion/);
    await expect(save(alloc, k0, 0, 'marked', marks([1]))).rejects.toThrow(/uses a checklist/);
    expect(
      await save(alloc, k0, 0, 'marked', { kind: 'checklist', seen: [true, false, true] })
    ).toEqual([{ version: 1, percent: 66.6667 }]);
    expect(
      await t.as(
        TEACHER,
        `select marks, school_rubric_kind, school_criteria from public.task_marking($1)`,
        [alloc]
      )
    ).toMatchObject([{ marks: null, school_rubric_kind: 'checklist' }]);
  });

  it('releases marks only once every marked learner has feedback; learners see only released ones', async () => {
    const [, k1] = kids as [string, string];
    const alloc = await ready();
    await save(
      alloc,
      k0,
      0,
      'marked',
      marks([16]),
      null,
      'A clear plan; test the crank next time.'
    );
    await save(alloc, k1, 0, 'marked', marks([8]));
    expect(await asLearner(k0, `select percent from public.my_marks()`)).toEqual([]);
    await expect(t.as(TEACHER, `select public.release_marks($1)`, [alloc])).rejects.toThrow(
      /1 marked learner/
    );
    await save(alloc, k1, 1, 'marked', marks([8]), null, 'Good start; finish the head.');
    expect(await t.as(TEACHER, `select public.release_marks($1) as n`, [alloc])).toEqual([
      { n: 2 }
    ]);
    expect(
      await asLearner(k0, `select title, status, percent, feedback from public.my_marks()`)
    ).toEqual([
      {
        title: 'Crank rhino build',
        status: 'marked',
        percent: 80,
        feedback: 'A clear plan; test the crank next time.'
      }
    ]);
    // A change after release stays released and is kept in the history.
    await save(alloc, k0, 1, 'marked', marks([17]), null, 'Re-marked.');
    expect(await asLearner(k0, `select percent from public.my_marks()`)).toEqual([{ percent: 85 }]);
  });

  it('gives the class’s staff every mark by slot for term and year marks (ASM-5c2)', async () => {
    const [, k1] = kids as [string, string];
    const alloc = await ready();
    await save(alloc, k0, 0, 'marked', marks([16]));
    await save(alloc, k1, 0, 'excused', null, 'illness');
    const rows = await t.as<{ learner_id: string; slot_id: string | null; status: string | null }>(
      TEACHER,
      `select learner_id, slot_id, status, percent, released from public.class_marks($1)`,
      [cls]
    );
    expect(rows.find((r) => r.learner_id === k0)).toMatchObject({
      slot_id: 't1-practical',
      status: 'marked',
      percent: 80,
      released: false
    });
    expect(rows.find((r) => r.learner_id === k1)).toMatchObject({ status: 'excused' });
    expect(rows.length).toBe(kids.length);
    await expect(t.as(DH, `select * from public.class_marks($1)`, [cls])).rejects.toThrow(
      /only the class/
    );
  });

  it('signs off a task once all are marked; then a change needs a reason and another SMT member (ASM-6a)', async () => {
    const [, k1] = kids as [string, string];
    const alloc = await ready();
    const now = Math.floor(Date.now() / 1000);
    const recent = { signedInAt: now - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    await t.as(PRINCIPAL, `select public.touch_adult('Peter Khumalo')`);
    await save(alloc, k0, 0, 'marked', marks([16]));
    const sign = (who: string, name: string, opts: { signedInAt?: number } = recent) =>
      t.as(who, `select public.sign_off_marks($1, $2) as at`, [alloc, name], opts);
    await expect(sign(TEACHER, 'x')).rejects.toThrow(/only a DH/);
    await expect(sign(DH, 'Nomsa Dlamini', { signedInAt: now - 86400 })).rejects.toThrow(
      /recent sign-in/
    );
    await expect(sign(DH, 'Nomsa D')).rejects.toThrow(/type your name/);
    await expect(sign(DH, 'nomsa dlamini ')).rejects.toThrow(/learner\(s\) still to mark/);
    for (const k of kids.slice(1)) await save(alloc, k, 0, 'missing', null);
    await sign(DH, 'nomsa dlamini ');
    await expect(sign(DH, 'Nomsa Dlamini')).rejects.toThrow(/already signed off/);

    // Saving as usual is refused; a change needs why and is waiting until approved.
    await expect(save(alloc, k0, 1, 'marked', marks([18]))).rejects.toThrow(/signed off/);
    const ask = (why: string) =>
      t.as<{ id: string }>(
        TEACHER,
        `select public.request_mark_change($1, $2, 1, 'marked', $3, null, null, $4) as id`,
        [alloc, k1, JSON.stringify(marks([12])), why]
      );
    await expect(ask('late')).rejects.toThrow(/say why/);
    const [{ id } = { id: '' }] = await ask('Found the hand-in in the wrong pile.');
    expect(
      await t.as(TEACHER, `select waiting from public.task_signoff_state($1)`, [alloc])
    ).toEqual([{ waiting: [k1] }]);
    expect(
      await t.as(
        DH,
        `select title, nickname, old_status, percent, why, mine from public.school_mark_changes($1)`,
        [school]
      )
    ).toEqual([
      {
        title: 'Crank rhino build',
        nickname: expect.any(String),
        old_status: 'missing',
        percent: 60,
        why: 'Found the hand-in in the wrong pile.',
        mine: false
      }
    ]);
    await expect(
      t.as(DH, `select public.decide_mark_change($1, true)`, [id], { signedInAt: now - 86400 })
    ).rejects.toThrow(/recent sign-in/);
    await t.as(PRINCIPAL, `select public.decide_mark_change($1, true)`, [id], recent);
    expect(
      await t.owner(
        `select m.status, m.percent::float8 as percent, m.version,
            (select h.status from public.task_mark_history h
              where h.allocation_id = m.allocation_id and h.learner_id = m.learner_id
              order by h.version desc limit 1) as was
           from public.task_marks m where m.allocation_id = $1 and m.learner_id = $2`,
        [alloc, k1]
      )
    ).toEqual([{ status: 'marked', percent: 60, version: 2, was: 'missing' }]);
    await expect(
      t.as(PRINCIPAL, `select public.decide_mark_change($1, false)`, [id], recent)
    ).rejects.toThrow(/already decided/);
    expect(
      await t.as(
        DH,
        `select given, marked, signed_staff is not null as signed from public.school_signoffs($1)`,
        [school]
      )
    ).toEqual([{ given: kids.length, marked: kids.length, signed: true }]);
    // The audit log keeps no marks.
    const audit = await t.owner<{ d: string }>(
      `select coalesce(after::text, '') as d from public.audit_log where action like 'mark.%'`
    );
    expect(audit.every((r) => !/percent|scores|wrong pile/.test(r.d))).toBe(true);
  });

  it('gives the certificate service the record sheet only while named_records is on; logged (ASM-6b2)', async () => {
    const alloc = await ready();
    await save(alloc, k0, 0, 'marked', marks([16]));
    const rows = (who: string) =>
      t.service<{ learner_code: string; results: { title: string; percent: number | null }[] }>(
        `select learner_code, results from public.record_sheet_rows($1, $2)`,
        [cls, who]
      );
    await expect(rows(TEACHER)).rejects.toThrow(/switched off/);
    await t.as(
      ROOT,
      `select public.record_legal_signoff('named_records', 'Signed 2027-01-10 by counsel')`
    );
    await t.as(ROOT, `select public.set_legal_switch('named_records', true)`);
    await expect(rows(PARENT)).rejects.toThrow(/only the class/);
    const sheet = await rows(TEACHER);
    expect(sheet).toHaveLength(kids.length);
    expect(sheet.every((r) => /^RFA-/.test(r.learner_code))).toBe(true);
    expect(sheet.flatMap((r) => r.results.map((x) => x.title))).toContain('Crank rhino build');
    expect(await rows(DH)).toHaveLength(kids.length);
    expect(
      await t.owner(`select kind, names_printed from public.named_prints order by id`)
    ).toEqual([
      { kind: 'record_sheet', names_printed: kids.length },
      { kind: 'record_sheet', names_printed: kids.length }
    ]);
    await expect(
      t.as(TEACHER, `select * from public.record_sheet_rows($1, $2)`, [cls, TEACHER])
    ).rejects.toThrow(/permission denied/);
    await t.as(ROOT, `select public.set_legal_switch('named_records', false)`);
    await expect(rows(TEACHER)).rejects.toThrow(/switched off/);
  });
  it('keeps admission numbers locked and prints the SA-SAMS sheet only while named_records is on (ASM-6b3)', async () => {
    const alloc = await ready();
    await save(alloc, k0, 0, 'marked', marks([16]));
    const ID = '99999999-9999-4999-8999-999999999999';
    const setNumber = (who: string, number: string | null, id = ID) =>
      t.service(`select public.set_admission_number($1, $2, $3, $4, decode($5, 'hex'), 1)`, [
        cls,
        k0,
        who,
        id,
        number
      ]);
    const state = (who: string) =>
      t.as<{ learner_id: string; has_number: boolean }>(
        who,
        `select learner_id, has_number from public.class_admission_state($1)`,
        [cls]
      );
    // Off until the lawyer signs off.
    await expect(setNumber(TEACHER, '0102')).rejects.toThrow(/switched off/);
    await t.as(
      ROOT,
      `select public.record_legal_signoff('named_records', 'Signed 2027-01-10 by counsel')`
    );
    await t.as(ROOT, `select public.set_legal_switch('named_records', true)`);
    // The school hasn't chosen to keep them.
    await expect(setNumber(TEACHER, '0102')).rejects.toThrow(/does not keep/);
    await t.as(PRINCIPAL, `select public.set_admission_numbers($1, true)`, [school]);
    await expect(setNumber(PARENT, '0102')).rejects.toThrow(/only the class/);
    await setNumber(TEACHER, '0102');
    expect((await state(TEACHER)).filter((r) => r.has_number).map((r) => r.learner_id)).toEqual([
      k0
    ]);
    await expect(state(PARENT)).rejects.toThrow(/only the class/);
    // Only the service writes or reads them; nobody reads the table.
    await expect(t.as(TEACHER, `select * from public.admission_numbers`)).rejects.toThrow(
      /permission denied/
    );
    const rows = (who: string) =>
      t.service<{ learner_id: string; admission_id: string | null; admission_key: number | null }>(
        `select learner_id, admission_id, admission_key from public.sa_sams_rows($1, $2)`,
        [cls, who]
      );
    const sheet = await rows(DH);
    expect(sheet).toHaveLength(kids.length);
    expect(sheet.find((r) => r.learner_id === k0)).toMatchObject({
      admission_id: ID,
      admission_key: 1
    });
    await expect(rows(PARENT)).rejects.toThrow(/only the class/);
    expect(await t.owner(`select kind from public.named_prints`)).toEqual([{ kind: 'sa_sams' }]);
    // The SA-SAMS sheet as a sub-switch (migration 0426, modules MOD-g4p): off, no rows and nothing
    // printed; on again, the sheet comes back.
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('formal_assessment.sa_sams', 'platform', false, 'Paused for testing')`
    );
    await expect(rows(DH)).rejects.toThrow(/SA-SAMS sheet is switched off/);
    await t.owner(`delete from public.module_sub_values where sub = 'formal_assessment.sa_sams'`);
    expect(await rows(DH)).toHaveLength(kids.length);
    // A key rotation sees them.
    expect(
      await t.service(`select kind from public.names_to_rekey(2, 10) where kind = 'admission'`)
    ).toEqual([{ kind: 'admission' }]);
    // Turning the choice off deletes them.
    await t.as(PRINCIPAL, `select public.set_admission_numbers($1, false)`, [school]);
    expect(await t.owner(`select count(*)::int as n from public.admission_numbers`)).toEqual([
      { n: 0 }
    ]);
    // Removing one with a null number.
    await t.as(PRINCIPAL, `select public.set_admission_numbers($1, true)`, [school]);
    await setNumber(TEACHER, '0304');
    await setNumber(TEACHER, null);
    expect(await t.owner(`select count(*)::int as n from public.admission_numbers`)).toEqual([
      { n: 0 }
    ]);
    await t.as(ROOT, `select public.set_legal_switch('named_records', false)`);
    await expect(rows(TEACHER)).rejects.toThrow(/switched off/);
  });

  it('moderates a sample by people, in its own layer; sign-off waits for the changes (ASM-6c1)', async () => {
    const [, k1] = kids as [string, string];
    const alloc = await ready();
    const now = Math.floor(Date.now() / 1000);
    const recent = { signedInAt: now - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    // k0 hands in and is marked on authenticated evidence; the others are marked on paper.
    await handIn(k0, ID1, alloc);
    await finish(k0, ID1, 'photo');
    await t.as(TEACHER, `select public.lock_hand_in($1)`, [ID1]);
    await save(alloc, k0, 0, 'marked', marks([16]));
    for (const k of kids.slice(1)) await save(alloc, k, 0, 'marked', marks([10]));

    // The class's teacher can't moderate their own marks; a parent can't either.
    await expect(
      t.as(TEACHER, `select * from public.moderation_candidates($1)`, [alloc])
    ).rejects.toThrow(/doesn't teach/);
    expect(
      await t.as(DH, `select count(*)::int as n from public.moderation_candidates($1)`, [alloc])
    ).toEqual([{ n: kids.length }]);
    // Before moderation the DH doesn't see the hand-in.
    expect(await t.as(DH, `select id from public.submissions where id = $1`, [ID1])).toEqual([]);
    const start = (sample: string[]) =>
      t.as<{ id: string }>(DH, `select public.start_moderation($1, $2::uuid[]) as id`, [
        alloc,
        sample
      ]);
    await expect(start([])).rejects.toThrow(/choose marked learners/);
    const [{ id } = { id: '' }] = await start([k0, k1]);
    await expect(start([k0])).rejects.toThrow(/already open/);
    // Now the moderator sees the sampled learner's evidence (H-2), and its files.
    expect(await t.as(DH, `select id from public.submissions where id = $1`, [ID1])).toEqual([
      { id: ID1 }
    ]);
    // Sign-off waits while the moderation is open.
    await expect(
      t.as(DH, `select public.sign_off_marks($1, 'Nomsa Dlamini')`, [alloc], recent)
    ).rejects.toThrow(/moderation of this task is open/);

    const mark = (learner: string, percent: number) =>
      t.as(DH, `select public.save_moderation_mark($1, $2, $3, 'Q2 marked too high')`, [
        id,
        learner,
        percent
      ]);
    await expect(mark(kids[2] as string, 50)).rejects.toThrow(/not in the sample/);
    await mark(k0, 70);
    const sign = (outcome: string, opts = recent) =>
      t.as(
        DH,
        `select public.sign_moderation($1, $2, 'Memo applied well; check question 2 for everyone.',
           'Nomsa Dlamini')`,
        [id, outcome],
        opts
      );
    await expect(sign('adjust')).rejects.toThrow(/every learner in the sample/);
    await mark(k1, 50);
    await expect(sign('adjust', { signedInAt: now - 86400 })).rejects.toThrow(/recent sign-in/);
    await sign('adjust');
    await expect(mark(k0, 60)).rejects.toThrow(/already signed/);

    // The teacher's marks are untouched (H-1); both are shown side by side.
    const [mod] = await t.as<{ outcome: string; sample: Record<string, unknown>[] }>(
      TEACHER,
      `select outcome, sample from public.task_moderations($1)`,
      [alloc]
    );
    expect(mod?.outcome).toBe('adjust');
    expect(mod?.sample.find((x) => x['learner_id'] === k0)).toMatchObject({
      percent: 80,
      moderated: 70,
      note: 'Q2 marked too high',
      hand_in_id: ID1
    });
    // Sign-off waits until the teacher confirms the changes.
    await expect(
      t.as(DH, `select public.sign_off_marks($1, 'Nomsa Dlamini')`, [alloc], recent)
    ).rejects.toThrow(/hasn't yet made the changes/);
    expect(await t.as(DH, `select moderation from public.school_signoffs($1)`, [school])).toEqual([
      { moderation: 'waiting' }
    ]);
    await save(alloc, k0, 1, 'marked', marks([14]));
    await expect(t.as(DH, `select public.moderation_done($1)`, [id])).rejects.toThrow(
      /class's teacher/
    );
    await t.as(TEACHER, `select public.moderation_done($1)`, [id]);
    await t.as(DH, `select public.sign_off_marks($1, 'Nomsa Dlamini')`, [alloc], recent);
    // The audit log keeps who and the outcome, never marks or the report.
    const audit = await t.owner<{ d: string }>(
      `select coalesce(after::text, '') as d from public.audit_log where action like 'moderation.%'`
    );
    expect(audit).toHaveLength(3);
    expect(audit.every((r) => !/"percent"|Memo applied|too high/.test(r.d))).toBe(true);
  });

  it('gives moderators outside the school an expiring link, by Learner ID, only while moderator_links is on (ASM-6c2)', async () => {
    const alloc = await ready();
    const now = Math.floor(Date.now() / 1000);
    const recent = { signedInAt: now - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    await handIn(k0, ID1, alloc);
    await finish(k0, ID1, 'photo');
    await t.as(TEACHER, `select public.lock_hand_in($1)`, [ID1]);
    await save(alloc, k0, 0, 'marked', marks([16]));
    for (const k of kids.slice(1)) await save(alloc, k, 0, 'marked', marks([10]));
    const [{ id: mod } = { id: '' }] = await t.as<{ id: string }>(
      DH,
      `select public.start_moderation($1, $2::uuid[]) as id`,
      [alloc, [k0]]
    );
    await t.as(DH, `select public.save_moderation_mark($1, $2, 80, null)`, [mod, k0]);
    await t.as(
      DH,
      `select public.sign_moderation($1, 'accept', 'Well marked against the memo.', 'Nomsa Dlamini')`,
      [mod],
      recent
    );
    const link = (allocs: string[], days = 14) =>
      t.as<{ token: string }>(
        DH,
        `select public.create_moderator_link($1, 'district', $2::uuid[], $3, 'Cluster B') as token`,
        [school, allocs, days]
      );
    await expect(link([alloc])).rejects.toThrow(/switched off/);
    await t.as(
      ROOT,
      `select public.record_legal_signoff('moderator_links', 'Signed 2027-01-10 by counsel')`
    );
    await t.as(ROOT, `select public.set_legal_switch('moderator_links', true)`);
    await expect(link([alloc])).rejects.toThrow(/signed off/);
    await t.as(DH, `select public.sign_off_marks($1, 'Nomsa Dlamini')`, [alloc], recent);
    await expect(link([alloc], 31)).rejects.toThrow(/1 to 30 days/);
    await expect(
      t.as(TEACHER, `select public.create_moderator_link($1, 'district', $2::uuid[], 7, null)`, [
        school,
        [alloc]
      ])
    ).rejects.toThrow(/only a DH/);
    const [{ token } = { token: '' }] = await link([alloc]);
    expect(token).toMatch(/^[\w-]{20,}$/);

    // The moderator's page: Learner IDs and work, never nicknames.
    const [{ pack } = { pack: {} }] = await t.anon<{ pack: Record<string, unknown> }>(
      `select public.moderation_pack($1) as pack`,
      [token]
    );
    const text = JSON.stringify(pack);
    expect(text).not.toMatch(/Thandi|Sipho|Lindi|Ayanda/);
    const [task1] = pack['tasks'] as {
      learners: { learner_code: string; items: unknown[] }[];
      school_moderation: { outcome: string };
    }[];
    expect(task1?.learners).toHaveLength(kids.length);
    expect(task1?.school_moderation.outcome).toBe('accept');
    const code0 = (
      await t.owner<{ c: string }>(`select learner_code as c from public.learners where id = $1`, [
        k0
      ])
    )[0]?.c;
    expect(task1?.learners.find((l) => l.learner_code === code0)?.items).toHaveLength(2);
    await expect(t.anon(`select public.moderation_pack('nope')`)).rejects.toThrow(/expired/);

    // The district moderates a sample in its own layer and signs with name and title.
    await t.anon(`select public.link_moderation_mark($1, $2, $3, 75, 'Fair')`, [
      token,
      alloc,
      code0
    ]);
    await expect(
      t.anon(
        `select public.link_sign_moderation($1, $2, 'accept', 'ok', 'Z Nkosi', 'Subject adviser')`,
        [token, alloc]
      )
    ).rejects.toThrow(/write the report/);
    await t.anon(
      `select public.link_sign_moderation($1, $2, 'accept', 'Marking is consistent with the memo.',
         'Z Nkosi', 'Subject adviser')`,
      [token, alloc]
    );
    // The school sees the district's report; the teacher's marks are untouched.
    const reports = await t.as<{ layer: string; signer: string }>(
      TEACHER,
      `select layer, signer from public.task_moderations($1) order by layer`,
      [alloc]
    );
    expect(reports).toEqual([
      { layer: 'district', signer: 'Z Nkosi, Subject adviser' },
      { layer: 'school', signer: null }
    ]);
    // The files service may open the sampled work's files for the link.
    const [{ key } = { key: '' }] = await t.owner<{ key: string }>(
      `select object_key as key from public.submission_items where submission_id = $1 and object_key is not null`,
      [ID1]
    );
    expect(
      await t.service(`select * from public.moderation_link_files($1, $2::text[])`, [token, [key]])
    ).toHaveLength(1);
    expect(
      await t.as(DH, `select tasks, signed from public.school_moderator_links($1)`, [school])
    ).toEqual([{ tasks: 1, signed: 1 }]);
    // Revoked or switched off: the link stops at once.
    const [{ id: linkId } = { id: '' }] = await t.owner<{ id: string }>(
      `select id from public.moderator_links`
    );
    await t.as(DH, `select public.revoke_moderator_link($1)`, [linkId]);
    await expect(t.anon(`select public.moderation_pack($1)`, [token])).rejects.toThrow(/revoked/);
    const [{ token: token2 } = { token: '' }] = await link([alloc]);
    await t.as(ROOT, `select public.set_legal_switch('moderator_links', false)`);
    await expect(t.anon(`select public.moderation_pack($1)`, [token2])).rejects.toThrow(
      /switched off/
    );
  });

  it('moderation by people is a sub-switch: off, nothing new starts; open work and links carry on (MOD-g4ai)', async () => {
    const alloc = await ready();
    const now = Math.floor(Date.now() / 1000);
    const recent = { signedInAt: now - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    for (const k of kids) await save(alloc, k, 0, 'marked', marks([10]));
    const off = (level: 'platform' | 'organisation') =>
      t.owner(
        `insert into public.module_sub_values (sub, level, is_on, reason, organisation_id)
         values ('formal_assessment.moderation', $1, false, 'Paused for testing', $2)`,
        [level, level === 'organisation' ? school : null]
      );
    const on = () =>
      t.owner(`delete from public.module_sub_values where sub = 'formal_assessment.moderation'`);
    const start = () =>
      t.as<{ id: string }>(DH, `select public.start_moderation($1, $2::uuid[]) as id`, [
        alloc,
        [k0]
      ]);

    await off('platform');
    await expect(start()).rejects.toThrow(/switched off for now/);
    await on();
    await off('organisation');
    await expect(start()).rejects.toThrow(/switched off for now/);
    await on();
    const [{ id } = { id: '' }] = await start();

    // Switched off while a moderation is open: it can still be marked and signed.
    await off('organisation');
    await t.as(DH, `select public.save_moderation_mark($1, $2, 50, null)`, [id, k0]);
    await t.as(
      DH,
      `select public.sign_moderation($1, 'accept', 'Well marked against the memo.', 'Nomsa Dlamini')`,
      [id],
      recent
    );
    await t.as(DH, `select public.sign_off_marks($1, 'Nomsa Dlamini')`, [alloc], recent);

    // No new moderator link while it is off; a link already given keeps working.
    await t.as(
      ROOT,
      `select public.record_legal_signoff('moderator_links', 'Signed 2027-01-10 by counsel')`
    );
    await t.as(ROOT, `select public.set_legal_switch('moderator_links', true)`);
    const link = () =>
      t.as<{ token: string }>(
        DH,
        `select public.create_moderator_link($1, 'district', $2::uuid[], 14, null) as token`,
        [school, [alloc]]
      );
    await expect(link()).rejects.toThrow(/switched off for now/);
    await on();
    const [{ token } = { token: '' }] = await link();
    await off('platform');
    await expect(link()).rejects.toThrow(/switched off for now/);
    const [{ pack } = { pack: {} }] = await t.anon<{ pack: Record<string, unknown> }>(
      `select public.moderation_pack($1) as pack`,
      [token]
    );
    expect(pack['tasks']).toHaveLength(1);
    await on();
  });

  it('builds the teacher file by Learner ID, with intervention notes and moderation (ASM-6d)', async () => {
    const [, k1] = kids as [string, string];
    const alloc = await ready();
    const now = Math.floor(Date.now() / 1000);
    const recent = { signedInAt: now - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    await handIn(k0, ID1, alloc);
    await finish(k0, ID1, 'photo');
    await t.as(TEACHER, `select public.lock_hand_in($1)`, [ID1]);
    await save(alloc, k0, 0, 'marked', marks([16]));
    for (const k of kids.slice(1)) await save(alloc, k, 0, 'marked', marks([10]));
    const [{ id: mod } = { id: '' }] = await t.as<{ id: string }>(
      DH,
      `select public.start_moderation($1, $2::uuid[]) as id`,
      [alloc, [k0]]
    );
    await t.as(DH, `select public.save_moderation_mark($1, $2, 78, null)`, [mod, k0]);
    await t.as(
      DH,
      `select public.sign_moderation($1, 'accept', 'Well marked against the memo.', 'Nomsa Dlamini')`,
      [mod],
      recent
    );

    // Intervention notes: the class's teacher only, for the class's learners.
    const note = (who: string, learner: string, text: string) =>
      t.as<{ id: string }>(who, `select public.add_intervention_note($1, $2, $3) as id`, [
        cls,
        learner,
        text
      ]);
    await expect(note(PARENT, k1, 'Extra practice with gears.')).rejects.toThrow(/class's teacher/);
    await expect(note(TEACHER, k1, 'ok')).rejects.toThrow(/3 to 500/);
    const [{ id: n1 } = { id: '' }] = await note(
      TEACHER,
      k1,
      'Extra practice with gears at break.'
    );
    expect(
      await t.as(TEACHER, `select nickname, note, mine from public.class_intervention_notes($1)`, [
        cls
      ])
    ).toEqual([{ nickname: 'Sipho M', note: 'Extra practice with gears at break.', mine: true }]);

    const file = async (who: string) =>
      (
        await one(
          t.as<{ f: Record<string, unknown> }>(who, `select public.teacher_file($1) as f`, [cls])
        )
      ).f;
    await expect(file(PARENT)).rejects.toThrow(/class's teacher or the school's SMT/);
    const f = await file(TEACHER);
    // Learner IDs only: no nickname or name anywhere in the file.
    expect(JSON.stringify(f)).not.toMatch(/Thandi|Sipho|Lindi|Ayanda/);
    expect(f['school']).toBe('Sizwe Primary');
    expect((f['learners'] as string[]).length).toBe(4);
    const [tk] = f['tasks'] as Record<string, unknown>[];
    expect(tk).toMatchObject({
      slot_id: 't1-practical',
      title: 'Crank rhino build',
      memo: 'Award 2 marks for a working crank.',
      lesson_id: 'p1-crank-01',
      version: 1
    });
    expect(tk?.['approved_by']).toMatch(/^RFS-/);
    expect((tk?.['results'] as unknown[]).length).toBe(4);
    const [m] = tk?.['moderations'] as Record<string, unknown>[];
    expect(m).toMatchObject({ layer: 'school', outcome: 'accept' });
    expect(m?.['sample']).toEqual([expect.objectContaining({ percent: 80, moderated: 78 })]);
    expect(f['interventions']).toEqual([
      expect.objectContaining({ note: 'Extra practice with gears at break.' })
    ]);
    expect(f['opt_in']).toMatchObject({ statement_version: '0.3', formal: true });
    expect((f['programmes'] as Record<string, unknown>[])[0]).toMatchObject({
      year: 2027,
      grade: 5
    });
    // The SMT can open it too; the evidence appendix is for the class's teacher.
    expect(Object.keys(await file(DH))).toContain('tasks');
    expect(
      await t.as(TEACHER, `select learner_code, type from public.teacher_file_evidence($1)`, [cls])
    ).toEqual([
      expect.objectContaining({ type: 'notes' }),
      expect.objectContaining({ type: 'photo' })
    ]);
    await expect(t.as(DH, `select * from public.teacher_file_evidence($1)`, [cls])).rejects.toThrow(
      /class's teacher/
    );

    // Only whoever wrote a note takes it back.
    await expect(t.as(DH, `select public.delete_intervention_note($1)`, [n1])).rejects.toThrow(
      /whoever wrote/
    );
    await t.as(TEACHER, `select public.delete_intervention_note($1)`, [n1]);
    expect(
      await t.as(TEACHER, `select id from public.class_intervention_notes($1)`, [cls])
    ).toEqual([]);
  });

  it('logs irregularities for the SMT only and holds the mark until someone else decides (ASM-6e1)', async () => {
    const [, k1] = kids as [string, string];
    const alloc = await ready();
    const now = Math.floor(Date.now() / 1000);
    const recent = { signedInAt: now - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    await save(alloc, k0, 0, 'marked', marks([16]), null, 'Good build.');
    for (const k of kids.slice(1)) await save(alloc, k, 0, 'marked', marks([10]), null, 'Fine.');
    await t.as(TEACHER, `select public.release_marks($1)`, [alloc]);
    expect(await asLearner(k0, `select percent from public.my_marks()`)).toEqual([{ percent: 80 }]);

    const record = (who: string, learner: string, account: string) =>
      t.as<{ id: string }>(who, `select public.record_irregularity($1, $2, 'copying', $3) as id`, [
        alloc,
        learner,
        account
      ]);
    await expect(record(PARENT, k0, 'Same program as another learner.')).rejects.toThrow(
      /class's teacher or the school's SMT/
    );
    await expect(record(TEACHER, k0, 'Copied')).rejects.toThrow(/as facts/);
    const [{ id } = { id: '' }] = await record(
      TEACHER,
      k0,
      'The program is the same, block for block, as another learner in the class.'
    );
    await expect(record(TEACHER, k0, 'Second report on the same task.')).rejects.toThrow(
      /already open/
    );
    // Held: the learner doesn't see the mark; the teacher sees that it is held, never the log.
    expect(await asLearner(k0, `select percent from public.my_marks()`)).toEqual([]);
    expect(await t.as(TEACHER, `select learner_id from public.held_marks($1)`, [alloc])).toEqual([
      { learner_id: k0 }
    ]);
    await expect(
      t.as(TEACHER, `select * from public.school_irregularities($1)`, [school])
    ).rejects.toThrow(/only the school's SMT/);
    expect(
      await t.as(
        DH,
        `select learner_code, nickname, kind, state, reported_staff from public.school_irregularities($1)`,
        [school]
      )
    ).toEqual([expect.objectContaining({ nickname: 'Thandi R', kind: 'copying', state: 'open' })]);
    // The task can't be signed off while it is open.
    await expect(
      t.as(DH, `select public.sign_off_marks($1, 'Nomsa Dlamini')`, [alloc], recent)
    ).rejects.toThrow(/irregularity on this task is open/);

    // Someone in the SMT other than whoever recorded it decides, with a recent sign-in.
    const decide = (who: string, state: string, opts = recent) =>
      t.as(
        who,
        `select public.decide_irregularity($1, $2, 'Spoke to both learners; work is their own.')`,
        [id, state],
        opts
      );
    await expect(decide(TEACHER, 'cleared')).rejects.toThrow(/only the school's SMT/);
    await expect(decide(DH, 'cleared', { signedInAt: now - 50000 })).rejects.toThrow(
      /recent sign-in/
    );
    await expect(decide(DH, 'open')).rejects.toThrow(/clear or confirm/);
    await decide(DH, 'cleared');
    await expect(decide(PRINCIPAL, 'confirmed')).rejects.toThrow(/has been decided/);
    expect(await asLearner(k0, `select percent from public.my_marks()`)).toEqual([{ percent: 80 }]);
    expect(await t.as(TEACHER, `select learner_id from public.held_marks($1)`, [alloc])).toEqual(
      []
    );

    // The DH who records one can't decide it.
    const [{ id: id2 } = { id: '' }] = await record(
      DH,
      k1,
      'Another learner did the build while this learner watched.'
    );
    await expect(
      t.as(
        DH,
        `select public.decide_irregularity($1, 'confirmed', 'Confirmed by the committee.')`,
        [id2],
        recent
      )
    ).rejects.toThrow(/someone other than/);
    await t.as(
      PRINCIPAL,
      `select public.decide_irregularity($1, 'confirmed', 'Confirmed: a second opportunity is given.')`,
      [id2],
      recent
    );
    await t.as(DH, `select public.sign_off_marks($1, 'Nomsa Dlamini')`, [alloc], recent);
    // The audit log keeps the kind and the state, never the account or the decision.
    const audit = await t.owner<{ d: string }>(
      `select coalesce(after::text, '') as d from public.audit_log where action like 'assessment.irregularity%'`
    );
    expect(audit).toHaveLength(4);
    expect(audit.every((r) => !/block for block|watched|Spoke|second opportunity/.test(r.d))).toBe(
      true
    );
  });

  it('counts work on paper and on screen for impact reporting (paper use PU-2)', async () => {
    const [, k1] = kids as [string, string, string];
    const alloc = await ready();
    // On screen: k0 hands in and is marked on the hand-in. On paper: k1's paper test.
    await handIn(k0, ID1, alloc);
    await finish(k0, ID1, 'photo');
    await t.as(TEACHER, `select public.lock_hand_in($1)`, [ID1]);
    await save(alloc, k0, 0, 'marked', marks([12, 3.5]));
    await save(alloc, k1, 0, 'marked', marks([10]));
    // An answer sheet typed in from paper, and a teacher's Collect hand-in of paper work.
    await t.owner(
      `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
         built_working, recorded_at)
       values ($1, $2, 'p1-crank-01', 'p1-crank-01-0a1b2c', 5, '{true}', true, now())`,
      ['b'.repeat(64), k1]
    );
    await t.owner(
      `insert into public.submissions (id, context_ref, learner_ids, submitted_by_adult, version,
         recorded_at)
       values ($1, 'p1-crank-01', $2::uuid[], $3, 1, now())`,
      ['c'.repeat(64), [k1], TEACHER]
    );
    await t.service(`select public.build_stats()`);
    const rows = await t.owner<{ measure: string; kind: string; n: number }>(
      `select measure, kind, sum(value)::int as n from public.stats_daily
        where measure in ('work_on_paper', 'work_on_screen')
        group by 1, 2 order by 1, 2`
    );
    expect(rows).toEqual([
      { measure: 'work_on_paper', kind: 'answer_sheet', n: 1 },
      { measure: 'work_on_paper', kind: 'formal_task', n: 1 },
      { measure: 'work_on_paper', kind: 'hand_in', n: 1 },
      { measure: 'work_on_screen', kind: 'formal_task', n: 1 },
      { measure: 'work_on_screen', kind: 'hand_in', n: 1 }
    ]);
    // Rebuilt, not added to, when the nightly build runs again.
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select sum(value)::int as n from public.stats_daily
          where measure in ('work_on_paper', 'work_on_screen')`
      )
    ).toEqual([{ n: 5 }]);
  });

  it('saves subject entries per term and locks the term once a DH signs it off (ASM-7a)', async () => {
    const [, k1] = kids as [string, string];
    const now = Math.floor(Date.now() / 1000);
    const recent = { signedInAt: now - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    const entry = (
      learner: string,
      percent: number,
      code: number,
      comment: string | null,
      who = TEACHER
    ) =>
      t.as(who, `select public.save_subject_entry($1, $2, 2027, 1, $3, $4, $5) as at`, [
        cls,
        learner,
        percent,
        code,
        comment
      ]);
    const sign = (who: string, name: string, opts: { signedInAt?: number } = recent) =>
      t.as(who, `select public.sign_off_term($1, 2027, 1, $2) as at`, [cls, name], opts);
    await expect(entry(k0, 72.25, 6, null, PARENT)).rejects.toThrow(/only the class/);
    await expect(entry(k0, 120, 7, null)).rejects.toThrow(/from 0 to 100/);
    await expect(entry(k0, 72, 8, null)).rejects.toThrow(/from 1 to 7/);
    await expect(entry(k0, 72, 6, 'x'.repeat(301))).rejects.toThrow(/300 characters/);
    await entry(k0, 72.25, 6, '  Strong builder; explain the gears more.  ');
    await entry(k0, 74, 6, 'Strong builder.');
    await expect(sign(TEACHER, 'x')).rejects.toThrow(/only a DH/);
    await expect(sign(DH, 'Nomsa Dlamini', { signedInAt: now - 86400 })).rejects.toThrow(
      /recent sign-in/
    );
    await expect(sign(DH, 'Nomsa D')).rejects.toThrow(/type your name/);
    await expect(sign(DH, 'Nomsa Dlamini')).rejects.toThrow(/no entry yet: 3 learner/);
    expect(
      await t.as(
        DH,
        `select term, learners, entries, signed_at from public.school_term_entries($1)`,
        [school]
      )
    ).toEqual([{ term: 1, learners: 4, entries: 1, signed_at: null }]);
    await expect(
      t.as(TEACHER, `select * from public.school_term_entries($1)`, [school])
    ).rejects.toThrow(/only a DH/);
    await entry(k1, 45, 3, null);
    for (const k of kids.slice(2)) await entry(k, 30, 2, null);
    await sign(DH, ' nomsa dlamini');
    await expect(sign(DH, 'Nomsa Dlamini')).rejects.toThrow(/already signed off/);
    await expect(entry(k0, 80, 7, null)).rejects.toThrow(/term is locked/);
    // Another term is still open.
    await t.as(TEACHER, `select public.save_subject_entry($1, $2, 2027, 2, 50, 4, null)`, [
      cls,
      k0
    ]);
    const rows = await t.as<{
      term: number;
      percent: number;
      code: number;
      comment: string | null;
      signed: boolean;
    }>(
      DH,
      `select term, percent, code, comment, signed_at is not null as signed
         from public.class_subject_entries($1) where learner_id = $2 order by term`,
      [cls, k0]
    );
    expect(rows).toEqual([
      { term: 1, percent: 74, code: 6, comment: 'Strong builder.', signed: true },
      { term: 2, percent: 50, code: 4, comment: null, signed: false }
    ]);
    await expect(
      t.as(PARENT, `select * from public.class_subject_entries($1)`, [cls])
    ).rejects.toThrow(/only the class/);
    // The audit log keeps no marks or comments.
    const audit = await t.owner<{ d: string }>(
      `select coalesce(after::text, '') as d from public.audit_log where action = 'term.signoff'`
    );
    expect(audit).toHaveLength(1);
    expect(audit.every((r) => !/percent|Strong/.test(r.d))).toBe(true);
  });

  it('shows signed-off entries to the learner and their parent, with a link in the inbox (ASM-7b)', async () => {
    const [, k1] = kids as [string, string];
    const recent = { signedInAt: Math.floor(Date.now() / 1000) - 60 };
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    for (const [i, k] of kids.entries())
      await t.as(TEACHER, `select public.save_subject_entry($1, $2, 2027, 1, $3, $4, $5)`, [
        cls,
        k,
        40 + i * 10,
        3 + i,
        i === 0 ? 'Strong builder.' : null
      ]);
    const mine = () =>
      asLearner<{ nickname: string; term: number; percent: number; code: number }>(
        k0,
        `select nickname, term, percent, code from public.my_subject_entries()`
      );
    // Nothing shows, and no message is sent, before the sign-off.
    expect(await mine()).toEqual([]);
    expect(await t.as(PARENT, `select * from public.my_subject_entries()`)).toEqual([]);
    await t.as(DH, `select public.sign_off_term($1, 2027, 1, 'Nomsa Dlamini')`, [cls], recent);
    expect(await mine()).toEqual([{ nickname: 'Thandi R', term: 1, percent: 40, code: 3 }]);
    const parent = await t.as<{ learner_id: string; comment: string | null; school: string }>(
      PARENT,
      `select learner_id, comment, school from public.my_subject_entries()`
    );
    expect(parent).toHaveLength(kids.length);
    expect(parent.find((r) => r.learner_id === k0)).toMatchObject({
      comment: 'Strong builder.',
      school: 'Sizwe Primary'
    });
    // Another learner never sees k0's entry; the teacher sees none through this view.
    expect(await asLearner(k1, `select learner_id from public.my_subject_entries()`)).toEqual([
      { learner_id: k1 }
    ]);
    expect(await t.as(TEACHER, `select * from public.my_subject_entries()`)).toEqual([]);
    // One message per child, carrying only the school and term, in the class's language.
    const msgs = await t.owner<{ body: string; language: string }>(
      `select body, language from public.parent_messages where kind = 'report' and user_id = $1`,
      [PARENT]
    );
    expect(msgs).toHaveLength(kids.length);
    expect(msgs.every((m) => m.body === 'Sizwe Primary · 1 · 2027' && m.language === 'en')).toBe(
      true
    );
  });

  it('counts formal assessment into impact reporting, never a mark (ASM-7c)', async () => {
    const alloc = await ready();
    await save(alloc, k0, 0, 'marked', marks([16]));
    for (const k of kids.slice(1)) await save(alloc, k, 0, 'missing', null);
    await t.as(DH, `select public.touch_adult('Nomsa Dlamini')`);
    for (const [i, k] of kids.entries())
      await t.as(TEACHER, `select public.save_subject_entry($1, $2, 2027, 1, $3, $4, null)`, [
        cls,
        k,
        i < 2 ? 75 : 45,
        i < 2 ? 6 : 3
      ]);
    await t.as(DH, `select public.sign_off_term($1, 2027, 1, 'Nomsa Dlamini')`, [cls], {
      signedInAt: Math.floor(Date.now() / 1000) - 60
    });
    await t.service(`select public.build_stats()`);
    const rows = await t.owner<{ measure: string; kind: string | null; n: number }>(
      `select measure, kind, sum(value)::int as n from public.stats_daily
        where measure like 'formal_%' group by 1, 2 order by 1, 2`
    );
    expect(rows).toEqual([
      { measure: 'formal_codes', kind: 'code_six', n: 2 },
      { measure: 'formal_codes', kind: 'code_three', n: 2 },
      { measure: 'formal_tasks_given', kind: null, n: kids.length },
      { measure: 'formal_tasks_marked', kind: 'marked', n: 1 },
      { measure: 'formal_tasks_marked', kind: 'missing', n: 3 }
    ]);
    // Counts carry no learner, no percentage and no comment.
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'stats_daily'`
    );
    expect(cols.map((c) => c.column_name)).not.toContain('learner_id');
    // Rebuilt, not added to, when the nightly build runs again.
    await t.service(`select public.build_stats()`);
    expect(
      await t.owner(
        `select sum(value)::int as n from public.stats_daily where measure like 'formal_%'`
      )
    ).toEqual([{ n: 12 }]);
  });
});
