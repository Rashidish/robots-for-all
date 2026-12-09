// Formal records kept for 5 years (assessment ASM-6e2a, migration 0134): behind the
// formal_retention legal switch, the dormancy deletion keeps a child's formal records; the
// principal downloads the archive once they are 5 years old; the daily job deletes them 90 days
// later. A parent's own deletion still deletes everything, locked hand-ins included.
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

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('formal_retention', $1)`, [
    'Retention confirmed by counsel on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('formal_retention', true)`);
};

/** A formal task allocated to the class, with a mark for k0 and a locked hand-in. */
const marked = async () => {
  await approveTask();
  await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
  const { id: alloc } = await allocate('individual', null, null);
  await t.owner(
    `insert into public.task_marks (allocation_id, learner_id, status, scores, percent, staff_code,
       marked_at, marked_by)
     values ($1, $2, 'marked', '{"kind":"marks","marks":[2]}', 100, 'T-1', now(), $3)`,
    [alloc, k0, TEACHER]
  );
  await t.owner(
    `insert into public.submissions (id, context, context_ref, learner_ids, version, recorded_at,
       allocation_id, locked_at)
     values ($1, 'assignment', $3::text, array[$2]::uuid[], 1, now(), $3::uuid, now())`,
    ['b'.repeat(64), k0, alloc]
  );
  return alloc;
};

/** Moves a task's dates back by this many days. */
const age = async (alloc: string, days: number) => {
  await t.owner(
    `update public.task_allocations set opens_at = opens_at - make_interval(days => $2),
       due_at = due_at - make_interval(days => $2) where id = $1`,
    [alloc, days]
  );
  await t.owner(
    `update public.task_marks set marked_at = marked_at - make_interval(days => $2)
      where allocation_id = $1`,
    [alloc, days]
  );
};

/** The parent's account is deleted for dormancy, with the children out of the class. */
const dormant = async () => {
  await t.owner(`delete from public.class_learners where class_id = $1`, [cls]);
  await t.owner(`select public.delete_adult_accounts(array[$1]::uuid[])`, [PARENT]);
};
const exists = async (learner: string) =>
  (await t.owner(`select 1 from public.learners where id = $1`, [learner])).length === 1;

describe('formal records under the dormancy deletion (ASM-6e2a)', () => {
  it('with the switch off, dormancy deletes the children as before', async () => {
    await marked();
    await dormant();
    expect(await exists(k0)).toBe(false);
    expect(await t.owner(`select 1 from public.task_marks`)).toEqual([]);
  });

  it('with the switch on, a child with formal records stays; the others go', async () => {
    await switchOn();
    await marked();
    await dormant();
    expect(await exists(k0)).toBe(true);
    expect(await exists(kids[1] ?? '')).toBe(false);
    expect(
      await t.owner(`select 1 from public.learner_guardians where learner_id = $1`, [k0])
    ).toEqual([]);
    const audit = await t.service<{ after: { learners: number } }>(
      `select after from public.audit_log where action = 'privacy.formal_records_kept'`
    );
    expect(audit.map((a) => a.after.learners)).toEqual([1]);
  });

  it("a parent's own deletion still deletes everything, locked hand-ins included", async () => {
    await switchOn();
    await marked();
    await t.as(PARENT, `select public.delete_learner($1)`, [k0]);
    expect(await exists(k0)).toBe(false);
    expect(await t.owner(`select 1 from public.submissions`)).toEqual([]);
    expect(await t.owner(`select 1 from public.task_marks`)).toEqual([]);
  });
});

describe('the archive and expiry (ASM-6e2a)', () => {
  it('the principal downloads records over 5 years old; the job deletes them 90 days later', async () => {
    await switchOn();
    const alloc = await marked();
    await dormant();
    const archive = (who: string) =>
      t.as<{ learner_id: string; percent: string; hand_in_locked: boolean }>(
        who,
        `select learner_id, percent::text, hand_in_locked from public.formal_archive($1)`,
        [school]
      );
    expect(await archive(PRINCIPAL)).toEqual([]);
    await expect(archive(TEACHER)).rejects.toThrow(/principal/);
    await age(alloc, 5 * 366 + 10);
    const [row] = await archive(PRINCIPAL);
    expect(row).toMatchObject({ percent: '100.0000', hand_in_locked: true });
    expect(row?.learner_id).toMatch(/^RFA/);
    const expire = () =>
      t.service<{ n: number }>(`select public.expire_formal_records() as n`).then((r) => r[0]?.n);
    expect(await expire()).toBe(0);
    expect(await exists(k0)).toBe(true);
    await age(alloc, 91);
    expect(await expire()).toBe(1);
    expect(await t.owner(`select 1 from public.task_allocations`)).toEqual([]);
    expect(await t.owner(`select 1 from public.submissions`)).toEqual([]);
    expect(await exists(k0)).toBe(false);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'assessment.%' order by id`
    );
    expect(audit.map((a) => a.action)).toContain('assessment.formal_records_expired');
  });

  it('nothing is archived or expired while the switch is off', async () => {
    const alloc = await marked();
    await age(alloc, 6 * 366);
    await expect(
      t.as(PRINCIPAL, `select * from public.formal_archive($1)`, [school])
    ).rejects.toThrow(/not archived/);
    expect(await t.service(`select public.expire_formal_records() as n`)).toEqual([{ n: 0 }]);
    expect(await exists(k0)).toBe(true);
  });
});
