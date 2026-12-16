// Scanned paper scripts (assessment ASM-9a, FR-M6, H-8, migration 0231): the class's teacher
// stores each page of a learner's script with the name area covered, only behind the
// `script_scans` switch and opt-in C; the class's staff and the SMT see the pages; turning C off
// deletes the school's scans after a grace of 7 days.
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

const SHA = 'f'.repeat(64);
const switchesOn = async (scans = true) => {
  for (const key of ['ai_moderation', 'script_scans']) {
    await t.as(ROOT, `select public.record_legal_signoff($1, 'Signed off')`, [key]);
    await t.as(ROOT, `select public.set_legal_switch($1, true)`, [key]);
  }
  await t.owner(
    `update public.formal_enrolments
        set ai_moderation = true, scans = $2, district_agreed_at = now()
      where organisation_id = $1`,
    [school, scans]
  );
};
const begin = (alloc: string, learner: string, page: number, covered = true, who = TEACHER) =>
  one(
    t.as<{ ticket: string }>(
      who,
      `select public.begin_scan_upload($1, $2, $3, 'image/webp', 120000, $4, $5) as ticket`,
      [alloc, learner, page, SHA, covered]
    )
  );
const store = async (alloc: string, learner: string, page: number) => {
  const { ticket } = await begin(alloc, learner, page);
  const key = `scan/${alloc.replaceAll('-', '')}/${ticket}`;
  await t.service(`select public.finish_scan_upload($1, $2)`, [ticket, key]);
  return key;
};
const pages = (who: string, alloc: string) =>
  t.as<{ learner_id: string; page: number; object_key: string }>(
    who,
    `select learner_id, page, object_key from public.script_scans_for($1)`,
    [alloc]
  );

describe('scanned paper scripts (ASM-9a)', () => {
  it('stores pages only with the switch, opt-in C and the name area covered', async () => {
    await approveTask();
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const { id: alloc } = await allocate('individual', null, null);
    await expect(begin(alloc, k0, 1)).rejects.toThrow(/not on/);
    await switchesOn(false);
    await expect(begin(alloc, k0, 1)).rejects.toThrow(/not on/); // no opt-in C
    await switchesOn(true);
    await expect(begin(alloc, k0, 1, false)).rejects.toThrow(/cover the name/);
    await expect(begin(alloc, k0, 21)).rejects.toThrow(/pages 1 to 20/);
    await expect(begin(alloc, k0, 1, true, DH)).rejects.toThrow(/class's teachers/);
    await expect(
      t.as(TEACHER, `select public.begin_scan_upload($1, $2, 1, 'image/webp', 10, $3, true)`, [
        alloc,
        '00000000-0000-4000-8000-0000000000ff',
        SHA
      ])
    ).rejects.toThrow(/not on the task/);

    const first = await store(alloc, k0, 1);
    await store(alloc, k0, 2);
    const again = await store(alloc, k0, 1); // taken again: replaces page 1
    expect(again).not.toBe(first);
    expect((await pages(DH, alloc)).map((p) => [p.page, p.object_key])).toEqual([
      [1, again],
      [2, expect.stringMatching(/^scan\//)]
    ]);
    expect(
      await t.owner(`select object_key from public.files_to_delete where object_key = $1`, [first])
    ).toHaveLength(1);
    await expect(pages(PARENT, alloc)).rejects.toThrow(/SMT/);
    await expect(
      t.service(`select public.finish_scan_upload($1, 'scan/x/y')`, [
        '00000000-0000-4000-8000-0000000000ee'
      ])
    ).rejects.toThrow(/expired/);

    // Links only for the class's staff and the SMT.
    expect(
      await t.as(DH, `select public.scan_files_i_may_see($1) as k`, [[again, 'scan/nope/x']])
    ).toEqual([{ k: again }]);
    expect(await t.as(PARENT, `select public.scan_files_i_may_see($1) as k`, [[again]])).toEqual(
      []
    );
    expect(await t.as(TEACHER, `select public.scans_open($1) as on`, [alloc])).toEqual([
      { on: true }
    ]);
    expect(await t.as(DH, `select public.scans_open($1) as on`, [alloc])).toEqual([{ on: false }]);

    await t.as(TEACHER, `select public.delete_script_scan($1, $2, 2)`, [alloc, k0]);
    expect(await pages(TEACHER, alloc)).toHaveLength(1);
    // The switch off: nothing shown, nothing stored.
    await t.as(ROOT, `select public.set_legal_switch('script_scans', false)`);
    expect(await pages(TEACHER, alloc)).toEqual([]);
    await expect(begin(alloc, k0, 3)).rejects.toThrow(/not on/);
  });

  it('deletes the school’s scans once opt-in C has been off for 7 days', async () => {
    await approveTask();
    await t.as(TEACHER, `select public.publish_task_brief($1)`, [task]);
    const { id: alloc } = await allocate('individual', null, null);
    await switchesOn(true);
    const key = await store(alloc, k0, 1);
    await t.owner(`update public.formal_enrolments set scans = false where organisation_id = $1`, [
      school
    ]);
    expect(await t.service(`select public.script_scans_sweep() as n`)).toEqual([{ n: 0 }]);
    await t.owner(
      `update public.formal_enrolments set scans_off_at = now() - interval '8 days'
        where organisation_id = $1`,
      [school]
    );
    expect(await t.service(`select public.script_scans_sweep() as n`)).toEqual([{ n: 1 }]);
    expect(
      await t.owner(`select 1 from public.files_to_delete where object_key = $1`, [key])
    ).toHaveLength(1);
    await t.owner(`update public.formal_enrolments set scans = true where organisation_id = $1`, [
      school
    ]);
    expect(
      await t.owner(
        `select scans_off_at from public.formal_enrolments where organisation_id = $1`,
        [school]
      )
    ).toEqual([{ scans_off_at: null }]);
  });
});
