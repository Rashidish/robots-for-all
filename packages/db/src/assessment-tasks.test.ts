// Formal tasks, part 1 (assessment spec §5.3, ASM-4b1, migration 0081): a task fills a slot of an
// approved programme; someone else on the SMT approves it (locked, this version kept) or returns
// it; changing an approved task starts the next version; the memo is for staff only.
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
const save = (
  who: string,
  over: { slot?: string; title?: string; evidence?: unknown; marks?: number | null } = {}
) =>
  one(
    t.as<{ id: string }>(
      who,
      `select public.save_task($1, $2, $3, array['R.5','C.2'], 'Mechanisms', $4, 90,
         'Build a rhino whose head nods when you turn the crank. Photograph it from the side.',
         'Award 2 marks for a working crank.', 'robotics-project', 'p1-crank-01', $5, null, 'en')
         as id`,
      [
        programme,
        over.slot ?? 't1-practical',
        over.title ?? 'Crank rhino build',
        over.marks === undefined ? 20 : over.marks,
        JSON.stringify(over.evidence ?? EVIDENCE)
      ]
    )
  );
const tasks = (who: string) =>
  t.as<{ status: string; version: number; approved_versions: number; return_note: string | null }>(
    who,
    `select * from public.programme_tasks($1)`,
    [programme]
  );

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

describe('formal tasks (§5.3, ASM-4b1)', () => {
  it('fill a slot of an approved programme, with valid evidence', async () => {
    await expect(save(TEACHER)).rejects.toThrow(/approved programme/);
    await approveProgramme();
    await expect(save(TEACHER, { slot: 't3-test' })).rejects.toThrow(/approved programme/);
    await expect(save(STRANGER)).rejects.toThrow(/staff/);
    for (const evidence of [
      { ...EVIDENCE, code: 'maybe' },
      { ...EVIDENCE, photos: { min: 4, max: 2 } },
      { ...EVIDENCE, video: 'on' }
    ])
      await expect(save(TEACHER, { evidence })).rejects.toThrow(/evidence/);
    await expect(save(TEACHER, { marks: null })).resolves.toBeTruthy(); // a rubric instead
    await save(TEACHER, { slot: 't1-test', title: 'Algorithms test' });
    expect(await tasks(TEACHER)).toHaveLength(2);
    await expect(t.as(TEACHER, `select * from public.assessment_tasks`)).rejects.toThrow(
      /permission denied/
    );
    await expect(
      t.as(STRANGER, `select * from public.programme_tasks($1)`, [programme])
    ).rejects.toThrow(/staff/);
  });

  it('is approved by someone else on the SMT, locked and versioned', async () => {
    await approveProgramme();
    const { id } = await save(TEACHER);
    await t.as(TEACHER, `select public.submit_task($1)`, [id]);
    await expect(
      t.as(TEACHER, `select public.moderate_task($1, true, null)`, [id])
    ).rejects.toThrow(/principal or a Departmental Head/);
    await expect(t.as(DH, `select public.moderate_task($1, false, '')`, [id])).rejects.toThrow(
      /say what/
    );
    await t.as(DH, `select public.moderate_task($1, false, 'Add the marks per step')`, [id]);
    expect(await tasks(TEACHER)).toMatchObject([
      { status: 'draft', return_note: 'Add the marks per step' }
    ]);
    await t.as(TEACHER, `select public.submit_task($1)`, [id]);
    await t.as(PRINCIPAL, `select public.moderate_task($1, true, null)`, [id]);
    expect(await tasks(TEACHER)).toMatchObject([
      { status: 'approved', version: 1, approved_versions: 1 }
    ]);
    // A change after approval starts version 2; version 1 stays on record.
    await save(TEACHER, { title: 'Crank rhino build (two cranks)' });
    expect(await tasks(TEACHER)).toMatchObject([
      { status: 'draft', version: 2, approved_versions: 1 }
    ]);
    const kept = await t.owner<{ title: string }>(
      `select task->>'title' as title from public.assessment_task_versions where task_id = $1`,
      [id]
    );
    expect(kept).toEqual([{ title: 'Crank rhino build' }]);
    const actions = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'assessment.task%' order by id`
    );
    expect(actions.map((a) => a.action)).toEqual([
      'assessment.task_save',
      'assessment.task_submit',
      'assessment.task_return',
      'assessment.task_submit',
      'assessment.task_approve',
      'assessment.task_save'
    ]);
  });

  it('nobody approves their own task', async () => {
    await approveProgramme();
    const { id } = await save(DH);
    await t.as(DH, `select public.submit_task($1)`, [id]);
    await expect(t.as(DH, `select public.moderate_task($1, true, null)`, [id])).rejects.toThrow(
      /someone else/
    );
    await t.as(PRINCIPAL, `select public.moderate_task($1, true, null)`, [id]);
  });
});
