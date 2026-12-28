// AI first moderation of marking (assessment ASM-8b1, §6.3, migration 0228): the teacher asks for
// it once every learner has a mark; rule flags at once (the same photo or program from different
// learners, a mark without the evidence asked for); the AI's view only for learners whose parent
// consented, under random run ids; a far-off view adds a flag; the report and suggested sample for
// the teacher and the SMT. The teacher's marks never change.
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

const ID2 = 'b'.repeat(64);
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('ai_moderation', $1)`, ['Signed off']);
  await t.as(ROOT, `select public.set_legal_switch('ai_moderation', true)`);
  await t.owner(
    `update public.formal_enrolments set ai_moderation = true, district_agreed_at = now()
      where organisation_id = $1`,
    [school]
  );
  // The calibration gate (ASM-8c1): practicals marked from photos, this prompt.
  await t.as(
    ROOT,
    `select public.record_ai_calibration('marking', 'practical', 'photo', 'mark-1', 50, 46, null)`
  );
};
const consent = (learner: string) =>
  t.as(PARENT, `select public.set_ai_checks_consent($1, true, '1.0')`, [learner]);
const report = (who: string, alloc: string) =>
  t.as<{
    learner_id: string;
    status: string;
    flags: string[];
    for_ai: boolean;
    view: string | null;
    in_sample: boolean;
  }>(
    who,
    `select learner_id, status, flags, for_ai, view, in_sample from public.marking_ai_report($1)`,
    [alloc]
  );

/** Two learners hand in the same photo; all four get a mark (or are missing or excused). */
const marked = async () => {
  const [, k1, k2, k3] = kids as [string, string, string, string];
  const alloc = await ready();
  await handIn(k0, ID1, alloc);
  await finish(k0, ID1, 'photo');
  await handIn(k1, ID2, alloc);
  await finish(k1, ID2, 'photo');
  for (const id of [ID1, ID2]) await t.as(TEACHER, `select public.lock_hand_in($1)`, [id]);
  await save(alloc, k0, 0, 'marked', marks([12, 3.5]));
  await save(alloc, k1, 0, 'marked', marks([10]));
  await save(alloc, k2, 0, 'missing', null);
  return { alloc, k1, k2, k3 };
};

describe('AI first moderation of marking (ASM-8b1)', () => {
  it('is asked for by the class teacher once every learner has a mark, with the switch on', async () => {
    const { alloc, k3 } = await marked();
    await expect(
      t.as(TEACHER, `select public.request_ai_marking_review($1)`, [alloc])
    ).rejects.toThrow(/not on/);
    await switchOn();
    await expect(
      t.as(TEACHER, `select public.request_ai_marking_review($1)`, [alloc])
    ).rejects.toThrow(/mark every learner/);
    await save(alloc, k3, 0, 'excused', null, 'illness');
    await expect(t.as(DH, `select public.request_ai_marking_review($1)`, [alloc])).rejects.toThrow(
      /class's teacher/
    );
    expect(
      await t.as(TEACHER, `select public.request_ai_marking_review($1) as n`, [alloc])
    ).toEqual([{ n: 3 }]);
  });

  it('flags the same photo at once and sends only consented work, under a random run id', async () => {
    const { alloc, k1, k2, k3 } = await marked();
    await save(alloc, k3, 0, 'excused', null, 'illness');
    await switchOn();
    await consent(k0);
    await t.as(TEACHER, `select public.request_ai_marking_review($1)`, [alloc]);
    const rows = await report(TEACHER, alloc);
    expect(rows.find((r) => r.learner_id === k0)).toMatchObject({
      flags: ['same_photo'],
      for_ai: true,
      in_sample: true
    });
    expect(rows.find((r) => r.learner_id === k1)).toMatchObject({
      flags: ['same_photo'],
      for_ai: false
    });
    expect(rows.find((r) => r.learner_id === k2)).toMatchObject({ status: 'missing', flags: [] });
    expect(rows.find((r) => r.learner_id === k3)).toBeUndefined(); // excused: nothing to look at

    const runs = await t.service<{ run_id: string; photo_keys: string[]; percent: number }>(
      `select * from public.ai_marking_take(5, 'mark-1')`
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ percent: 77.5 });
    expect(runs[0]?.photo_keys).toHaveLength(1);
    expect(JSON.stringify(runs[0])).not.toMatch(/Thandi|Sipho|Sizwe/);
    expect(JSON.stringify(runs[0])).not.toContain(k0);
    const keys = await t.service<{ key: string }>(`select public.ai_marking_run_keys($1) as key`, [
      runs[0]?.run_id
    ]);
    expect(keys.map((k) => k.key)).toEqual(runs[0]?.photo_keys);
    expect(await t.service(`select * from public.ai_marking_take(5, 'mark-1')`)).toEqual([]);
    await expect(
      t.as(TEACHER, `select * from public.ai_marking_take(5, 'mark-1')`)
    ).rejects.toThrow(/permission denied/);

    // The AI would give less: 27.5 points off adds mark_far. The teacher's mark is unchanged.
    const [ok] = await t.service<{ ok: boolean }>(
      `select public.ai_marking_record($1, 'lower', 50, 0.8, 'The nod is not shown.',
         'claude-haiku-5-5', 'mark-1') as ok`,
      [runs[0]?.run_id]
    );
    expect(ok?.ok).toBe(true);
    expect((await report(DH, alloc)).find((r) => r.learner_id === k0)).toMatchObject({
      view: 'lower',
      flags: ['same_photo', 'mark_far']
    });
    expect(
      await t.owner(`select percent::float as p from public.task_marks where learner_id = $1`, [k0])
    ).toEqual([{ p: 77.5 }]);
  });

  it('records nothing once the mark has changed or the switch is off, and shows nothing to others', async () => {
    const { alloc, k3 } = await marked();
    await save(alloc, k3, 0, 'excused', null, 'illness');
    await switchOn();
    await consent(k0);
    await t.as(TEACHER, `select public.request_ai_marking_review($1)`, [alloc]);
    const [run] = await t.service<{ run_id: string }>(
      `select * from public.ai_marking_take(5, 'mark-1')`
    );
    await save(alloc, k0, 1, 'marked', marks([20]));
    const [res] = await t.service<{ ok: boolean }>(
      `select public.ai_marking_record($1, 'agree', 100, 0.9, null, 'm', 'mark-1') as ok`,
      [run?.run_id]
    );
    expect(res?.ok).toBe(false);
    await expect(report(PARENT, alloc)).rejects.toThrow(/SMT/);
    await t.as(ROOT, `select public.set_legal_switch('ai_moderation', false)`);
    expect(await report(TEACHER, alloc)).toEqual([]);
  });
});

describe('AI first moderation of marking, the screens (ASM-8b2)', () => {
  it('tells the markbook whether it is open, and keeps the teacher’s response', async () => {
    const { alloc, k1, k3 } = await marked();
    await save(alloc, k3, 0, 'excused', null, 'illness');
    const state = (who: string) =>
      t.as<{ open: boolean; can_ask: boolean; requested_at: string | null }>(
        who,
        `select * from public.marking_ai_state($1)`,
        [alloc]
      );
    expect(await state(TEACHER)).toMatchObject([
      { open: false, can_ask: false, requested_at: null }
    ]);
    await switchOn();
    expect(await state(DH)).toMatchObject([{ open: true, can_ask: false }]);
    expect(await state(TEACHER)).toMatchObject([{ open: true, can_ask: true }]);
    await expect(state(PARENT)).rejects.toThrow(/SMT/);

    await t.as(TEACHER, `select public.request_ai_marking_review($1)`, [alloc]);
    expect((await state(TEACHER))[0]?.requested_at).not.toBeNull();
    await t.as(TEACHER, `select public.respond_ai_marking($1, $2, $3)`, [
      alloc,
      k1,
      'Same photo: they built it together, as the task allows.'
    ]);
    await expect(
      t.as(DH, `select public.respond_ai_marking($1, $2, 'No')`, [alloc, k1])
    ).rejects.toThrow(/teacher responds/);
    await expect(
      t.as(TEACHER, `select public.respond_ai_marking($1, $2, $3)`, [alloc, k1, 'x'.repeat(301)])
    ).rejects.toThrow(/300/);
    const rows = await t.as<{ learner_id: string; response: string | null }>(
      DH,
      `select learner_id, response from public.marking_ai_report($1)`,
      [alloc]
    );
    expect(rows.find((r) => r.learner_id === k1)?.response).toMatch(/built it together/);
    await t.as(TEACHER, `select public.respond_ai_marking($1, $2, '  ')`, [alloc, k1]);
    expect(
      (
        await t.as<{ learner_id: string; response: string | null }>(
          TEACHER,
          `select learner_id, response from public.marking_ai_report($1)`,
          [alloc]
        )
      ).find((r) => r.learner_id === k1)?.response
    ).toBeNull();
  });
});

describe('AI first moderation, reliability and cost (ASM-8c1)', () => {
  const take = () =>
    t.service<{ run_id: string }>(`select * from public.ai_marking_take(5, 'mark-1')`);
  const record = (run: string | undefined) =>
    t.service(
      `select public.ai_marking_record($1, 'agree', 75, 0.9, null, 'claude-haiku-5-5', 'mark-1')`,
      [run]
    );
  const settings = (changes: unknown) =>
    t.as(ROOT, `select public.ai_moderation_settings_update($1::jsonb)`, [JSON.stringify(changes)]);
  const requested = async () => {
    const { alloc, k1, k3 } = await marked();
    await save(alloc, k3, 0, 'excused', null, 'illness');
    await switchOn();
    await consent(k0);
    await consent(k1);
    await t.as(TEACHER, `select public.request_ai_marking_review($1)`, [alloc]);
    return { alloc, k1 };
  };

  it('hands out nothing until a calibration of that prompt and evidence matched 90%', async () => {
    await requested();
    expect(await t.service(`select * from public.ai_marking_take(5, 'mark-2')`)).toEqual([]);
    await t.owner(`delete from public.ai_calibrations`);
    expect(await take()).toEqual([]);
    await t.as(
      ROOT,
      `select public.record_ai_calibration('marking', 'practical', 'photo', 'mark-1', 50, 44, null)`
    );
    expect(await take()).toEqual([]); // 88%
    await t.as(
      ROOT,
      `select public.record_ai_calibration('marking', 'practical', 'digital', 'mark-1', 50, 50, null)`
    );
    expect(await take()).toEqual([]); // photos are not digital work
    await t.as(
      ROOT,
      `select public.record_ai_calibration('marking', 'practical', 'photo', 'mark-1', 50, 45, null)`
    );
    expect(await take()).toHaveLength(2);
    await expect(
      t.as(
        TEACHER,
        `select public.record_ai_calibration('marking', 'practical', 'photo', 'mark-1', 5, 5, null)`
      )
    ).rejects.toThrow(/owner/);
    const [o] = await t.as<{ o: { calibrations: { passed: boolean }[] } }>(
      ROOT,
      `select public.ai_moderation_overview() as o`
    );
    expect(o?.o.calibrations.map((c) => c.passed)).toEqual([true, true, false]);
  });

  it('falls back to advisory or off when the SMT disagrees too often', async () => {
    const { alloc, k1 } = await requested();
    const [run] = await take();
    await record(run?.run_id);
    const mode = () =>
      t.as<{ smt: boolean; mode: string }>(
        DH,
        `select smt, mode from public.marking_ai_state($1)`,
        [alloc]
      );
    expect(await mode()).toEqual([{ smt: true, mode: 'live' }]);
    await expect(
      t.as(TEACHER, `select public.agree_ai_mark($1, $2, false)`, [alloc, k0])
    ).rejects.toThrow(/SMT/);
    const looked = await t.owner<{ learner_id: string }>(
      `select learner_id from public.mark_ai_reviews where view is not null`
    );
    const done = looked[0]?.learner_id;
    await t.as(DH, `select public.agree_ai_mark($1, $2, false)`, [alloc, done]);
    expect(await mode()).toMatchObject([{ mode: 'live' }]); // no floor set: no fallback
    await settings({ agreement_floor: 0.8, agreement_min: 1 });
    expect(await mode()).toMatchObject([{ mode: 'advisory' }]);
    expect(await take()).toEqual([]); // the other run was taken already
    await settings({ fallback: 'off' });
    await t.owner(`delete from public.mark_ai_runs`);
    expect(await take()).toEqual([]);
    await t.as(DH, `select public.agree_ai_mark($1, $2, true)`, [alloc, done]);
    expect(await mode()).toMatchObject([{ mode: 'live' }]);
    expect(await take()).toHaveLength(1);
    await expect(
      t.as(DH, `select public.agree_ai_mark($1, $2, true)`, [alloc, k1 === done ? k0 : k1])
    ).rejects.toThrow(/has not looked/);
    await expect(settings({ price: 1 })).rejects.toThrow(/unknown setting/);
    await expect(
      t.as(TEACHER, `select public.ai_moderation_settings_update('{}'::jsonb)`)
    ).rejects.toThrow(/owner/);
  });

  it('stops at a school’s daily cap and carries on once it is lifted', async () => {
    await requested();
    await settings({ school_daily_cap: 1 });
    const [first] = await t.service<{ run_id: string }>(
      `select * from public.ai_marking_take(1, 'mark-1')`
    );
    await record(first?.run_id);
    expect(await take()).toEqual([]);
    await settings({ school_daily_cap: null, school_term_cap: 5 });
    expect(await take()).toHaveLength(1);
  });

  it('stops at the school’s AI moderations per term, the tightest of the limit and the cap (MOD-g4bd)', async () => {
    await requested();
    const limit = (value: number) =>
      t.as(
        ROOT,
        `select public.set_module_limit('ai_moderator.moderations_per_term', 'organisation', null, $1, null, null, $2, 'Testing the term')`,
        [school, value]
      );
    await limit(0);
    expect(await take()).toEqual([]);
    await limit(1);
    const [first] = await t.service<{ run_id: string }>(
      `select * from public.ai_marking_take(1, 'mark-1')`
    );
    await record(first?.run_id);
    expect(await take()).toEqual([]);
    // The owner's term cap can't loosen the limit; the limit can't loosen the cap.
    await settings({ school_term_cap: 50 });
    expect(await take()).toEqual([]);
    await limit(100000);
    expect(await take()).toHaveLength(1);
    await t.owner(`delete from public.mark_ai_runs where id <> $1`, [first?.run_id]);
    await settings({ school_term_cap: 1 });
    expect(await take()).toEqual([]);
    await expect(limit(100001)).rejects.toThrow();
  });

  it('sends scanned pages as their own evidence, behind both switches (ASM-9c)', async () => {
    const { alloc, k1 } = await requested();
    const page = `scan/${'a'.repeat(32)}/77777777-7777-4777-8777-777777777771`;
    await t.owner(
      `insert into public.script_scans (id, allocation_id, learner_id, page, object_key,
         content_type, bytes, sha256, name_covered)
       values (gen_random_uuid(), $1, $2, 1, $3, 'image/jpeg', 1000, $4, true)`,
      [alloc, k0, page, 'c'.repeat(64)]
    );
    const takeScans = () =>
      t.service<{ run_id: string; scan_keys: string[] }>(
        `select run_id, scan_keys from public.ai_marking_take(5, 'mark-1')`
      );
    // Without the script_scans switch and opt-in C, the page is neither evidence nor sent.
    expect((await takeScans()).map((r) => r.scan_keys)).toEqual([[], []]);
    await t.owner(`delete from public.mark_ai_runs`);
    await t.as(ROOT, `select public.record_legal_signoff('script_scans', $1)`, ['Signed off']);
    await t.as(ROOT, `select public.set_legal_switch('script_scans', true)`);
    await t.owner(`update public.formal_enrolments set scans = true where organisation_id = $1`, [
      school
    ]);
    // Work with scans waits for its own calibration; the other learner's photos go on.
    const [other] = await takeScans();
    expect(other?.scan_keys).toEqual([]);
    expect(await takeScans()).toEqual([]);
    await t.as(
      ROOT,
      `select public.record_ai_calibration('marking', 'practical', 'scan', 'mark-1', 40, 37, null)`
    );
    const [scanned] = await takeScans();
    expect(scanned?.scan_keys).toEqual([page]);
    const keys = await t.service<{ k: string }>(`select public.ai_marking_run_keys($1) as k`, [
      scanned?.run_id
    ]);
    expect(keys.map((r) => r.k)).toContain(page);
    await t.as(ROOT, `select public.set_legal_switch('script_scans', false)`);
    const after = await t.service<{ k: string }>(`select public.ai_marking_run_keys($1) as k`, [
      scanned?.run_id
    ]);
    expect(after.map((r) => r.k)).not.toContain(page);
    expect(k1).toBeTruthy();
  });
});
