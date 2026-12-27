// Community project library PL-a1 (migration 0143): sharing, a parent's approval, the gate
// checks, the AI judge's decision rules, reports, appeals, the calibration gate and kill switch.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const MAKER = '00000000-0000-4000-8000-000000000031';
const READER = '00000000-0000-4000-8000-000000000041';
let t: TestDb;
let learner: string;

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

const SUB = 'a'.repeat(64);
const P1 = '1'.repeat(32);
const P2 = '2'.repeat(32);
const PHOTO = '00000000-0000-4000-8000-0000000000a1';
const CODE = '00000000-0000-4000-8000-0000000000c1';

const project = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    title: 'Waving rhino',
    description: 'A cardboard rhino that waves its head when you turn the crank.',
    difficulty: 1,
    phase: 1,
    grades: [4],
    parts: [{ part: 'cardboard-thick', qty: 2 }],
    safety_notes: ['Ask an adult to cut the slots.'],
    adult_help: true,
    photo_items: [PHOTO],
    code_item: CODE,
    steps: [{ body: 'Cut out the rhino parts.', photo_item: PHOTO }],
    ...over
  });

const shareAsLearner = (id = P1, over: Record<string, unknown> = {}) =>
  asLearner<{ s: string }>(
    learner,
    `select public.library_share($1, $2, $3::jsonb, true)::text as s`,
    [id, SUB, project(over)]
  ).then((r) => r[0]?.s);
const shareAsAdult = (id = P2, over: Record<string, unknown> = {}) =>
  t
    .as<{ s: string }>(MAKER, `select public.library_share($1, null, $2::jsonb, true)::text as s`, [
      id,
      project({ photo_items: [], code_item: null, steps: [], credit_name: 'Mr Maker', ...over })
    ])
    .then((r) => r[0]?.s);
const status = (id: string) =>
  one(
    t.owner<{ status: string; reasons: string[] }>(
      `select status::text, reasons from public.library_projects where id = $1`,
      [id]
    )
  );

const PASS = { pass: true, confidence: 0.97 };
const CLEAN = {
  child_safety: PASS,
  physical_safety: PASS,
  copyright: PASS,
  appropriate: PASS,
  person: { present: false, confidence: 0.98 }
};

const switchChildrenOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('community_projects_children', $1)`, [
    'Automated publishing signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('community_projects_children', true)`);
};
const calibrate = (passCritical = true, prompt = 'judge-1', model = 'model-a') =>
  t.service(`select public.library_calibration_record($1, $2, 320, 120, $3, 200, 185)`, [
    prompt,
    model,
    passCritical ? 120 : 119
  ]);
const autoOn = async () => {
  await calibrate();
  await t.as(ROOT, `select public.library_auto_publish(true)`);
};
const take = () =>
  t.service<{ run_id: string; strict_rules: boolean; appeal: boolean; photo_keys: string[] }>(
    `select run_id, strict_rules, appeal, photo_keys from public.library_judge_take(5)`
  );
const record = (
  run: string,
  checklist: unknown = CLEAN,
  quality = 3,
  opts: { gate?: string[]; second?: unknown; secondQuality?: number; prompt?: string } = {}
) =>
  one(
    t.service<{ s: string }>(
      `select public.library_judge_record($1, $2, $3::jsonb, $4::jsonb, $5, $6, 'model-a', $7)::text as s`,
      [
        run,
        opts.gate ?? [],
        JSON.stringify(checklist),
        opts.second === undefined ? null : JSON.stringify(opts.second),
        quality,
        opts.secondQuality ?? null,
        opts.prompt ?? 'judge-1'
      ]
    )
  ).then((r) => r.s);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [MAKER]: 'maker@example.org',
    [READER]: 'reader@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [TEACHER, PARENT, MAKER, READER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  learner = (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Zola', 4, 'rocket', 'en', '1.1', 'female') as id`,
        [enrol_token]
      )
    )
  ).id;
  await asLearner(learner, `select public.hand_in($1, 'p1-crank-01', now(), $2::jsonb, 0)`, [
    SUB,
    JSON.stringify([{ type: 'notes', prompt: 'made', body: 'A rhino that waves.' }])
  ]);
  await t.owner(
    `insert into public.submission_items (id, submission_id, type, position, object_key,
       content_type, bytes, sha256, face_check, description, runs, source)
     values ($1::uuid, $3, 'photo', 5, $5, 'image/webp', 1000, $4, 'passed',
             'The rhino', null, 'camera'),
            ($2::uuid, $3, 'code', 6, $6, 'application/json', 500, $4, null,
             null, true, 'editor')`,
    [PHOTO, CODE, SUB, 'f'.repeat(64), `sub/${SUB}/${PHOTO}`, `sub/${SUB}/${CODE}`]
  );
});

describe('sharing (PL-1, PL-2)', () => {
  it('is shut to learners while the legal switch is off; adults share and go to the judge', async () => {
    await expect(shareAsLearner()).rejects.toThrow(/not open yet/);
    expect(await shareAsAdult()).toBe('judging');
  });

  it('needs the licence and refuses a learner sharing someone else’s hand-in', async () => {
    await switchChildrenOn();
    await expect(
      asLearner(learner, `select public.library_share($1, $2, $3::jsonb, false)`, [
        P1,
        SUB,
        project()
      ])
    ).rejects.toThrow(/licence/);
    await expect(
      asLearner(learner, `select public.library_share($1, $2, $3::jsonb, true)`, [
        P1,
        'b'.repeat(64),
        project()
      ])
    ).rejects.toThrow(/your hand-ins/);
  });

  it('waits for a parent, who approves on to the judge or says no', async () => {
    await switchChildrenOn();
    expect(await shareAsLearner()).toBe('awaiting_parent');
    const row = await one(
      t.owner<{ under_13: boolean; credit_name: string; show_org: boolean }>(
        `select under_13, credit_name, show_org from public.library_projects where id = $1`,
        [P1]
      )
    );
    expect(row).toEqual({ under_13: true, credit_name: 'Zola', show_org: false });
    expect(
      await t.as(PARENT, `select id, nickname, title from public.library_awaiting_approval()`)
    ).toEqual([{ id: P1, nickname: 'Zola', title: 'Waving rhino' }]);
    expect(await t.as(READER, `select id from public.library_awaiting_approval()`)).toEqual([]);
    await expect(
      t.as(READER, `select public.library_parent_decide($1, true)`, [P1])
    ).rejects.toThrow(/not your child/);
    expect(
      await one(
        t.as<{ s: string }>(PARENT, `select public.library_parent_decide($1, true)::text as s`, [
          P1
        ])
      )
    ).toEqual({ s: 'judging' });

    // A new version after a parent says no goes back to the parent.
    expect(await shareAsLearner(P2)).toBe('awaiting_parent');
    await t.as(PARENT, `select public.library_parent_decide($1, false)`, [P2]);
    expect(await status(P2)).toEqual({ status: 'changes_requested', reasons: ['parent'] });
    expect(await shareAsLearner(P2)).toBe('awaiting_parent');
    expect(
      await one(
        t.owner<{ version: number }>(`select version from public.library_projects where id = $1`, [
          P2
        ])
      )
    ).toEqual({ version: 2 });
  });

  it('gate checks: names, unchecked photos and a program that never ran ask for changes', async () => {
    await switchChildrenOn();
    await shareAsLearner(P1, { description: 'My name is Thandi and I made a waving rhino.' });
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    expect(await status(P1)).toEqual({ status: 'changes_requested', reasons: ['name'] });

    await t.owner(`update public.submission_items set face_check = 'off' where id = $1`, [PHOTO]);
    await t.owner(`update public.submission_items set runs = false where id = $1`, [CODE]);
    await shareAsLearner(P2, { title: 'Zola rhino' });
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P2]);
    expect(await status(P2)).toEqual({
      status: 'changes_requested',
      reasons: ['photo_unchecked', 'program', 'name']
    });
  });
});

describe('the AI judge (PL-19, PL-20, PL-22)', () => {
  it('waits while auto-publishing is off; it can only go on after a passed calibration', async () => {
    await shareAsAdult();
    expect(await take()).toEqual([]);
    await expect(t.as(ROOT, `select public.library_auto_publish(true)`)).rejects.toThrow(
      /calibration/
    );
    expect((await calibrate(false))[0]).toEqual({ library_calibration_record: false });
    await expect(t.as(ROOT, `select public.library_auto_publish(true)`)).rejects.toThrow(
      /calibration/
    );
    await autoOn();
    const runs = await take();
    expect(runs).toHaveLength(1);
    expect(runs[0]?.strict_rules).toBe(false);
    // Taken once: not handed out again for 15 minutes.
    expect(await take()).toEqual([]);
  });

  it('publishes only clear passes with enough quality; fixable fails ask for changes', async () => {
    await autoOn();
    await shareAsAdult(P1);
    await shareAsAdult(P2);
    const [a, b] = await take();
    expect(await record(a?.run_id ?? '', CLEAN, 3)).toBe('published');
    expect(
      await record(
        b?.run_id ?? '',
        {
          ...CLEAN,
          physical_safety: { pass: false, confidence: 0.9, fixable: true, reason: 'adult_help' }
        },
        1
      )
    ).toBe('changes_requested');
    expect(await status(P2)).toEqual({
      status: 'changes_requested',
      reasons: ['adult_help', 'low_quality']
    });
    const log = await t.as<{ kind: string; outcome: string; model: string }>(
      ROOT,
      `select kind, outcome::text, model from public.library_decision_log(10) order by id`
    );
    expect(log).toEqual([
      { kind: 'judge', outcome: 'published', model: 'model-a' },
      { kind: 'judge', outcome: 'changes_requested', model: 'model-a' }
    ]);
  });

  it('declines what can’t be fixed, asks again on low confidence, and is strict for under-13s', async () => {
    await autoOn();
    await switchChildrenOn();
    await shareAsLearner(P1);
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    const [run] = await take();
    expect(run?.strict_rules).toBe(true);
    expect(run?.photo_keys).toEqual([`sub/${SUB}/${PHOTO}`]);
    expect(
      await record(run?.run_id ?? '', { ...CLEAN, person: { present: true, confidence: 0.95 } })
    ).toBe('changes_requested');
    expect(await status(P1)).toEqual({ status: 'changes_requested', reasons: ['person'] });

    await shareAsAdult(P2);
    const [r2] = await take();
    expect(
      await record(r2?.run_id ?? '', {
        ...CLEAN,
        copyright: { pass: false, confidence: 0.95, fixable: false, reason: 'copied' },
        appropriate: { pass: true, confidence: 0.6 }
      })
    ).toBe('declined');
    expect(await status(P2)).toEqual({ status: 'declined', reasons: ['copied'] });
  });

  it('a judge on another prompt switches auto-publishing off and the share waits', async () => {
    await autoOn();
    await shareAsAdult();
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 4, { prompt: 'judge-2' })).toBe('judging');
    expect(
      await t.as(ROOT, `select auto_publish, waiting from public.library_settings_read()`)
    ).toEqual([{ auto_publish: false, waiting: 1 }]);
  });

  it('hands the judge nothing and publishes nothing while auto-publishing is off; shares wait (MOD-g4ap)', async () => {
    const off = () =>
      t.owner(
        `insert into public.module_sub_values (sub, level, is_on, reason)
         values ('community_projects.ai_publish', 'platform', false, 'Judge paused for testing')`
      );
    const on = () =>
      t.owner(`delete from public.module_sub_values where sub = 'community_projects.ai_publish'`);
    await autoOn();
    await shareAsAdult(P1);
    await off();
    expect(await take()).toEqual([]);
    await on();
    const [run] = await take();
    // Switched off after the share was taken: the answer publishes nothing and the share waits.
    await off();
    expect(await record(run?.run_id ?? '', CLEAN, 4)).toBe('judging');
    expect(await status(P1)).toMatchObject({ status: 'judging' });
    // The owner's kill switch is not touched.
    expect(
      await t.as(ROOT, `select auto_publish, waiting from public.library_settings_read()`)
    ).toEqual([{ auto_publish: true, waiting: 1 }]);
    await on();
    const [again] = await take();
    expect(await record(again?.run_id ?? '', CLEAN, 4)).toBe('published');
  });

  it('hands the judge no more than the day’s runs (MOD-g4aw)', async () => {
    const limit = (value: number) =>
      t.as(
        ROOT,
        `select public.set_module_limit('community_projects.judge_runs_day', 'platform', null,
           null, null, null, $1, 'Testing judge runs a day')`,
        [value]
      );
    await expect(limit(5761)).rejects.toThrow();
    await autoOn();
    await shareAsAdult('6'.repeat(32));
    await shareAsAdult('7'.repeat(32));
    await shareAsAdult('8'.repeat(32));
    await limit(2);
    expect(await take()).toHaveLength(2);
    // The day's two runs are used: nothing more until they are older than 24 hours.
    await t.owner(`update public.library_runs set taken_at = now() - interval '20 minutes'`);
    expect(await take()).toEqual([]);
    await t.owner(`update public.library_runs set taken_at = now() - interval '25 hours'`);
    expect(await take()).toHaveLength(2);
    await limit(0);
    await t.owner(`update public.library_runs set taken_at = now() - interval '25 hours'`);
    expect(await take()).toEqual([]);
    // The owner's kill switch is not touched.
    expect(await t.as(ROOT, `select auto_publish from public.library_settings_read()`)).toEqual([
      { auto_publish: true }
    ]);
  });

  it('records the service’s own gate reasons before any AI answer', async () => {
    await autoOn();
    await shareAsAdult();
    const [run] = await take();
    expect(await record(run?.run_id ?? '', null, 0, { gate: ['unsafe_part'] })).toBe(
      'changes_requested'
    );
    expect(await status(P2)).toEqual({ status: 'changes_requested', reasons: ['unsafe_part'] });
  });

  it('pauses sharing after three declines in 30 days', async () => {
    await autoOn();
    const bad = {
      ...CLEAN,
      appropriate: { pass: false, confidence: 0.99, fixable: false, reason: 'unkind' }
    };
    for (const id of ['3', '4', '5']) {
      await shareAsAdult(id.repeat(32));
      const [run] = await take();
      await record(run?.run_id ?? '', bad);
    }
    await expect(shareAsAdult('6'.repeat(32))).rejects.toThrow(/paused/);
  });
});

describe('after a decision (PL-9, PL-21)', () => {
  it('a report hides at once and re-judges strictly; three reports keep it hidden', async () => {
    await autoOn();
    await shareAsAdult();
    const [run] = await take();
    await record(run?.run_id ?? '');
    await expect(
      t.as(READER, `select public.library_report($1, 'person')`, [P2])
    ).resolves.toBeDefined();
    expect(await status(P2)).toEqual({ status: 'judging', reasons: ['reported'] });
    const [again] = await take();
    expect(again?.strict_rules).toBe(true);
    expect(await record(again?.run_id ?? '')).toBe('published');

    await t.as(TEACHER, `select public.library_report($1, 'unkind')`, [P2]);
    const [r3] = await take();
    await record(r3?.run_id ?? '');
    await t.as(PARENT, `select public.library_report($1, 'other')`, [P2]);
    expect(await status(P2)).toEqual({ status: 'removed', reasons: ['reported'] });
    await expect(
      asLearner(learner, `select public.library_report($1, 'other')`, [P2])
    ).rejects.toThrow();
  });

  it('one appeal per decision, judged by two prompts with the stricter result standing', async () => {
    await autoOn();
    await shareAsAdult();
    const [run] = await take();
    await record(run?.run_id ?? '', CLEAN, 1);
    expect(await status(P2)).toEqual({ status: 'changes_requested', reasons: ['low_quality'] });
    await t.as(MAKER, `select public.library_appeal($1)`, [P2]);
    const [appeal] = await take();
    expect(appeal?.appeal).toBe(true);
    expect(await record(appeal?.run_id ?? '', CLEAN, 3, { second: CLEAN, secondQuality: 1 })).toBe(
      'changes_requested'
    );
    await expect(t.as(MAKER, `select public.library_appeal($1)`, [P2])).rejects.toThrow(/already/);
  });

  it('the maker or the parent withdraws at once', async () => {
    await switchChildrenOn();
    await shareAsLearner();
    await expect(t.as(READER, `select public.library_withdraw($1)`, [P1])).rejects.toThrow(
      /not your project/
    );
    await t.as(PARENT, `select public.library_withdraw($1)`, [P1]);
    expect((await status(P1)).status).toBe('withdrawn');
    expect(await asLearner(learner, `select id from public.my_library_projects()`)).toEqual([]);
  });
});

describe('files for the judge (PL-a2, migration 0144)', () => {
  it('lists a fresh run’s photo and program, and nothing once it is decided', async () => {
    await autoOn();
    await switchChildrenOn();
    await shareAsLearner();
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    const [run] = await take();
    const keys = await t.service<{ k: string }>(
      `select k from public.library_run_keys($1) k order by 1`,
      [run?.run_id]
    );
    expect(keys.map((r) => r.k).sort()).toEqual(
      [`sub/${SUB}/${PHOTO}`, `sub/${SUB}/${CODE}`].sort()
    );
    await expect(
      t.as(MAKER, `select public.library_run_keys($1)`, [run?.run_id])
    ).rejects.toThrow();
    await record(run?.run_id ?? '');
    expect(await t.service(`select * from public.library_run_keys($1)`, [run?.run_id])).toEqual([]);
  });
});

describe('share screens (PL-a3, migration 0145)', () => {
  it('says whether sharing is open: learners only with the legal switch on', async () => {
    const open = () =>
      asLearner<{ open: boolean; learner: boolean }>(
        learner,
        `select open, learner from public.library_can_share()`
      ).then((r) => r[0]);
    expect(await open()).toEqual({ open: false, learner: true });
    await switchChildrenOn();
    expect(await open()).toEqual({ open: true, learner: true });
    expect(
      await one(t.as<{ open: boolean }>(MAKER, `select open from public.library_can_share()`))
    ).toEqual({ open: true });
  });

  it('takes no new share or re-share while sharing is switched off; shares stay (MOD-g4t)', async () => {
    expect(await shareAsAdult(P2)).toBe('judging');
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('community_projects.sharing', 'platform', false, 'Sharing paused for testing')`
    );
    expect(
      await one(t.as<{ open: boolean }>(MAKER, `select open from public.library_can_share()`))
    ).toEqual({ open: false });
    await expect(shareAsAdult(P1)).rejects.toThrow(/sharing projects is switched off/);
    expect(await status(P2)).toMatchObject({ status: 'judging' });
    await t.owner(`delete from public.module_sub_values where sub = 'community_projects.sharing'`);
    expect(await shareAsAdult(P1)).toBe('judging');
  });

  it('takes no more new shares a week than the limit; re-shares pass and shares stay (MOD-g4ay)', async () => {
    const limit = (value: number, level = 'platform', org: string | null = null) =>
      t.as(
        ROOT,
        `select public.set_module_limit('community_projects.shares_per_week', $1, null, $2,
           null, null, $3, 'Testing shares a week')`,
        [level, org, value]
      );
    await expect(limit(51)).rejects.toThrow();
    // Nothing set: 50 a week, so nothing changes today.
    expect(await shareAsAdult('6'.repeat(32))).toBe('judging');
    expect(await shareAsAdult('7'.repeat(32))).toBe('judging');
    await limit(2);
    await expect(shareAsAdult('8'.repeat(32))).rejects.toThrow(/share 2 new projects a week/);
    // A re-share of a project already in the library is never counted or refused.
    await t.owner(`update public.library_projects set status = 'changes_requested' where id = $1`, [
      '6'.repeat(32)
    ]);
    expect(await shareAsAdult('6'.repeat(32))).toBe('judging');
    // Shares older than 7 days no longer count; the first share's date doesn't move.
    await t.owner(
      `update public.library_projects set first_shared_at = now() - interval '8 days'
        where id = $1`,
      ['6'.repeat(32)]
    );
    expect(await shareAsAdult('8'.repeat(32))).toBe('judging');
    // Each maker is counted alone: a learner's own shares start from nothing.
    await switchChildrenOn();
    await limit(1);
    expect(await shareAsLearner(P1)).toBe('awaiting_parent');
    await expect(shareAsLearner('9'.repeat(32))).rejects.toThrow(/this week/);
    // 0 takes no new share; projects already shared stay.
    await limit(0);
    await t.owner(`update public.library_projects set first_shared_at = now() - interval '8 days'`);
    await expect(shareAsAdult('a'.repeat(32))).rejects.toThrow(/aren't being taken this week/);
    expect(await status('7'.repeat(32))).toMatchObject({ status: 'judging' });
  });

  it('reads the shares-a-week limit for the organisation the share is credited to (MOD-g4ay)', async () => {
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.classes limit 1`)
    );
    await switchChildrenOn();
    await t.as(
      ROOT,
      `select public.set_module_limit('community_projects.shares_per_week', 'organisation', null,
         $1, null, null, 1, 'One a week for this school')`,
      [org]
    );
    expect(await shareAsLearner(P1)).toBe('awaiting_parent');
    await expect(shareAsLearner('9'.repeat(32))).rejects.toThrow(/share 1 new projects a week/);
    // An adult sharing with no organisation reads the platform's value.
    expect(await shareAsAdult('6'.repeat(32))).toBe('judging');
    expect(await shareAsAdult('7'.repeat(32))).toBe('judging');
  });

  it('lists the learner’s hand-ins with checked photos and a program that ran', async () => {
    const rows = await asLearner<{
      id: string;
      lesson: string;
      photos: unknown;
      code_item: string;
    }>(learner, `select id, lesson, photos, code_item from public.my_library_handins()`);
    expect(rows).toEqual([
      {
        id: SUB,
        lesson: 'p1-crank-01',
        photos: [{ id: PHOTO, description: 'The rhino', shot: null }],
        code_item: CODE
      }
    ]);
    expect(await t.as(MAKER, `select * from public.my_library_handins()`)).toEqual([]);
  });

  it('opens a project again for its maker only', async () => {
    await switchChildrenOn();
    await shareAsLearner();
    const mine = await asLearner<{ p: { title: string; steps: unknown[] } | null }>(
      learner,
      `select public.my_library_project($1) as p`,
      [P1]
    );
    expect(mine[0]?.p?.title).toBe('Waving rhino');
    expect(mine[0]?.p?.steps).toEqual([{ body: 'Cut out the rhino parts.', photo_item: PHOTO }]);
    expect(
      await one(t.as<{ p: unknown }>(READER, `select public.my_library_project($1) as p`, [P1]))
    ).toEqual({ p: null });
  });
});

describe('back office (PL-a4, migration 0146)', () => {
  it('a moderator hides a published project at once, with a reason in the audit log', async () => {
    await autoOn();
    await shareAsAdult(P2);
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
    await expect(
      t.as(READER, `select public.library_moderator_hide($1, 'Shows a phone number')`, [P2])
    ).rejects.toThrow(/moderator or an owner/);
    await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [TEACHER]);
    await expect(
      t.as(TEACHER, `select public.library_moderator_hide($1, 'no')`, [P2])
    ).rejects.toThrow(/say why/);
    await t.as(TEACHER, `select public.library_moderator_hide($1, 'Shows a phone number')`, [P2]);
    expect(await status(P2)).toEqual({ status: 'removed', reasons: ['moderator'] });
    const audit = await t.owner<{ reason: string }>(
      `select after ->> 'reason' as reason from public.audit_log
        where action = 'library.hide' and target = $1`,
      [P2]
    );
    expect(audit).toEqual([{ reason: 'Shows a phone number' }]);
    await expect(
      t.as(TEACHER, `select public.library_moderator_hide($1, 'Again, twice')`, [P2])
    ).rejects.toThrow(/only a published/);
  });
});

describe('public reads (PL-b1, migration 0147)', () => {
  const publish = async (id: string, learnerShare: boolean) => {
    if (learnerShare) {
      await shareAsLearner(id, { show_org: true });
      await t.as(PARENT, `select public.library_parent_decide($1, true)`, [id]);
    } else await shareAsAdult(id);
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };

  it('shows published projects to anyone, without owners or under-13 schools', async () => {
    await switchChildrenOn();
    await autoOn();
    await publish(P1, true);
    await publish(P2, false);
    const list = await t.anon<{ id: string; credit_name: string; credit_org: string | null }>(
      `select id, credit_name, credit_org from public.library_public_list(10) order by id`
    );
    expect(list).toEqual([
      { id: P1, credit_name: 'Zola', credit_org: null },
      { id: P2, credit_name: 'Mr Maker', credit_org: null }
    ]);
    const one = await t.anon<{ p: Record<string, unknown> }>(
      `select public.library_public_project($1) as p`,
      [P1]
    );
    expect(one[0]?.p).toMatchObject({ title: 'Waving rhino', photos: [PHOTO], program: CODE });
    expect(Object.keys(one[0]?.p ?? {})).not.toContain('owner_learner');
    expect(JSON.stringify(one[0]?.p)).not.toContain(learner);
  });

  it('serves only a published project’s own files, and hides learners when the switch goes off', async () => {
    await switchChildrenOn();
    await autoOn();
    await publish(P1, true);
    const key = (item: string) =>
      t
        .service<{ k: string | null }>(`select public.library_public_file($1, $2::uuid) as k`, [
          P1,
          item
        ])
        .then((r) => r[0]?.k);
    expect(await key(PHOTO)).toBe(`sub/${SUB}/${PHOTO}`);
    expect(await key(CODE)).toBe(`sub/${SUB}/${CODE}`);
    expect(await key('00000000-0000-4000-8000-0000000000ff')).toBeNull();
    await expect(
      t.anon(`select public.library_public_file($1, $2::uuid)`, [P1, PHOTO])
    ).rejects.toThrow();
    await t.as(ROOT, `select public.set_legal_switch('community_projects_children', false)`);
    expect(await t.anon(`select * from public.library_public_list(10)`)).toEqual([]);
    expect(await key(PHOTO)).toBeNull();
  });
});

describe('reactions (PL-c1, migration 0148)', () => {
  const publishAdult = async () => {
    await autoOn();
    await shareAsAdult(P2);
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };
  type Reactions = { counts: Record<string, number>; mine: string | null; own: boolean };
  const react = (who: string, kind: string | null) =>
    t
      .as<{ r: Reactions }>(who, `select public.library_react($1, $2) as r`, [P2, kind])
      .then((r) => r[0]?.r);

  it('one reaction per person: change it, or tap it again to remove it; counts without names', async () => {
    await publishAdult();
    expect(await react(READER, 'wow')).toMatchObject({ counts: { wow: 1 }, mine: 'wow' });
    expect(await react(PARENT, 'wow')).toMatchObject({ counts: { wow: 2 }, mine: 'wow' });
    // Changing moves the reaction; tapping the same one again removes it.
    expect(await react(READER, 'like')).toMatchObject({
      counts: { wow: 1, like: 1 },
      mine: 'like'
    });
    expect(await react(READER, 'like')).toMatchObject({ counts: { wow: 1 }, mine: null });
    const seen = await t.anon<{ r: Reactions }>(`select public.library_reactions_of($1) as r`, [
      P2
    ]);
    expect(seen[0]?.r).toMatchObject({ counts: { wow: 1 }, mine: null });
    // Nothing about who reacted can be read.
    expect(JSON.stringify(seen[0]?.r)).not.toContain(PARENT);
    await expect(t.as(READER, `select * from public.library_reactions`)).rejects.toThrow();
    const stored = await t.owner<{ reactor: string }>(
      `select reactor from public.library_reactions`
    );
    expect(stored[0]?.reactor).toMatch(/^[0-9a-f]{64}$/);
    expect(stored[0]?.reactor).not.toContain(PARENT);
  });

  it('refuses your own project, strangers, unknown emoji, and learners while the switch is off', async () => {
    await publishAdult();
    await expect(react(MAKER, 'love')).rejects.toThrow(/own project/);
    expect(
      (await t.as<{ r: Reactions }>(MAKER, `select public.library_reactions_of($1) as r`, [P2]))[0]
        ?.r.own
    ).toBe(true);
    await expect(react(READER, 'laugh')).rejects.toThrow(/not a reaction/);
    await expect(t.anon(`select public.library_react($1, 'like')`, [P2])).rejects.toThrow();
    await expect(
      asLearner(learner, `select public.library_react($1, 'like')`, [P2])
    ).rejects.toThrow(/not open to learners/);
    await switchChildrenOn();
    expect(
      (
        await asLearner<{ r: Reactions }>(
          learner,
          `select public.library_react($1, 'built') as r`,
          [P2]
        )
      )[0]?.r
    ).toMatchObject({ counts: { built: 1 }, mine: 'built' });
    // A project that isn't public has no reactions to read or give.
    await t.as(MAKER, `select public.library_withdraw($1)`, [P2]);
    expect(
      (await t.anon<{ r: unknown }>(`select public.library_reactions_of($1) as r`, [P2]))[0]?.r
    ).toBeNull();
    await expect(react(READER, 'like')).rejects.toThrow(/no such project/);
  });

  it('takes no new or changed reaction while reactions are switched off; counts stay (MOD-g4ac)', async () => {
    await publishAdult();
    expect(await react(READER, 'wow')).toMatchObject({ counts: { wow: 1 }, mine: 'wow' });
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('community_projects.reactions', 'platform', false, 'Reactions paused for testing')`
    );
    const seen = await t.as<{ r: Reactions & { can_react: boolean } }>(
      PARENT,
      `select public.library_reactions_of($1) as r`,
      [P2]
    );
    expect(seen[0]?.r).toMatchObject({ counts: { wow: 1 }, can_react: false });
    await expect(react(PARENT, 'love')).rejects.toThrow(/reactions are switched off/);
    await expect(react(READER, 'like')).rejects.toThrow(/reactions are switched off/);
    // Taking your own reaction back still works.
    expect(await react(READER, 'wow')).toMatchObject({ counts: {}, mine: null });
    await t.owner(
      `delete from public.module_sub_values where sub = 'community_projects.reactions'`
    );
    expect(await react(PARENT, 'love')).toMatchObject({ counts: { love: 1 }, mine: 'love' });
  });

  it('limits taps to 100 an hour per account', async () => {
    await publishAdult();
    for (let i = 0; i < 100; i++) await react(READER, i % 2 ? 'like' : 'love');
    await expect(react(READER, 'idea')).rejects.toThrow(/too many/);
    await t.owner(`update public.library_reaction_taps set tapped_at = now() - interval '2 hours'`);
    expect(await react(READER, 'idea')).toMatchObject({ mine: 'idea' });
  });
});

describe('reports in the back office (PL-c2, migration 0149)', () => {
  it('shows moderators how often and why a project was reported, never who', async () => {
    await autoOn();
    await shareAsAdult(P2);
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
    await t.as(READER, `select public.library_report($1, 'person')`, [P2]);
    // Hidden at once and back with the judge, under the strict rules.
    expect(await status(P2)).toEqual({ status: 'judging', reasons: ['reported'] });
    expect(await t.anon(`select * from public.library_public_list(10)`)).toEqual([]);

    await expect(t.as(READER, `select * from public.library_reports_queue()`)).rejects.toThrow(
      /moderator or an owner/
    );
    await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [TEACHER]);
    const queue = await t.as<Record<string, unknown>>(
      TEACHER,
      `select * from public.library_reports_queue()`
    );
    expect(queue).toEqual([
      expect.objectContaining({
        project_id: P2,
        title: 'Waving rhino',
        status: 'judging',
        reports: { person: 1 },
        total: 1
      })
    ]);
    expect(JSON.stringify(queue)).not.toContain(READER);
    // The moderator can hide it for good from here.
    await t.as(TEACHER, `select public.library_moderator_hide($1, 'A face in photo 2')`, [P2]);
    expect(await status(P2)).toEqual({ status: 'removed', reasons: ['moderator'] });
  });
});

describe('remixes (PL-c3, migration 0150)', () => {
  const P3 = '3'.repeat(32);
  const publishNext = async () => {
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };
  const shareAs = (who: string, id: string, credit: string) =>
    t.as(who, `select public.library_share($1, null, $2::jsonb, true)`, [
      id,
      project({ photo_items: [], code_item: null, steps: [], credit_name: credit })
    ]);
  const mark = (who: string, id: string, original: string) =>
    t.as(who, `select public.library_mark_remix($1, $2)`, [id, original]);
  const publicProject = (id: string) =>
    t
      .anon<{ p: Record<string, unknown> | null }>(
        `select public.library_public_project($1) as p`,
        [id]
      )
      .then((r) => r[0]?.p);

  it('a published remix credits the original, which lists it', async () => {
    await autoOn();
    await shareAsAdult(P2);
    await publishNext();
    await shareAs(READER, P3, 'Ms Reader');
    await mark(READER, P3, P2);
    await mark(READER, P3, P2); // again: harmless
    await publishNext();
    expect(await publicProject(P3)).toMatchObject({
      remix_of: { id: P2, title: 'Waving rhino', credit_name: 'Mr Maker' },
      remixes: []
    });
    expect(await publicProject(P2)).toMatchObject({
      remix_of: null,
      remixes: [{ id: P3, title: 'Waving rhino', credit_name: 'Ms Reader' }]
    });
    // Once published, the credit can't be moved.
    await t.as(TEACHER, `select public.library_share($1, null, $2::jsonb, true)`, [
      P1,
      project({ photo_items: [], code_item: null, steps: [], credit_name: 'Teacher' })
    ]);
    await publishNext();
    await expect(mark(READER, P3, P1)).rejects.toThrow(/published project/);
    // A remix that isn't public isn't listed; an original that goes leaves no link behind.
    await t.as(READER, `select public.library_withdraw($1)`, [P3]);
    expect(await publicProject(P2)).toMatchObject({ remixes: [] });
  });

  it('only your own share, of someone else’s published project', async () => {
    await autoOn();
    await shareAsAdult(P2);
    await shareAs(READER, P3, 'Ms Reader');
    // The original isn't published yet.
    await expect(mark(READER, P3, P2)).rejects.toThrow(/no such project/);
    await publishNext();
    await expect(mark(PARENT, P3, P2)).rejects.toThrow(/not your project/);
    await expect(t.anon(`select public.library_mark_remix($1, $2)`, [P3, P2])).rejects.toThrow();
    await shareAs(MAKER, P1, 'Mr Maker');
    await expect(mark(MAKER, P1, P2)).rejects.toThrow(/someone else/);
  });

  it('marks nothing new while remixing is switched off; credits stay (MOD-g4h)', async () => {
    await autoOn();
    await shareAsAdult(P2);
    await publishNext();
    await shareAs(READER, P3, 'Ms Reader');
    await mark(READER, P3, P2);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('community_projects.remixing', 'platform', false, 'Remixing paused for testing')`
    );
    await shareAs(PARENT, P1, 'A Parent');
    await expect(mark(PARENT, P1, P2)).rejects.toThrow(/switched off/);
    await publishNext();
    expect(await publicProject(P3)).toMatchObject({ remix_of: { id: P2 } });
  });
});

describe('the featured shelf (PL-c4a, migration 0151)', () => {
  const P3 = '3'.repeat(32);
  const P4 = '4'.repeat(32);
  const P5 = '5'.repeat(32);
  const publish = async (quality: number) => {
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, quality)).toBe('published');
  };
  const shareAs = (who: string, id: string, credit: string) =>
    t.as(who, `select public.library_share($1, null, $2::jsonb, true)`, [
      id,
      project({ photo_items: [], code_item: null, steps: [], credit_name: credit })
    ]);
  const feature = (month: string | null = null) =>
    one(
      t.service<{ n: number }>(`select public.library_feature_month($1::date) as n`, [month])
    ).then((r) => r.n);
  const shelf = (month: string) =>
    t.owner<{ project_id: string; place: number; kept_place: boolean; score: number }>(
      `select project_id, place, kept_place, score from public.library_featured
        where month = $1::date order by place`,
      [month]
    );
  const thisMonth = () => {
    const d = new Date();
    return `${String(d.getUTCFullYear())}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
  };

  beforeEach(async () => {
    await switchChildrenOn();
    await autoOn();
    // The learner's school is a no-fee school (quintile 2).
    await t.owner(`update public.organisations set quintile = 2 where kind = 'school'`);
    await t.as(ROOT, `select public.library_featured_settings(3, 1)`);
    await shareAsLearner(P1, { show_org: true });
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    await publish(3); // 30, a no-fee school
    await shareAsAdult(P2);
    await publish(5); // 50
    await shareAs(MAKER, P5, 'Mr Maker');
    await publish(4); // 40, but the same maker as P2
    await shareAs(READER, P3, 'Ms Reader');
    await publish(4); // 40
    await shareAs(TEACHER, P4, 'Teacher');
    await publish(2); // 20, and 5 for an "I built this"
    await t.as(READER, `select public.library_react($1, 'built')`, [P4]);
  });

  it('chooses one project per maker by score, keeping places for no-fee schools', async () => {
    expect(await feature()).toBe(3);
    expect(await shelf(thisMonth())).toEqual([
      { project_id: P2, place: 1, kept_place: false, score: 50 },
      { project_id: P3, place: 2, kept_place: false, score: 40 },
      { project_id: P1, place: 3, kept_place: true, score: 30 }
    ]);
    // Once a month: the hourly job does nothing more.
    expect(await feature()).toBe(0);
    const list = await t.anon<{ id: string; featured: number | null }>(
      `select id, featured from public.library_public_list(10) order by id`
    );
    expect(list).toEqual([
      { id: P1, featured: 3 },
      { id: P2, featured: 1 },
      { id: P3, featured: 2 },
      { id: P4, featured: null },
      { id: P5, featured: null }
    ]);
    const page = await t.anon<{ f: string | null }>(
      `select public.library_public_project($1) ->> 'featured' as f`,
      [P2]
    );
    expect(page[0]?.f).toBe(thisMonth());
    // Next month: nothing featured in the three months before comes back.
    const next = new Date(`${thisMonth()}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const nextMonth = next.toISOString().slice(0, 10);
    expect(await feature(nextMonth)).toBe(2);
    expect(await shelf(nextMonth)).toEqual([
      { project_id: P5, place: 1, kept_place: false, score: 40 },
      { project_id: P4, place: 2, kept_place: false, score: 25 }
    ]);
  });

  it('shows only projects still public; settings are for owners', async () => {
    await feature();
    await t.as(MAKER, `select public.library_withdraw($1)`, [P2]);
    const list = await t.anon<{ id: string }>(
      `select id from public.library_public_list(10) where featured is not null order by featured`
    );
    expect(list.map((r) => r.id)).toEqual([P3, P1]);
    await expect(t.anon(`select public.library_feature_month()`)).rejects.toThrow();
    await expect(t.as(READER, `select public.library_feature_month()`)).rejects.toThrow();
    await expect(t.as(READER, `select public.library_featured_settings(5, 2)`)).rejects.toThrow(
      /only an owner/
    );
    await expect(t.as(ROOT, `select public.library_featured_settings(5, 6)`)).rejects.toThrow(
      /kept places/
    );
    await expect(t.as(READER, `select * from public.library_featured_read()`)).rejects.toThrow(
      /back office/
    );
    const [read] = await t.as<{ places: number; no_fee: number; shelf: { public: boolean }[] }>(
      ROOT,
      `select places, no_fee, shelf from public.library_featured_read()`
    );
    expect(read).toMatchObject({ places: 3, no_fee: 1 });
    expect(read?.shelf.map((s) => s.public)).toEqual([false, true, true]);
  });
});

describe('maker badges (PL-c4b, migration 0152)', () => {
  it('a featured project earns its maker the Featured Maker badge, kept if withdrawn', async () => {
    await autoOn();
    await shareAsAdult(P2);
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 4)).toBe('published');
    const badges = (who: string) =>
      t.as<{ badge: string; project_id: string; title: string }>(
        who,
        `select badge, project_id, title from public.my_library_badges()`
      );
    expect(await badges(MAKER)).toEqual([]);
    await t.service(`select public.library_feature_month()`);
    expect(await badges(MAKER)).toEqual([
      { badge: 'featured-maker', project_id: P2, title: 'Waving rhino' }
    ]);
    expect(await badges(READER)).toEqual([]);
    expect(await asLearner(learner, `select * from public.my_library_badges()`)).toEqual([]);
    await expect(t.anon(`select * from public.my_library_badges()`)).rejects.toThrow();
    await t.as(MAKER, `select public.library_withdraw($1)`, [P2]);
    expect(await badges(MAKER)).toHaveLength(1);
    // Not once a moderator has removed it.
    await t.owner(`update public.library_projects set status = 'removed' where id = $1`, [P2]);
    expect(await badges(MAKER)).toEqual([]);
  });
});

describe('maker levels, points and titles (PL-e1, migration 0153)', () => {
  const P3 = '3'.repeat(32);
  const P4 = '4'.repeat(32);
  const P5 = '5'.repeat(32);
  type Card = Record<string, number | null>;
  const publish = async () => {
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };
  const shareAs = (who: string, id: string, credit: string) =>
    t.as(who, `select public.library_share($1, null, $2::jsonb, true)`, [
      id,
      project({ photo_items: [], code_item: null, steps: [], credit_name: credit })
    ]);
  const card = (who: string) =>
    one(t.as<{ c: Card }>(who, `select public.my_maker_card() as c`)).then((r) => r.c);
  const react = (who: string, id: string, kind: string) =>
    t.as(who, `select public.library_react($1, $2)`, [id, kind]);
  const age = (who: string, days: number) =>
    t.owner(
      `update public.adults set created_at = now() - make_interval(days => $2) where user_id = $1`,
      [who, days]
    );
  const settings = (over: Record<string, unknown> = {}) => {
    const s = {
      weights: [1, 2, 3, 4, 5],
      remix: 8,
      levels: [3, 7, 11, 16, 21],
      bonus: [50, 100, 150, 250, 400],
      titles: [100, 400, 1000, 2500],
      days: 7,
      daily: 20,
      ...over
    };
    return t.as(ROOT, `select public.library_reward_settings_set($1, $2, $3, $4, $5, $6, $7)`, [
      s.weights,
      s.remix,
      s.levels,
      s.bonus,
      s.titles,
      s.days,
      s.daily
    ]);
  };

  beforeEach(async () => {
    await autoOn();
    await shareAsAdult(P2);
    await publish();
    await shareAs(MAKER, P4, 'Mr Maker');
    await publish();
  });

  it('three published projects make a Tinkerer; reactions and remixes add points', async () => {
    expect(await card(MAKER)).toMatchObject({ published: 2, level: 0, points: 0, title: 0 });
    await shareAs(MAKER, P5, 'Mr Maker');
    await publish();
    // A new account's reaction gives no points; an older one's does.
    await react(PARENT, P2, 'love');
    await age(READER, 8);
    await react(READER, P2, 'built');
    // Changing a reaction moves its points (none stay none).
    await age(PARENT, 8);
    await react(PARENT, P2, 'wow');
    // A published remix by someone else: 8 points.
    await shareAs(READER, P3, 'Ms Reader');
    await t.as(READER, `select public.library_mark_remix($1, $2)`, [P3, P2]);
    await publish();
    expect(await card(MAKER)).toEqual({
      published: 3,
      level: 1,
      next_level_at: 7,
      bonus: 50,
      reaction_points: 5,
      remixes: 1,
      remix_points: 8,
      points: 63,
      title: 0,
      next_title_at: 100
    });
    const badges = await t.as<{ badge: string }>(
      MAKER,
      `select badge from public.my_library_badges()`
    );
    expect(badges.map((b) => b.badge)).toEqual(['level-tinkerer']);
    const page = await t.anon<{ m: unknown }>(
      `select public.library_public_project($1) -> 'maker' as m`,
      [P2]
    );
    expect(page[0]?.m).toEqual({ level: 1, title: 0 });
    // A withdrawn project still counts; a removed one doesn't.
    await t.as(MAKER, `select public.library_withdraw($1)`, [P5]);
    expect(await card(MAKER)).toMatchObject({ published: 3, level: 1 });
    await t.owner(`update public.library_projects set status = 'removed' where id = $1`, [P5]);
    expect(await card(MAKER)).toMatchObject({ published: 2, level: 0, bonus: 0 });
    // Settings change everyone's card at once.
    await settings({ titles: [10, 400, 1000, 2500] });
    expect(await card(MAKER)).toMatchObject({ points: 13, title: 1, next_title_at: 400 });
  });

  it('at most the daily number of reactions give points; settings are for owners', async () => {
    await age(READER, 8);
    await settings({ daily: 1 });
    await react(READER, P2, 'built');
    await react(READER, P4, 'built');
    expect(await card(MAKER)).toMatchObject({ reaction_points: 5 });
    const flags = await t.owner<{ points: boolean }>(
      `select points from public.library_reactions order by project`
    );
    expect(flags.map((f) => f.points)).toEqual([true, false]);
    await expect(
      t.as(
        READER,
        `select public.library_reward_settings_set('{1,2,3,4,5}', 8, '{3,7,11,16,21}',
        '{50,100,150,250,400}', '{100,400,1000,2500}', 7, 20)`
      )
    ).rejects.toThrow(/only an owner/);
    await expect(settings({ levels: [3, 3, 11, 16, 21] })).rejects.toThrow();
    await expect(settings({ weights: [1, 2, 3] })).rejects.toThrow();
    await expect(t.as(READER, `select public.library_reward_settings_read()`)).rejects.toThrow(
      /back office/
    );
    const [read] = await t.as<{ s: { daily_point_reactions: number } }>(
      ROOT,
      `select public.library_reward_settings_read() as s`
    );
    expect(read?.s.daily_point_reactions).toBe(1);
    expect(await t.anon(`select public.my_maker_card()`).catch(() => 'refused')).toBe('refused');
    expect(await card(READER)).toMatchObject({ published: 0, level: 0, points: 0 });
  });
});

describe('top makers boards (PL-e2, migration 0154)', () => {
  type Row = { name: string; org: string | null; points: number; level: number; title: number };
  const publish = async () => {
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };
  const boards = (from = `current_date - 30`, to = `current_date + 30`) =>
    one(
      t.anon<{ b: Record<string, Row[]> }>(`select public.library_boards(${from}, ${to}) as b`)
    ).then((r) => r.b);
  const react = (who: string, id: string, kind: string) =>
    t.as(who, `select public.library_react($1, $2)`, [id, kind]);

  beforeEach(async () => {
    await autoOn();
    await shareAsAdult(P2);
    await publish();
    await t.owner(`update public.adults set created_at = now() - interval '8 days'`);
  });

  it('ranks makers by the points they earned in the season, per grade band', async () => {
    expect(await boards()).toEqual({});
    await react(READER, P2, 'built');
    expect(await boards()).toEqual({
      adults: [{ name: 'Mr Maker', org: null, points: 5, level: 0, title: 0 }]
    });
    // Points from before the season don't count; a window is at most 400 days.
    expect(await boards(`current_date + 1`, `current_date + 30`)).toEqual({});
    await expect(boards(`current_date - 401`, `current_date`)).rejects.toThrow(/400 days/);
    // A level reached in the season adds its bonus.
    await t.as(ROOT, `select public.library_reward_settings_set($1, 8, $2, $3, $4, 7, 20)`, [
      [1, 2, 3, 4, 5],
      [1, 7, 11, 16, 21],
      [50, 100, 150, 250, 400],
      [100, 400, 1000, 2500]
    ]);
    expect((await boards())['adults']).toEqual([
      { name: 'Mr Maker', org: null, points: 55, level: 1, title: 0 }
    ]);

    // Children show in their grade band (and on the no-fee board) once their projects are public.
    await switchChildrenOn();
    expect(await shareAsLearner()).toBe('awaiting_parent');
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    await publish();
    await react(READER, P1, 'love');
    await t.owner(`update public.organisations set quintile = 2`);
    const all = await boards();
    expect(all['4-6']).toEqual([{ name: 'Zola', org: null, points: 52, level: 1, title: 0 }]);
    expect(all['no_fee']).toEqual(all['4-6']);

    // A parent can hide their child; nobody else can.
    const [kids] = await t.as<{ k: { nickname: string; hidden: boolean }[] }>(
      PARENT,
      `select public.my_children_boards() as k`
    );
    expect(kids?.k).toMatchObject([{ nickname: 'Zola', hidden: false }]);
    await expect(
      t.as(READER, `select public.library_board_hide($1, true)`, [learner])
    ).rejects.toThrow(/parent or guardian/);
    await t.as(PARENT, `select public.library_board_hide($1, true)`, [learner]);
    expect(Object.keys(await boards())).toEqual(['adults']);
    const [again] = await t.as<{ k: { hidden: boolean }[] }>(
      PARENT,
      `select public.my_children_boards() as k`
    );
    expect(again?.k[0]?.hidden).toBe(true);
    await t.as(PARENT, `select public.library_board_hide($1, false)`, [learner]);
    expect(Object.keys(await boards()).sort()).toEqual(['4-6', 'adults', 'no_fee']);
  });
});

describe('maker certificates and notices (PL-e3a, migration 0155)', () => {
  const publish = async () => {
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };
  const sweep = () =>
    one(t.service<{ n: number }>(`select public.library_maker_sweep() as n`)).then((r) => r.n);

  it('records each new badge once: news for the maker, a badge award and a parent note', async () => {
    await autoOn();
    await t.as(ROOT, `select public.library_reward_settings_set($1, 8, $2, $3, $4, 7, 20)`, [
      [1, 2, 3, 4, 5],
      [1, 7, 11, 16, 21],
      [50, 100, 150, 250, 400],
      [10, 400, 1000, 2500]
    ]);
    await switchChildrenOn();
    expect(await shareAsLearner()).toBe('awaiting_parent');
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    await publish();
    await shareAsAdult(P2);
    await publish();

    // Level 1 (bonus 50) makes both Tinkerers and Trailblazers.
    expect(await sweep()).toBe(4);
    expect(await sweep()).toBe(0);
    const news = await asLearner<{ badge: string }>(
      learner,
      `select badge from public.my_maker_news()`
    );
    expect(news.map((n) => n.badge).sort()).toEqual(['level-tinkerer', 'title-trailblazer']);
    const awards = await t.owner<{ badge_id: string }>(
      `select badge_id from public.badge_awards where learner_id = $1 order by badge_id`,
      [learner]
    );
    expect(awards.map((a) => a.badge_id)).toEqual(['level-tinkerer', 'title-trailblazer']);
    const notes = await t.owner<{ body: string; learner_id: string }>(
      `select body, learner_id from public.parent_messages
        where user_id = $1 and kind = 'badge' order by body`,
      [PARENT]
    );
    expect(notes).toEqual([
      { body: 'level-tinkerer', learner_id: learner },
      { body: 'title-trailblazer', learner_id: learner }
    ]);
    // An adult maker gets news only.
    const adult = await t.as<{ badge: string }>(MAKER, `select badge from public.my_maker_news()`);
    expect(adult).toHaveLength(2);
    const badges = await t.as<{ badge: string }>(
      MAKER,
      `select badge from public.my_library_badges()`
    );
    expect(badges.map((b) => b.badge)).toEqual(['title-trailblazer', 'level-tinkerer']);

    // Closing the news; a title lost later is never announced again or taken away.
    await asLearner(learner, `select public.my_maker_news_seen()`);
    expect(await asLearner(learner, `select badge from public.my_maker_news()`)).toEqual([]);
    await t.as(ROOT, `select public.library_reward_settings_set($1, 8, $2, $3, $4, 7, 20)`, [
      [1, 2, 3, 4, 5],
      [1, 7, 11, 16, 21],
      [50, 100, 150, 250, 400],
      [100, 400, 1000, 2500]
    ]);
    expect(await sweep()).toBe(0);
    expect(
      await t.owner(`select 1 from public.badge_awards where badge_id = 'title-trailblazer'`)
    ).toHaveLength(1);
    await expect(t.as(MAKER, `select public.library_maker_sweep()`)).rejects.toThrow();
  });
});

describe('swapping-ring flags (PL-e3b, migration 0156)', () => {
  const P3 = '3'.repeat(32);
  const P4 = '4'.repeat(32);
  const P5 = '5'.repeat(32);
  const publish = async () => {
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };
  const shareAs = (who: string, id: string, credit: string) =>
    t.as(who, `select public.library_share($1, null, $2::jsonb, true)`, [
      id,
      project({ photo_items: [], code_item: null, steps: [], credit_name: credit })
    ]);
  const react = (who: string, id: string, kind: string) =>
    t.as(who, `select public.library_react($1, $2)`, [id, kind]);
  type Flag = { a: string; b: string; a_name: string; b_name: string; a_to_b: number };
  const flags = () =>
    t.as<Flag>(
      ROOT,
      `select a, b, a_name, b_name, a_to_b, b_to_a from public.library_ring_flags(30, 2)`
    );
  const card = (who: string) =>
    one(t.as<{ c: { reaction_points: number } }>(who, `select public.my_maker_card() as c`)).then(
      (r) => r.c
    );

  it('flags two makers who mostly react to each other; a moderator removes their reactions', async () => {
    await autoOn();
    for (const [who, id, name] of [
      [MAKER, P2, 'Mr Maker'],
      [MAKER, P4, 'Mr Maker'],
      [READER, P3, 'Ms Reader'],
      [READER, P5, 'Ms Reader']
    ] as const) {
      await shareAs(who, id, name);
      await publish();
    }
    await t.owner(`update public.adults set created_at = now() - interval '8 days'`);
    await react(MAKER, P3, 'built');
    await react(MAKER, P5, 'built');
    await react(READER, P2, 'built');
    expect(await flags()).toEqual([]);
    await react(READER, P4, 'built');
    const [flag] = await flags();
    expect(flag).toMatchObject({ a_to_b: 2, b_to_a: 2 });
    expect([flag?.a_name, flag?.b_name].sort()).toEqual(['Mr Maker', 'Ms Reader']);
    // A parent's reaction to one of them doesn't make it a ring.
    await react(PARENT, P2, 'like');
    expect(await flags()).toHaveLength(1);

    await expect(t.as(READER, `select public.library_ring_flags()`)).rejects.toThrow(/moderator/);
    await expect(
      t.as(ROOT, `select public.library_ring_decide($1, $2, true, '')`, [flag?.a, flag?.b])
    ).rejects.toThrow(/reason/);
    expect(await card(MAKER)).toMatchObject({ reaction_points: 11 });
    const [removed] = await t.as<{ n: number }>(
      ROOT,
      `select public.library_ring_decide($1, $2, true, 'Swapping reactions') as n`,
      [flag?.b, flag?.a]
    );
    expect(removed?.n).toBe(4);
    expect(await flags()).toEqual([]);
    expect(await card(MAKER)).toMatchObject({ reaction_points: 1 });
    expect(
      await t.owner(`select 1 from public.library_reactions where project = $1`, [P2])
    ).toHaveLength(1);
    expect(
      await t.owner(`select 1 from public.audit_log where action = 'library.ring'`)
    ).toHaveLength(1);
  });

  it('a pair marked fine shows again only with newer reactions', async () => {
    await autoOn();
    for (const [who, id, name] of [
      [MAKER, P2, 'Mr Maker'],
      [MAKER, P4, 'Mr Maker'],
      [READER, P3, 'Ms Reader'],
      [READER, P5, 'Ms Reader']
    ] as const) {
      await shareAs(who, id, name);
      await publish();
    }
    await t.owner(`update public.adults set created_at = now() - interval '8 days'`);
    for (const [who, id] of [
      [MAKER, P3],
      [MAKER, P5],
      [READER, P2],
      [READER, P4]
    ] as const)
      await react(who, id, 'like');
    const [flag] = await flags();
    await t.as(ROOT, `select public.library_ring_decide($1, $2, false, 'Twin siblings, fine')`, [
      flag?.a,
      flag?.b
    ]);
    expect(await flags()).toEqual([]);
    await react(MAKER, P3, 'wow');
    expect(await flags()).toHaveLength(1);
  });
});

describe('library statistics (PL-e3c, migration 0157)', () => {
  const publish = async () => {
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
  };
  const stat = (measure: string) =>
    t.owner<{
      kind: string;
      item: string | null;
      grade: number | null;
      user_type: string;
      value: number;
    }>(
      `select kind, item, grade, user_type, value::int as value from public.stats_daily
        where measure = $1 order by user_type, kind`,
      [measure]
    );

  it('counts makers by level, title and projects, publishing, reactions and levels reached', async () => {
    await autoOn();
    await t.as(ROOT, `select public.library_reward_settings_set($1, 8, $2, $3, $4, 7, 20)`, [
      [1, 2, 3, 4, 5],
      [1, 7, 11, 16, 21],
      [50, 100, 150, 250, 400],
      [100, 400, 1000, 2500]
    ]);
    await switchChildrenOn();
    expect(await shareAsLearner()).toBe('awaiting_parent');
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    await publish();
    await shareAsAdult(P2);
    await publish();
    await t.owner(`update public.adults set created_at = now() - interval '8 days'`);
    await t.as(READER, `select public.library_react($1, 'love')`, [P1]);
    await t.as(READER, `select public.library_react($1, 'built')`, [P2]);
    await t.service(`select public.library_maker_sweep()`);

    await t.service(`select public.build_stats()`);
    const level = await stat('library_makers_level');
    expect(level.map((r) => [r.user_type, r.kind, r.grade, r.value])).toEqual([
      ['adult', 'tinkerer', null, 1],
      ['school', 'tinkerer', 4, 1]
    ]);
    expect((await stat('library_makers_title')).map((r) => [r.kind, r.value])).toEqual([
      ['spark', 1],
      ['spark', 1]
    ]);
    expect((await stat('library_makers_projects')).map((r) => r.kind)).toEqual(['one', 'one']);
    expect((await stat('library_published')).map((r) => [r.kind, r.item, r.value])).toEqual([
      ['original', 'build', 1],
      ['original', 'build', 1]
    ]);
    // PL-d3 (migration 0159): shared, and built by readers, by phase.
    expect((await stat('library_shared')).map((r) => [r.user_type, r.kind, r.item])).toEqual([
      ['adult', 'original', 'build'],
      ['school', 'original', 'build']
    ]);
    expect((await stat('library_built')).map((r) => [r.kind, r.item, r.value])).toEqual([
      ['built', 'build', 1]
    ]);
    expect((await stat('library_reactions')).map((r) => [r.kind, r.value]).sort()).toEqual([
      ['built', 1],
      ['love', 1]
    ]);
    expect((await stat('library_levels_reached')).map((r) => [r.kind, r.item])).toEqual([
      ['tinkerer', '0-1m'],
      ['tinkerer', '0-1m']
    ]);
    // Built again the same day: nothing counted twice.
    await t.service(`select public.build_stats()`);
    expect(await stat('library_makers_level')).toHaveLength(2);
    expect((await stat('library_published')).map((r) => r.value)).toEqual([1, 1]);
    expect((await stat('library_built')).map((r) => r.value)).toEqual([1]);
  });
});

describe('project translations (PL-d2, migration 0158)', () => {
  const words = (lang: string) =>
    one(
      t.anon<{ w: Record<string, { title: string }> }>(
        `select public.library_public_words($1) as w`,
        [lang]
      )
    ).then((r) => r.w);
  const save = (who: string, title: string) =>
    t.as(who, `select public.library_translation_save($1, 'zu', $2, $3)`, [
      P2,
      title,
      'Incazelo yephrojekthi enhle'
    ]);
  const setUp = async () => {
    await autoOn();
    await shareAsAdult();
    const [run] = await take();
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
    // TEACHER translates isiZulu; READER reviews it.
    await t.as(ROOT, `select public.grant_role($1, 'translator')`, [TEACHER]);
    await t.as(ROOT, `select public.grant_role($1, 'reviewer')`, [READER]);
    for (const [u, name] of [
      [TEACHER, 'Translator 1'],
      [READER, 'Reviewer 2']
    ] as const) {
      await t.as(u, `select public.set_reviewer_name($1)`, [name]);
      await t.as(u, `select public.set_reviewer_languages(array['zu'])`);
    }
  };

  it('a translator drafts, another reviewer publishes, and the public reads it', async () => {
    await setUp();
    await expect(save(READER, 'Isihloko')).rejects.toThrow(/translators/);
    await save(TEACHER, 'Indlulamithi enikizayo');
    expect(await words('zu')).toEqual({});
    const queue = await t.as<{ project_id: string; t_status: string }>(
      READER,
      `select project_id, t_status from public.library_translation_queue('zu')`
    );
    expect(queue).toEqual([{ project_id: P2, t_status: 'draft' }]);
    // The translator can't publish their own words.
    await t.as(ROOT, `select public.grant_role($1, 'reviewer')`, [TEACHER]);
    await expect(
      t.as(TEACHER, `select public.library_translation_publish($1, 'zu')`, [P2])
    ).rejects.toThrow(/other than the translator/);
    await t.as(READER, `select public.library_translation_publish($1, 'zu')`, [P2]);
    expect(await words('zu')).toEqual({
      [P2]: { title: 'Indlulamithi enikizayo', description: 'Incazelo yephrojekthi enhle' }
    });
    expect(await words('xh')).toEqual({});
    // Unpublish takes it off at once.
    await t.as(READER, `select public.library_translation_unpublish($1, 'zu')`, [P2]);
    expect(await words('zu')).toEqual({});
  });

  it('a new version of the project hides the old translation; a language not read is refused', async () => {
    await setUp();
    await save(TEACHER, 'Indlulamithi enikizayo');
    await t.as(READER, `select public.library_translation_publish($1, 'zu')`, [P2]);
    await t.owner(`update public.library_projects set version = version + 1 where id = $1`, [P2]);
    expect(await words('zu')).toEqual({});
    await expect(
      t.as(
        TEACHER,
        `select public.library_translation_save($1, 'xh', 'Isihloko', 'Inkcazo ende')`,
        [P2]
      )
    ).rejects.toThrow(/translators/);
    await expect(t.anon(`select * from public.library_translation_queue('zu')`)).rejects.toThrow();
  });
});

describe('modules (MOD-c4)', () => {
  it('community projects switched off for the school stop its learners sharing; shared ones stay', async () => {
    await switchChildrenOn();
    await shareAsLearner(P1);
    const { org } = await one(
      t.owner<{ org: string }>(`select id as org from public.organisations limit 1`)
    );
    const { cls } = await one(
      t.owner<{ cls: string }>(`select id as cls from public.classes limit 1`)
    );
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [cls, learner]
    );
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'community_projects', 'off', 'Testing the module')`,
      [org]
    );
    await expect(shareAsLearner('3'.repeat(32))).rejects.toThrow(/not switched on/);
    expect((await status(P1)).status).toBeTruthy();
    // An adult with no organisation is not affected by the school's setting.
    expect(await shareAsAdult(P2)).toBeTruthy();
  });
});

describe('circuits (electronics lab EL-i3a, migration 0217)', () => {
  const CIRCUIT = '00000000-0000-4000-8000-0000000000e1';
  const OTHER = '00000000-0000-4000-8000-0000000000e2';
  const addFile = (id: string, position: number) =>
    t.owner(
      `insert into public.submission_items (id, submission_id, type, position, object_key,
         content_type, bytes, sha256, source)
       values ($1::uuid, $2, 'file', $3, $4, 'application/json', 300, $5, 'editor')`,
      [id, SUB, position, `sub/${SUB}/${id}`, 'e'.repeat(64)]
    );

  it('lists the hand-in’s circuit and shares it, judged and served like the program', async () => {
    await addFile(CIRCUIT, 14);
    await switchChildrenOn();
    await autoOn();
    const [h] = await asLearner<{ circuit_item: string | null }>(
      learner,
      `select circuit_item from public.my_library_handins()`
    );
    expect(h?.circuit_item).toBe(CIRCUIT);
    await shareAsLearner(P1, { circuit_item: CIRCUIT });
    const mine = await asLearner<{ p: Record<string, unknown> }>(
      learner,
      `select public.my_library_project($1) as p`,
      [P1]
    );
    expect(mine[0]?.p['circuit_item']).toBe(CIRCUIT);
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    const [run] = await t.service<{ run_id: string; circuit_key: string | null }>(
      `select run_id, circuit_key from public.library_judge_take(5)`
    );
    expect(run?.circuit_key).toBe(`sub/${SUB}/${CIRCUIT}`);
    const keys = await t.service<{ k: string }>(`select public.library_run_keys($1) as k`, [
      run?.run_id
    ]);
    expect(keys.map((k) => k.k)).toContain(`sub/${SUB}/${CIRCUIT}`);
    expect(await record(run?.run_id ?? '', CLEAN, 3)).toBe('published');
    const pub = await t.anon<{ p: Record<string, unknown> }>(
      `select public.library_public_project($1) as p`,
      [P1]
    );
    expect(pub[0]?.p['circuit']).toBe(CIRCUIT);
    const [file] = await t.service<{ k: string | null }>(
      `select public.library_public_file($1, $2::uuid) as k`,
      [P1, CIRCUIT]
    );
    expect(file?.k).toBe(`sub/${SUB}/${CIRCUIT}`);
  });

  it('holds back a circuit that isn’t the hand-in’s own, and adults share none', async () => {
    await addFile(OTHER, 15);
    await switchChildrenOn();
    await shareAsLearner(P1, { circuit_item: OTHER });
    await t.as(PARENT, `select public.library_parent_decide($1, true)`, [P1]);
    expect(await status(P1)).toMatchObject({
      status: 'changes_requested',
      reasons: ['circuit']
    });
    await shareAsAdult(P2, { circuit_item: CIRCUIT });
    const [p] = await t.owner<{ c: string | null }>(
      `select circuit_item as c from public.library_projects where id = $1`,
      [P2]
    );
    expect(p?.c).toBeNull();
  });
});
