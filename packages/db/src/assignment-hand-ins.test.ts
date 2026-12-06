// Handing in a formal task (submissions S3, FR-S9; assessment FR-M2, FR-M3; SUB-3a, migration
// 0084, 0085; Collect for a task SUB-3b3, 0086): the evidence the task asks for, camera-only photos, late by the server clock, no
// resubmission after the due date without a second opportunity, and locking with a hash.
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
const ID2 = 'b'.repeat(64);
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

describe('handing in a formal task (SUB-3a)', () => {
  it('takes only what the task asks for, photos from the camera', async () => {
    await approveTask();
    // Allocated but the brief isn't published: not open.
    const { id: closed } = await allocate('individual', null, null);
    await expect(handIn(k0, ID1, closed)).rejects.toThrow(/isn't open/);
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const alloc = closed;
    await expect(handIn(k0, ID1, alloc, [])).rejects.toThrow(/written notes/);
    await expect(
      handIn(k0, ID1, alloc, [...notes, { type: 'answer_sheet', sheet_code: 'p1-crank-01-81feed' }])
    ).rejects.toThrow(/doesn't ask for answer_sheet/);
    await expect(handIn(k0, ID1, alloc, notes, 0)).rejects.toThrow(/files don't match/);
    await expect(handIn(k0, ID1, alloc, notes, 4)).rejects.toThrow(/files don't match/);
    expect(await handIn(k0, ID1, alloc)).toEqual([{ version: 1, late: false }]);
    expect(await handIn(k0, ID1, alloc)).toEqual([{ version: 1, late: false }]); // sent twice
    // The task's lesson comes with it, for the program from that lesson's draft (0085).
    expect(await asLearner(k0, `select lesson_id from public.my_formal_tasks()`)).toEqual([
      { lesson_id: 'p1-crank-01' }
    ]);
    await expect(begin(k0, ID1, 'code')).rejects.toThrow(/doesn't ask for this/);
    await expect(begin(k0, ID1, 'photo', 'gallery')).rejects.toThrow(/with the camera/);
    await finish(k0, ID1, 'photo');
    await expect(begin(k0, ID1, 'photo')).rejects.toThrow(/no more photos|files are in/);
  });

  it('marks late by the server clock and needs a second opportunity to hand in again', async () => {
    const alloc = await ready("now() - interval '3 days'", "now() - interval '1 day'");
    expect(await handIn(k0, ID1, alloc)).toEqual([{ version: 1, late: true }]);
    await expect(handIn(k0, ID2, alloc)).rejects.toThrow(/due date has passed/);
    await expect(
      t.as(TEACHER, `select public.reopen_task($1, $2, 'illness', now() - interval '1 hour')`, [
        alloc,
        k0
      ])
    ).rejects.toThrow(/in the future/);
    await t.as(TEACHER, `select public.reopen_task($1, $2, 'illness', now() + interval '3 days')`, [
      alloc,
      k0
    ]);
    expect(await handIn(k0, ID2, alloc)).toEqual([{ version: 2, late: false }]);
    expect(
      await t.as(
        TEACHER,
        `select nickname, version, late, reopened from public.task_hand_ins($1) order by 1`,
        [alloc]
      )
    ).toEqual([
      { nickname: 'Ayanda N', version: null, late: null, reopened: false },
      { nickname: 'Lindi K', version: null, late: null, reopened: false },
      { nickname: 'Sipho M', version: null, late: null, reopened: false },
      { nickname: 'Thandi R', version: 2, late: false, reopened: true }
    ]);
    expect(
      await asLearner(k0, `select handed_in_version, reopened from public.my_formal_tasks()`)
    ).toEqual([{ handed_in_version: 2, reopened: true }]);
    const audit = await t.service<{ after: unknown }>(
      `select after from public.audit_log where action = 'submission.reopen'`
    );
    expect(JSON.stringify(audit)).not.toContain('illness');
  });

  it('locks on authentication with a hash that shows any change', async () => {
    const alloc = await ready();
    await handIn(k0, ID1, alloc);
    await expect(t.as(TEACHER, `select public.lock_hand_in($1)`, [ID1])).rejects.toThrow(
      /not every file/
    );
    await finish(k0, ID1, 'photo');
    await expect(t.as(DH, `select public.lock_hand_in($1)`, [ID1])).rejects.toThrow(
      /class's teacher/
    );
    const [{ hash } = { hash: '' }] = await t.as<{ hash: string }>(
      TEACHER,
      `select public.lock_hand_in($1) as hash`,
      [ID1]
    );
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await t.as(TEACHER, `select public.hand_in_intact($1) as ok`, [ID1])).toEqual([
      { ok: true }
    ]);
    await expect(begin(k0, ID1, 'photo')).rejects.toThrow(/Not your submission/);
    await expect(handIn(k0, ID2, alloc)).rejects.toThrow(/checked this work/);
    await t.owner(`update public.submission_items set body = 'Changed.' where submission_id = $1`, [
      ID1
    ]);
    expect(await t.as(TEACHER, `select public.hand_in_intact($1) as ok`, [ID1])).toEqual([
      { ok: false }
    ]);
    // A second opportunity after the lock lets the learner hand in a new version.
    await t.as(
      TEACHER,
      `select public.reopen_task($1, $2, 'technical', now() + interval '2 days')`,
      [alloc, k0]
    );
    expect(await handIn(k0, ID2, alloc)).toEqual([{ version: 2, late: false }]);
  });
});

describe('Collect for a school task (SUB-3b3)', () => {
  const collect = (
    who: string,
    id: string,
    alloc: string,
    learners: string[],
    files = 1,
    at = "now() - interval '1 hour'"
  ) =>
    t.as<{ version: number; late: boolean }>(
      who,
      `select * from public.collect_task($1, $2, $3, ${at}, true, '[]'::jsonb, $4)`,
      [id, alloc, learners, files]
    );
  const teacherBegin = (id: string, source: string) =>
    t.as<{ ticket: string }>(
      TEACHER,
      `select public.begin_upload($1, 'photo', 9, 'image/webp', 1000, $2, $3::jsonb) as ticket`,
      [id, SHA, JSON.stringify({ face_check: 'passed', description: 'The rhino', source })]
    );

  it('hands in for learners the task is for, against what it asks, on time or late', async () => {
    const [, k1, k2, k3] = kids as [string, string, string, string];
    await approveTask();
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const { id: alloc } = await allocate('individual', [k0, k1, k2], null);
    await expect(collect(DH, ID1, alloc, [k0])).rejects.toThrow(/class's teachers/);
    await expect(collect(TEACHER, ID1, alloc, [k0, k3])).rejects.toThrow(/one this task is for/);
    await expect(collect(TEACHER, ID1, alloc, [k0, k1], 4)).rejects.toThrow(/files don't match/);
    await expect(
      collect(TEACHER, ID1, alloc, [k0], 1, "now() + interval '1 hour'")
    ).rejects.toThrow(/clock is ahead/);
    expect(await collect(TEACHER, ID1, alloc, [k0, k1])).toEqual([{ version: 1, late: false }]);
    expect(await collect(TEACHER, ID1, alloc, [k0, k1])).toEqual([{ version: 1, late: false }]);
    // The teacher's own camera through Collect; never a gallery photo.
    await expect(teacherBegin(ID1, 'gallery')).rejects.toThrow(/with the camera/);
    expect(await teacherBegin(ID1, 'collect')).toHaveLength(1);
    const list = await t.as<{ learner_id: string; submission_id: string | null }>(
      TEACHER,
      `select learner_id, submission_id from public.task_hand_ins($1)`,
      [alloc]
    );
    expect(
      list
        .filter((r) => r.submission_id === ID1)
        .map((r) => r.learner_id)
        .sort()
    ).toEqual([k0, k1].sort());
    expect(await asLearner(k1, `select handed_in_version from public.my_formal_tasks()`)).toEqual([
      { handed_in_version: 1 }
    ]);

    // After the due date: a first hand-in is late; handing in again needs a second opportunity.
    await t.owner(`update public.task_allocations set due_at = now() - interval '1 minute'`);
    expect(await collect(TEACHER, ID2, alloc, [k2], 0, 'now()')).toEqual([
      { version: 1, late: true }
    ]);
    await expect(collect(TEACHER, 'c'.repeat(64), alloc, [k0], 0, 'now()')).rejects.toThrow(
      /second opportunity/
    );
    // The class's tasks name the lesson, for the program on the teacher's phone.
    expect(
      await t.as(TEACHER, `select lesson_id from public.class_formal_tasks($1)`, [cls])
    ).toEqual([{ lesson_id: 'p1-crank-01' }]);
  });
});
