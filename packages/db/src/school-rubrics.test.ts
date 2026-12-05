// The school's own rubrics (assessment spec §5.3, FR-T2; ASM-4b3, migration 0083): started from
// the library, used by a task instead of a library rubric, locked once a task using it is
// submitted or approved.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const PRINCIPAL = '00000000-0000-4000-8000-000000000012';
const TEACHER = '00000000-0000-4000-8000-000000000013';
const DH = '00000000-0000-4000-8000-000000000014';
const STRANGER = '00000000-0000-4000-8000-000000000022';
const VERIFIER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let school: string;
let programme: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const SLOTS = [
  { id: 't1-test', term: 1, type: 'test', share: 7.5, title: 'Algorithms test', week: 6 },
  { id: 't1-practical', term: 1, type: 'practical', share: 7.5, title: 'Crank rhino', week: 8 }
];
const EVIDENCE = {
  code: 'off',
  photos: { min: 1, max: 3, shots: ['whole'] },
  notes: 'optional',
  answer_sheet: 'off'
};
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [PRINCIPAL]: 'principal@example.org',
    [TEACHER]: 'teacher@example.org',
    [DH]: 'dh@example.org',
    [STRANGER]: 'stranger@example.org',
    [VERIFIER]: 'verifier@example.org'
  });
  for (const u of [ADMIN, PRINCIPAL, TEACHER, DH, STRANGER])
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
});

const approveProgramme = async () => {
  await t.as(TEACHER, `select public.submit_programme($1)`, [programme]);
  await t.as(DH, `select public.approve_programme($1)`, [programme]);
};

const CRITERIA = [
  { name: 'Design', levels: ['No plan', 'A rough plan', 'A clear plan', 'A plan with options'] },
  { name: 'Build', levels: ['Does not move', 'Moves a little', 'Works', 'Works every time'] }
];
const saveRubric = (
  who: string,
  id: string | null,
  criteria: unknown = CRITERIA,
  kind = 'rubric'
) =>
  one(
    t.as<{ id: string }>(
      who,
      `select public.save_school_rubric($1, $2, $3, 'Crank project rubric', 'robotics-project',
         $4, 'en') as id`,
      [school, id, kind, JSON.stringify(criteria)]
    )
  );
const saveWithRubric = (rubric: string) =>
  one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.save_task($1, 't1-practical', 'Crank rhino build', array['R.5'], 'Mechanisms',
         null, 90, 'Build a rhino whose head nods when you turn the crank.', null, null, null,
         $2, null, 'en', $3) as id`,
      [programme, JSON.stringify(EVIDENCE), rubric]
    )
  );

describe('school rubrics (§5.3 FR-T2, ASM-4b3)', () => {
  it('keeps rubrics and checklists of the right shape, for the school staff only', async () => {
    await expect(saveRubric(STRANGER, null)).rejects.toThrow(/staff/);
    for (const bad of [
      [CRITERIA[0]],
      [CRITERIA[0], { name: 'Build', levels: ['a', 'b'] }],
      [CRITERIA[0], { ...CRITERIA[1], extra: 1 }]
    ])
      await expect(saveRubric(TEACHER, null, bad)).rejects.toThrow(/2 to 8 criteria/);
    await expect(saveRubric(TEACHER, null, CRITERIA, 'checklist')).rejects.toThrow(/2 to 8/);
    await saveRubric(
      TEACHER,
      null,
      [
        { name: 'Takes turns', levels: [] },
        { name: 'Explains the steps', levels: [] }
      ],
      'checklist'
    );
    const { id } = await saveRubric(TEACHER, null);
    await saveRubric(DH, id, [...CRITERIA, { name: 'Test', levels: ['a1', 'b2', 'c3', 'd4'] }]);
    expect(
      await t.as(TEACHER, `select kind, title, locked from public.school_rubrics($1)`, [school])
    ).toEqual([
      { kind: 'checklist', title: 'Crank project rubric', locked: false },
      { kind: 'rubric', title: 'Crank project rubric', locked: false }
    ]);
    await expect(
      t.as(STRANGER, `select * from public.school_rubrics($1)`, [school])
    ).rejects.toThrow(/staff/);
  });

  it('a task uses it instead of marks; once submitted the rubric is locked', async () => {
    await approveProgramme();
    const { id: rubric } = await saveRubric(TEACHER, null);
    const { id: task } = await saveWithRubric(rubric);
    expect(
      await t.as(TEACHER, `select school_rubric_id, marks from public.programme_tasks($1)`, [
        programme
      ])
    ).toEqual([{ school_rubric_id: rubric, marks: null }]);
    await expect(t.as(TEACHER, `select public.delete_school_rubric($1)`, [rubric])).rejects.toThrow(
      /a task uses/
    );
    await saveRubric(TEACHER, rubric); // still a draft task: changes allowed
    await t.as(TEACHER, `select public.submit_task($1)`, [task]);
    await expect(saveRubric(TEACHER, rubric)).rejects.toThrow(/copy it/);
    await t.as(DH, `select public.moderate_task($1, true, null)`, [task]);
    expect(await t.as(TEACHER, `select locked from public.school_rubrics($1)`, [school])).toEqual([
      { locked: true }
    ]);
    // Both kinds of rubric at once are refused.
    await expect(
      t.as(
        TEACHER,
        `select public.save_task($1, 't1-test', 'Algorithms test', array['C.2'], 'Algorithms',
           null, 60, 'Answer the questions about the algorithm on the sheet.', null,
           'coding-practical', null, $2, null, 'en', $3)`,
        [programme, JSON.stringify(EVIDENCE), rubric]
      )
    ).rejects.toThrow(/one rubric/);
  });
});
