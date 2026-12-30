// Foundations FO-g1 (migration 0172; docs/specs/foundations.md FO-30, FO-31): foundation learners
// in our impact reporting, and the foundation's own impact report from the same counts.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const EDITOR = '00000000-0000-4000-8000-000000000032';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const PARENT = '00000000-0000-4000-8000-000000000036';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [EDITOR]: 'editor@example.org',
    [VERIFIER]: 'verifier@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, EDITOR, PARENT]) await t.as(u, `select public.touch_adult()`);
});

async function setUp() {
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
         null, 'NPO-987-654', true) as id`
    )
  );
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  const { id: centre } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_foundation_centre($1, null, 'Soweto Centre', 'Gauteng', 'township') as id`,
      [org]
    )
  );
  const { id: klass } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.create_centre_class($1, 'Saturday robots', '3-4', 'en') as id`,
      [centre]
    )
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(LEAD, `select enrol_token from public.classes where id = $1`, [
      klass
    ])
  );
  await t.as(
    PARENT,
    `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female')`,
    [enrol_token]
  );
  const { token } = await one(
    t.as<{ token: string }>(
      LEAD,
      `select public.create_staff_invitation($1, 'content_editor'::public.staff_role) as token`,
      [org]
    )
  );
  await t.as(EDITOR, `select public.accept_staff_invitation($1)`, [token]);
  return org;
}

/** Daily counts for the foundation, as the nightly job writes them. */
const counts = (org: string, rows: [string, string | null, number][]) =>
  Promise.all(
    rows.map(([day, gender, value]) =>
      t.db.query(
        `insert into public.stats_daily (day, measure, gender, user_type, organisation_id, value)
         values ($1, 'badges_awarded', $2, 'foundation', $3, $4)`,
        [day, gender, org, value]
      )
    )
  );

describe('foundation learners in our impact reporting (FO-30)', () => {
  it('counts a foundation class learner for the foundation, with user type foundation', async () => {
    const org = await setUp();
    const facts = await t.db.query<{ user_type: string; organisation_id: string }>(
      `select user_type, organisation_id from public.stats_learner_facts`
    );
    expect(facts.rows).toEqual([{ user_type: 'foundation', organisation_id: org }]);
    const orgs = await t.as<{ kind: string }>(
      ROOT,
      `select kind from public.report_organisations()`
    );
    expect(orgs.map((o) => o.kind)).toContain('foundation');
    await t.as(ROOT, `select public.save_report_scope(null, 'Foundations we fund', $1)`, [[org]]);
  });
});

describe("the foundation's own impact report (FO-31)", () => {
  it('gives its admin counts for its own organisation only, small groups hidden', async () => {
    const org = await setUp();
    await counts(org, [
      ['2026-11-03', 'female', 14],
      ['2026-11-04', 'female', 6],
      ['2026-11-05', 'male', 4],
      ['2026-11-06', null, 15]
    ]);
    // Another organisation's counts never appear.
    await t.db.query(
      `insert into public.stats_daily (day, measure, gender, user_type, organisation_id, value)
       values ('2026-11-03', 'badges_awarded', 'male', 'school', gen_random_uuid(), 50)`
    );
    const total = await t.as<{ value: number }>(
      LEAD,
      `select value from public.foundation_impact_cells($1, 'badges_awarded', '2026-11-01',
         '2026-11-30')`,
      [org]
    );
    expect(total.map((r) => Number(r.value))).toEqual([39]);
    const split = await t.as<{
      cell: { gender: string };
      value: number | null;
      suppressed: boolean;
    }>(
      LEAD,
      `select cell, value, suppressed from public.foundation_impact_cells($1, 'badges_awarded',
         '2026-11-01', '2026-11-30', array['gender'])`,
      [org]
    );
    expect(split.map((r) => ({ ...r, value: r.value === null ? null : Number(r.value) }))).toEqual([
      { cell: { gender: 'female' }, value: 20, suppressed: false },
      { cell: { gender: 'male' }, value: null, suppressed: true },
      // With one small group, the next smallest is hidden too, so a total can't reveal it.
      { cell: { gender: null }, value: null, suppressed: true }
    ]);
    // Owners see it from the back office too.
    expect(
      await t.as(
        ROOT,
        `select * from public.foundation_impact_cells($1, 'badges_awarded',
        '2026-11-01', '2026-11-30')`,
        [org]
      )
    ).toHaveLength(1);
  });

  it('refuses other staff, other measures and narrowing splits', async () => {
    const org = await setUp();
    await expect(
      t.as(
        EDITOR,
        `select * from public.foundation_impact_cells($1, 'badges_awarded',
        '2026-11-01', '2026-11-30')`,
        [org]
      )
    ).rejects.toThrow(/admin/);
    await expect(
      t.as(
        LEAD,
        `select * from public.foundation_impact_cells($1, 'parent_spend_cents',
        '2026-11-01', '2026-11-30')`,
        [org]
      )
    ).rejects.toThrow(/not a measure/);
    await expect(
      t.as(
        LEAD,
        `select * from public.foundation_impact_cells($1, 'badges_awarded',
        '2026-11-01', '2026-11-30', array['province'])`,
        [org]
      )
    ).rejects.toThrow(/not a split/);
    await expect(
      t.as(
        LEAD,
        `select * from public.foundation_impact_cells($1, 'active_learners',
        '2026-11-01', '2026-12-15')`,
        [org]
      )
    ).rejects.toThrow(/whole month/);
  });
});

describe('impact reports as a module (migration 0182, modules MOD-14)', () => {
  it('off for a foundation: its admin is told; we can still look', async () => {
    const org = await setUp();
    await t.as(ROOT, `select public.set_module_org_setting($1, 'impact_reports', 'off', $2)`, [
      org,
      'Not in this foundation’s licence'
    ]);
    const ask = (who: string) =>
      t.as(
        who,
        `select * from public.foundation_impact_cells($1, 'badges_awarded', '2026-11-01', '2026-11-30')`,
        [org]
      );
    await expect(ask(LEAD)).rejects.toThrow(/not switched on/);
    await expect(ask(ROOT)).resolves.toBeDefined();
  });
});

describe('report runs per organisation per day (MOD-g4bu, migration 0573)', () => {
  it('counts each run; past the value its admin is told to try tomorrow; we are not counted', async () => {
    const org = await setUp();
    await t.owner(
      `insert into public.module_limit_values (limit_id, level, value, reason)
       values ('impact_reports.runs_per_organisation_day', 'platform', 2, 'Two a day for now')`
    );
    const ask = (who: string) =>
      t.as(
        who,
        `select * from public.foundation_impact_cells($1, 'badges_awarded', '2026-11-01', '2026-11-30')`,
        [org]
      );
    await ask(LEAD);
    await ask(LEAD);
    await expect(ask(LEAD)).rejects.toThrow(/try again tomorrow/);
    await expect(ask(ROOT)).resolves.toBeDefined();
  });
});
