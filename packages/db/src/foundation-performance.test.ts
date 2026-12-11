// Foundations FO-g2 (migration 0173; docs/specs/foundations.md FO-32, FO-34): the performance
// report on demand. Counts and percentages only; learner counts under 10 come back as null.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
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
    [VERIFIER]: 'verifier@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, PARENT]) await t.as(u, `select public.touch_adult()`);
});

async function setUp(learners: number) {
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
  const ids: string[] = [];
  for (let i = 0; i < learners; i++) {
    const { id } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 4, 'rocket', 'en', '1.0', 'female') as id`,
        [enrol_token, `Child ${String.fromCharCode(65 + i)}`]
      )
    );
    ids.push(id);
  }
  const { id: programme } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_foundation_programme($1, null, 'Term robots', '3-4', 'terms', 1) as id`,
      [org]
    )
  );
  await t.as(LEAD, `select public.set_programme_lessons($1, $2)`, [
    programme,
    JSON.stringify([{ lesson_id: 'p1-crank-01' }, { lesson_id: 'p1-cam-01' }])
  ]);
  await t.as(LEAD, `select public.assign_programme($1, $2, null)`, [programme, centre]);
  return { org, centre, programme, ids };
}

/** An answer sheet for a learner, as M5's sync records it. */
const sheet = (learner: string, n: number) =>
  t.db.query(
    `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
       built_working, recorded_at)
     values ($1, $2, 'p1-crank-01', 'p1-crank-01-abc123', 5, array[true], true, '2026-11-10')`,
    [n.toString(16).padStart(32, '0'), learner]
  );

const report = (org: string, centre: string | null = null) =>
  one(
    t.as<{ r: Record<string, unknown> }>(
      LEAD,
      `select public.foundation_performance($1, '2026-11-01', '2026-11-30', $2) as r`,
      [org, centre]
    )
  ).then((x) => x.r);

describe('the performance report (FO-32)', () => {
  it('counts learners per centre and programme progress, as numbers only', async () => {
    const { org, ids } = await setUp(10);
    for (const [i, id] of ids.entries()) await sheet(id, i + 1);
    const r = await report(org);
    expect(r['totals']).toEqual({ classes: 1, learners: 10, active: 10 });
    expect(r['centres']).toEqual([
      { centre: 'Soweto Centre', classes: 1, learners: 10, active: 10 }
    ]);
    // 10 learners, 2 planned lessons, 10 done: half the plan.
    expect(r['programmes']).toEqual([
      { programme: 'Term robots', class: 'Saturday robots', planned: 2, learners: 10, done_pct: 50 }
    ]);
    expect(JSON.stringify(r)).not.toContain('Child');
  });

  it('shows fewer than 10 as null and no percentage over a small class', async () => {
    const { org, centre, ids } = await setUp(3);
    await sheet(ids[0] ?? '', 1);
    const r = await report(org, centre);
    expect(r['totals']).toEqual({ classes: 1, learners: null, active: null });
    expect((r['programmes'] as { done_pct: unknown }[])[0]?.done_pct).toBeNull();
    expect(r['whole_foundation']).toBe(false);
  });

  it('is for the admin and owners only, within limits', async () => {
    const { org } = await setUp(1);
    await expect(
      t.as(PARENT, `select public.foundation_performance($1, '2026-11-01', '2026-11-30')`, [org])
    ).rejects.toThrow(/admin/);
    await expect(
      t.as(LEAD, `select public.foundation_performance($1, '2025-01-01', '2026-11-30')`, [org])
    ).rejects.toThrow(/400 days/);
    await expect(
      t.as(LEAD, `select public.foundation_performance($1, '2026-11-01', '2026-11-30', $2)`, [
        org,
        '11111111-1111-4111-8111-111111111111'
      ])
    ).rejects.toThrow(/centres/);
    expect(
      await t.as(ROOT, `select public.foundation_performance($1, '2026-11-01', '2026-11-30')`, [
        org
      ])
    ).toHaveLength(1);
  });
});
