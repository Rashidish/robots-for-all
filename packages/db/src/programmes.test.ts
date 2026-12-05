// The programme of assessment (assessment spec §5.2, ASM-4a, migration 0079): a teacher fills in
// a grade's slots and submits them; someone else on the SMT approves or returns them; the SMT
// publishes the school assessment plan, which learners and parents see; a change after approval
// waits for the SMT. Formal mode only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const PRINCIPAL = '00000000-0000-4000-8000-000000000012';
const TEACHER = '00000000-0000-4000-8000-000000000013';
const DH = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
const VERIFIER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let school: string;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function asLearner<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

const slot = (id: string, term: number, type: string, share: number, title: string, week = 6) => ({
  id,
  term,
  type,
  share,
  title,
  week
});
const SLOTS = [
  slot('t1-test', 1, 'test', 7.5, 'Algorithms test'),
  slot('t1-practical', 1, 'practical', 7.5, 'Crank rhino build', 8)
];
const save = (who: string, slots: unknown = SLOTS, grade = 5) =>
  one(
    t.as<{ id: string }>(
      who,
      `select public.save_programme($1, 2027, $2, 'intermediate', '0.1', 'caps-2025', $3) as id`,
      [school, grade, JSON.stringify(slots)]
    )
  );
const programmes = (who: string) =>
  t.as<{ status: string; change_pending: boolean; slots: unknown; approved_slots: unknown }>(
    who,
    `select * from public.school_programmes($1, 2027)`,
    [school]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [PRINCIPAL]: 'principal@example.org',
    [TEACHER]: 'teacher@example.org',
    [DH]: 'dh@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org',
    [VERIFIER]: 'verifier@example.org'
  });
  for (const u of [ADMIN, PRINCIPAL, TEACHER, DH, PARENT, STRANGER])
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
  const { id: cls } = await one(
    t.as<{ id: string }>(ADMIN, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(ADMIN, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 5, 'rocket', 'en', '1.1', 'female') as id`,
      [enrol_token]
    )
  ));
});

describe('the programme of assessment (§5.2, ASM-4a)', () => {
  it('needs formal mode and filled-in slots', async () => {
    await expect(save(TEACHER)).rejects.toThrow(/not enrolled/);
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    await expect(save(STRANGER)).rejects.toThrow(/staff/);
    for (const bad of [
      [],
      [slot('t1-test', 1, 'test', 7.5, '')],
      [slot('t1-test', 1, 'test', 7.5, 'Test', 13)],
      [slot('t1-test', 1, 'quiz', 7.5, 'Test')],
      [slot('t1-test', 1, 'test', 7.5, 'Test'), slot('t1-test', 1, 'test', 7.5, 'Again')],
      [{ ...slot('t1-test', 1, 'test', 7.5, 'Test'), learner: 'x' }]
    ])
      await expect(save(TEACHER, bad)).rejects.toThrow(/fill in every task/);
    await save(TEACHER);
    expect(await programmes(TEACHER)).toMatchObject([{ status: 'draft' }]);
    await expect(
      t.as(STRANGER, `select * from public.school_programmes($1, 2027)`, [school])
    ).rejects.toThrow(/staff/);
    await expect(t.as(TEACHER, `select * from public.programmes`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('is submitted, returned, approved by someone else on the SMT and published', async () => {
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    const { id } = await save(TEACHER);
    await t.as(TEACHER, `select public.submit_programme($1)`, [id]);
    await expect(t.as(TEACHER, `select public.approve_programme($1)`, [id])).rejects.toThrow(
      /principal or a Departmental Head/
    );
    await expect(t.as(DH, `select public.return_programme($1, '')`, [id])).rejects.toThrow(
      /say what/
    );
    await t.as(DH, `select public.return_programme($1, 'Add the week of the test')`, [id]);
    expect(await programmes(TEACHER)).toMatchObject([
      { status: 'draft', return_note: 'Add the week of the test' }
    ]);
    await expect(t.as(PRINCIPAL, `select public.publish_plan($1, 2027)`, [school])).rejects.toThrow(
      /no approved/
    );
    await t.as(TEACHER, `select public.submit_programme($1)`, [id]);
    await t.as(PRINCIPAL, `select public.approve_programme($1)`, [id]);
    expect(await programmes(DH)).toMatchObject([{ status: 'approved', return_note: null }]);
    // Not published yet: nobody outside the staff sees it.
    expect(await t.as(PARENT, `select * from public.my_assessment_plans()`)).toEqual([]);
    await expect(t.as(TEACHER, `select public.publish_plan($1, 2027)`, [school])).rejects.toThrow(
      /principal or a Departmental Head/
    );
    const { n } = await one(
      t.as<{ n: number }>(DH, `select public.publish_plan($1, 2027) as n`, [school])
    );
    expect(n).toBe(1);
    const plans = await t.as<{ school: string; grade: number; slots: unknown }>(
      PARENT,
      `select * from public.my_assessment_plans()`
    );
    expect(plans).toMatchObject([{ school: 'Sizwe Primary', year: 2027, grade: 5, slots: SLOTS }]);
    expect(await asLearner(`select school, grade from public.my_assessment_plans()`)).toEqual([
      { school: 'Sizwe Primary', grade: 5 }
    ]);
    expect(await t.as(STRANGER, `select * from public.my_assessment_plans()`)).toEqual([]);
    const inbox = await t.as<{ kind: string; body: string }>(
      PARENT,
      `select kind, body from public.my_parent_messages()`
    );
    expect(inbox).toEqual([{ kind: 'plan', body: 'Sizwe Primary · 2027' }]);
    const actions = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'assessment.p%' order by id`
    );
    expect(actions.map((a) => a.action)).toEqual([
      'assessment.programme_save',
      'assessment.programme_submit',
      'assessment.programme_return',
      'assessment.programme_submit',
      'assessment.programme_approve',
      'assessment.plan_publish'
    ]);
  });

  it('nobody approves their own programme', async () => {
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    const { id } = await save(PRINCIPAL);
    await t.as(PRINCIPAL, `select public.submit_programme($1)`, [id]);
    await expect(t.as(PRINCIPAL, `select public.approve_programme($1)`, [id])).rejects.toThrow(
      /someone else/
    );
    await t.as(DH, `select public.approve_programme($1)`, [id]);
  });

  it('a change after approval waits for the SMT; the plan keeps the approved version', async () => {
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    const { id } = await save(TEACHER);
    await t.as(TEACHER, `select public.submit_programme($1)`, [id]);
    await t.as(DH, `select public.approve_programme($1)`, [id]);
    await t.as(DH, `select public.publish_plan($1, 2027)`, [school]);
    const changed = [SLOTS[0], slot('t1-practical', 1, 'practical', 7.5, 'Gear car build', 9)];
    await save(TEACHER, changed);
    expect(await programmes(TEACHER)).toMatchObject([
      { status: 'approved', change_pending: true, slots: changed, approved_slots: SLOTS }
    ]);
    expect(await t.as(PARENT, `select slots from public.my_assessment_plans()`)).toEqual([
      { slots: SLOTS }
    ]);
    await t.as(DH, `select public.return_programme($1, 'Keep the rhino this year')`, [id]);
    expect(await programmes(TEACHER)).toMatchObject([{ change_pending: false, slots: SLOTS }]);
    await save(TEACHER, changed);
    await t.as(PRINCIPAL, `select public.approve_programme($1)`, [id]);
    expect(await t.as(PARENT, `select slots from public.my_assessment_plans()`)).toEqual([
      { slots: changed }
    ]);
    // Saving the approved slots again is no change.
    await save(TEACHER, changed);
    expect(await programmes(TEACHER)).toMatchObject([{ change_pending: false }]);
  });

  it('withdrawing from formal mode stops planning', async () => {
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    const { id } = await save(TEACHER);
    await t.as(PRINCIPAL, `select public.withdraw_formal($1)`, [school]);
    await expect(t.as(TEACHER, `select public.submit_programme($1)`, [id])).rejects.toThrow(
      /draft/
    );
    await expect(save(TEACHER)).rejects.toThrow(/not enrolled/);
  });
});
