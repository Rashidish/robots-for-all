// AI first moderation of formal tasks (assessment ASM-8a, §6.2, migration 0227): behind the
// `ai_moderation` legal switch and the school's opt-in B; the helper takes a submitted task under a
// random run id (no school or staff names), records a finding per area; the school's staff see
// them, the DH says whether they agree, and still decides.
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
let task: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const SLOTS = [
  { id: 't1-practical', term: 1, type: 'practical', share: 7.5, title: 'Crank rhino', week: 8 }
];
const EVIDENCE = {
  code: 'off',
  photos: { min: 1, max: 3, shots: ['whole'] },
  notes: 'optional',
  answer_sheet: 'off'
};
const FINDINGS = [
  {
    area: 'marks',
    level: 'blocking',
    finding: 'The memo adds up to 18, not 20.',
    fix: 'Add 2 marks.'
  },
  { area: 'caps', level: 'ok', finding: 'R.5 and C.2 fit the task.' },
  {
    area: 'evidence',
    level: 'advisory',
    finding: 'The rubric asks about testing; no notes asked.',
    fix: 'Ask for notes.'
  }
];

const take = () =>
  t.service<{ run_id: string; title: string; memo: string; grade: number; term: number }>(
    `select * from public.ai_task_review_take(5, 'task-1')`
  );
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('ai_moderation', $1)`, ['Signed off']);
  await t.as(ROOT, `select public.set_legal_switch('ai_moderation', true)`);
  // The calibration gate (ASM-8c1): practical tasks, this prompt.
  await t.as(
    ROOT,
    `select public.record_ai_calibration('task', 'practical', null, 'task-1', 50, 47, null)`
  );
};
const optIn = () =>
  t.owner(
    `update public.formal_enrolments set ai_moderation = true, district_agreed_at = now()
      where organisation_id = $1`,
    [school]
  );
const findings = (who: string) =>
  t.as<{ area: string; level: string; agreed: boolean | null }>(
    who,
    `select area, level, agreed from public.task_ai_findings_for($1)`,
    [task]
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
  await t.as(TEACHER, `select public.submit_programme($1)`, [programme]);
  await t.as(DH, `select public.approve_programme($1)`, [programme]);
  ({ id: task } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.save_task($1, 't1-practical', 'Crank rhino build', array['R.5','C.2'],
         'Mechanisms', 20, 90,
         'Build a rhino whose head nods when you turn the crank. Photograph it from the side.',
         'Award 2 marks for a working crank.', 'robotics-project', 'p1-crank-01', $2, null, 'en')
         as id`,
      [programme, JSON.stringify(EVIDENCE)]
    )
  ));
  await t.as(TEACHER, `select public.submit_task($1)`, [task]);
});

describe('AI first moderation of tasks (ASM-8a)', () => {
  it('hands out nothing while the switch is off or the school has not opted in', async () => {
    expect(await take()).toEqual([]);
    await optIn();
    expect(await take()).toEqual([]);
    await t.owner(
      `update public.formal_enrolments set ai_moderation = false where organisation_id = $1`,
      [school]
    );
    await switchOn();
    expect(await take()).toEqual([]);
  });

  it('hands a submitted task out once, with no school or staff names', async () => {
    await switchOn();
    await optIn();
    const runs = await take();
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ title: 'Crank rhino build', grade: 5, term: 1 });
    expect(JSON.stringify(runs[0])).not.toMatch(/Sizwe|teacher@|principal@/);
    expect(await take()).toEqual([]); // taken: not again for 15 minutes
    await expect(
      t.as(TEACHER, `select * from public.ai_task_review_take(5, 'task-1')`)
    ).rejects.toThrow(/permission denied/);
  });

  it('records findings, shows them to staff only, and the DH agrees or not', async () => {
    await switchOn();
    await optIn();
    const [run] = await take();
    expect(
      (
        await t.service<{ ok: boolean }>(
          `select public.ai_task_review_record($1, $2, 'claude-haiku-5-5', 'task-1') as ok`,
          [run?.run_id, JSON.stringify(FINDINGS)]
        )
      )[0]?.ok
    ).toBe(true);
    // Recorded once: the run is used up.
    expect(
      (
        await t.service<{ ok: boolean }>(
          `select public.ai_task_review_record($1, $2, 'claude-haiku-5-5', 'task-1') as ok`,
          [run?.run_id, JSON.stringify(FINDINGS)]
        )
      )[0]?.ok
    ).toBe(false);
    expect(await findings(TEACHER)).toEqual([
      { area: 'marks', level: 'blocking', agreed: null },
      { area: 'evidence', level: 'advisory', agreed: null },
      { area: 'caps', level: 'ok', agreed: null }
    ]);
    await expect(findings(STRANGER)).rejects.toThrow(/staff/);
    await expect(
      t.as(TEACHER, `select public.agree_ai_finding($1, 'marks', true)`, [task])
    ).rejects.toThrow(/principal or a Departmental Head/);
    await t.as(DH, `select public.agree_ai_finding($1, 'marks', true)`, [task]);
    await t.as(DH, `select public.agree_ai_finding($1, 'evidence', false)`, [task]);
    expect(await findings(PRINCIPAL)).toMatchObject([
      { area: 'marks', agreed: true },
      { area: 'evidence', agreed: false },
      { area: 'caps', agreed: null }
    ]);
    // Agreement below the owner's floor (ASM-8c1): blocking findings show as advisory.
    await t.as(ROOT, `select public.ai_moderation_settings_update($1::jsonb)`, [
      JSON.stringify({ agreement_floor: 0.75, agreement_min: 2 })
    ]);
    const modes = await t.as<{ level: string; mode: string }>(
      DH,
      `select level, mode from public.task_ai_findings_for($1)`,
      [task]
    );
    expect(modes.map((m) => [m.level, m.mode])).toEqual([
      ['advisory', 'advisory'],
      ['advisory', 'advisory'],
      ['ok', 'advisory']
    ]);
    // The DH still decides: the findings don't stop them approving.
    await t.as(DH, `select public.moderate_task($1, true, null)`, [task]);
    // Switched off, nobody sees them.
    await t.as(ROOT, `select public.set_legal_switch('ai_moderation', false)`);
    expect(await findings(DH)).toEqual([]);
  });

  it('records nothing for a task changed or returned since it was taken', async () => {
    await switchOn();
    await optIn();
    const [run] = await take();
    await t.as(DH, `select public.moderate_task($1, false, 'Add the marks per step')`, [task]);
    const [res] = await t.service<{ ok: boolean }>(
      `select public.ai_task_review_record($1, $2, 'claude-haiku-5-5', 'task-1') as ok`,
      [run?.run_id, JSON.stringify(FINDINGS)]
    );
    expect(res?.ok).toBe(false);
    await expect(
      t.service(`select public.ai_task_review_record($1, '[]', 'm', 'task-1')`, [run?.run_id])
    ).resolves.toBeTruthy();
  });
});
