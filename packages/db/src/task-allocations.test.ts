// Formal tasks, part 2 (assessment spec §5.3, FR-T4–T6; ASM-4b2, migration 0082): publish the
// brief, allocate to a class (individuals, pairs or groups), open only after the brief, per-learner
// alternate assessment, and the learner's view (last approved version, never the memo).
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
let k1 = '';
let k2 = '';
let k3 = '';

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
const mine = (who: string) =>
  asLearner<{ title: string; brief: string; evidence: unknown; partners: string[] }>(
    who,
    `select * from public.my_formal_tasks()`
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
         'Award 2 marks for a working crank.', null, null, $2, null, 'en') as id`,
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
  [k0, k1, k2, k3] = kids as [string, string, string, string];
});

const approveTask = async () => {
  await t.as(TEACHER, `select public.submit_task($1)`, [task]);
  await t.as(DH, `select public.moderate_task($1, true, null)`, [task]);
};

describe('allocating formal tasks (§5.3, ASM-4b2)', () => {
  it('allocates only approved tasks, and opens only after the brief is published', async () => {
    await expect(allocate('individual', null, null)).rejects.toThrow(/approved task/);
    await expect(t.as(TEACHER, `select public.publish_task_brief($1)`, [task])).rejects.toThrow(
      /approved task/
    );
    await approveTask();
    await expect(
      t.as(
        DH,
        `select public.allocate_task($1, $2, 'individual', null, null,
      now(), now() + interval '1 day')`,
        [task, cls]
      )
    ).rejects.toThrow(/class's teacher/);
    await expect(
      allocate('individual', null, null, 'now()', "now() - interval '1 day'")
    ).rejects.toThrow(/due date/);
    const { id } = await allocate('individual', null, null);
    // Allocated and past its opening date, but the brief isn't published: not open (FR-T4).
    expect(await mine(k0)).toEqual([]);
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const seen = await mine(k0);
    expect(seen).toMatchObject([
      {
        title: 'Crank rhino build',
        brief: 'Build a rhino whose head nods when you turn the crank.',
        evidence: EVIDENCE,
        partners: []
      }
    ]);
    expect(JSON.stringify(seen)).not.toContain('Award 2 marks');
    // Open: only the due date changes; it can't be taken back.
    await expect(allocate('individual', [k0], null)).rejects.toThrow(/only the due date/);
    await allocate(
      'individual',
      null,
      null,
      `(select opens_at from public.class_formal_tasks('${cls}'))`,
      "now() + interval '9 days'"
    );
    await expect(t.as(TEACHER, `select public.remove_allocation($1)`, [id])).rejects.toThrow(
      /open already/
    );
    // A change waiting for approval never reaches learners.
    await t.as(
      TEACHER,
      `select public.save_task($1, 't1-practical', 'Crank rhino v2', array['R.5'],
         'Mechanisms', 20, 90, 'A different brief for version two of the task.', null, null,
         null, $2, null, 'en')`,
      [programme, JSON.stringify(EVIDENCE)]
    );
    expect(await mine(k0)).toMatchObject([{ title: 'Crank rhino build' }]);
  });

  it('a future opening date keeps it closed and lets the teacher change or remove it', async () => {
    await approveTask();
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const { id } = await allocate(
      'individual',
      [k0],
      null,
      "now() + interval '2 days'",
      "now() + interval '9 days'"
    );
    expect(await mine(k0)).toEqual([]);
    await t.as(TEACHER, `select public.remove_allocation($1)`, [id]);
    expect(
      await t.as(TEACHER, `select allocation_id from public.class_formal_tasks($1)`, [cls])
    ).toEqual([{ allocation_id: null }]);
  });

  it('individuals, pairs and groups see only what is theirs', async () => {
    await approveTask();
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    await expect(allocate('pairs', null, [[k0], [k1, k2]])).rejects.toThrow(/each learner once/);
    await expect(
      allocate('pairs', null, [
        [k0, k1],
        [k1, k2]
      ])
    ).rejects.toThrow(/each learner once/);
    await expect(allocate('individual', [PARENT], null)).rejects.toThrow(/in the class/);
    await allocate('pairs', null, [
      [k0, k1],
      [k2, k3]
    ]);
    expect(await mine(k0)).toMatchObject([{ partners: ['Sipho M'] }]);
    expect(await mine(k3)).toMatchObject([{ partners: ['Lindi K'] }]);
    await expect(allocate('individual', [k1], null)).rejects.toThrow(/only the due date/);
  });

  it('alternate assessment is the type only, and the learner sees just their evidence', async () => {
    await approveTask();
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const { id } = await allocate('individual', [k0, k1], null);
    await expect(
      t.as(TEACHER, `select public.set_learner_option($1, $2, 'modified', null)`, [id, k2])
    ).rejects.toThrow(/not allocated/);
    const photos = { code: 'off', photos: { min: 2, max: 4 }, notes: 'off', answer_sheet: 'off' };
    await t.as(TEACHER, `select public.set_learner_option($1, $2, 'modified', $3)`, [
      id,
      k0,
      JSON.stringify(photos)
    ]);
    expect(await mine(k0)).toMatchObject([{ evidence: photos }]);
    expect(await mine(k1)).toMatchObject([{ evidence: EVIDENCE }]);
    expect(JSON.stringify(await mine(k0))).not.toContain('modified');
    expect(
      await t.as(TEACHER, `select options from public.class_formal_tasks($1)`, [cls])
    ).toMatchObject([{ options: [{ learner_id: k0, attainment: 'modified' }] }]);
    await t.as(TEACHER, `select public.set_learner_option($1, $2, 'grade', null)`, [id, k0]);
    expect(await mine(k0)).toMatchObject([{ evidence: EVIDENCE }]);
    await expect(t.as(TEACHER, `select * from public.task_allocations`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('the class teacher hides the lab guide for an allocation (EL-h4, migration 0390)', async () => {
    await approveTask();
    const { id } = await allocate('individual', null, null);
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const guideOf = async () =>
      (
        await asLearner<{ lab_guide: boolean }>(
          k0,
          `select lab_guide from public.my_formal_tasks()`
        )
      ).map((r) => r.lab_guide);
    expect(await guideOf()).toEqual([true]);
    await expect(
      t.as(DH, `select public.set_allocation_lab_guide($1, false)`, [id])
    ).rejects.toThrow(/class's teacher/);
    await t.as(TEACHER, `select public.set_allocation_lab_guide($1, false)`, [id]);
    expect(await guideOf()).toEqual([false]);
    const [row] = await t.as<{ lab_guide: boolean }>(
      TEACHER,
      `select lab_guide from public.class_formal_tasks($1)`,
      [cls]
    );
    expect(row?.lab_guide).toBe(false);
    const audit = await t.service<{ action: string; after: unknown }>(
      `select action, after from public.audit_log where target = $1 and action like '%lab_guide'`,
      [id]
    );
    expect(audit).toEqual([
      { action: 'assessment.allocation_lab_guide', after: { lab_guide: false } }
    ]);
    // Changing it is not a new task version: the learner's task stays the same.
    await t.as(TEACHER, `select public.set_allocation_lab_guide($1, true)`, [id]);
    expect(await guideOf()).toEqual([true]);
  });
});
