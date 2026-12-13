// Foundations FO-g3 (migration 0174; docs/specs/foundations.md FO-33, FO-35): monthly reports to
// the foundation's admins, kept and resent from the back office, and the comparison across
// foundations.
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
  await t.as(
    ROOT,
    `select public.record_foundation_licence($1, '2026-10-01', 'v1', '2026-10-01', null)`,
    [org]
  );
  return { org, centre, programme, ids };
}

describe('monthly reports (FO-33)', () => {
  it("makes last month's report once, for the admins, and mails each admin", async () => {
    const { org } = await setUp(10);
    const made = await t.service<{ n: number }>(
      `select public.foundation_monthly_make('2026-12-01T08:00:00+02:00') as n`
    );
    expect(made[0]?.n).toBe(1);
    const again = await t.service<{ n: number }>(
      `select public.foundation_monthly_make('2026-12-02T08:00:00+02:00') as n`
    );
    expect(again[0]?.n).toBe(0);
    const due = await t.service<{ id: string; email: string; foundation: string; month: string }>(
      `select id, email, foundation, month::text from public.foundation_report_mail_due()`
    );
    expect(due).toEqual([
      expect.objectContaining({
        email: 'lead@example.org',
        foundation: 'Ubuntu Robotics Trust',
        month: '2026-11-01'
      })
    ]);
    await t.service(`select public.foundation_report_mail_sent($1)`, [due[0]?.id]);
    expect(await t.service(`select * from public.foundation_report_mail_due()`)).toHaveLength(0);

    const mine = await t.as<{ id: string; new: boolean; report: Record<string, unknown> }>(
      LEAD,
      `select id, new, report from public.my_foundation_monthly_reports($1)`,
      [org],
      { mfa: true }
    );
    expect(mine).toHaveLength(1);
    expect(mine[0]?.new).toBe(true);
    expect(mine[0]?.report['totals']).toEqual({ classes: 1, learners: 10, active: 0 });
    expect(JSON.stringify(mine)).not.toContain('Child');
    await t.as(LEAD, `select public.read_foundation_monthly_report($1)`, [mine[0]?.id], {
      mfa: true
    });
    const read = await t.as<{ new: boolean }>(
      LEAD,
      `select new from public.my_foundation_monthly_reports($1)`,
      [org],
      { mfa: true }
    );
    expect(read[0]?.new).toBe(false);
    await expect(
      t.as(PARENT, `select * from public.my_foundation_monthly_reports($1)`, [org])
    ).rejects.toThrow(/admin/);
  });

  it('makes nothing while the foundations switch is off', async () => {
    await setUp(1);
    await t.as(ROOT, `select public.set_legal_switch('foundations', false)`);
    const made = await t.service<{ n: number }>(
      `select public.foundation_monthly_make('2026-12-01T08:00:00+02:00') as n`
    );
    expect(made[0]?.n).toBe(0);
  });

  it('lets an owner make, resend and see reports, and compare foundations (FO-35)', async () => {
    const { org } = await setUp(10);
    await expect(
      t.as(LEAD, `select public.make_foundation_monthly_report($1, '2026-11-01')`, [org])
    ).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.make_foundation_monthly_report($1, '2026-11-15')`, [org]);
    await expect(
      t.as(ROOT, `select public.make_foundation_monthly_report($1, now()::date)`, [org])
    ).rejects.toThrow(/month is over/);
    const list = await t.as<{ id: string; month: string; made_by_owner: boolean; mails: number }>(
      ROOT,
      `select id, month::text, made_by_owner, mails from public.foundation_monthly_reports_for_back_office()`
    );
    expect(list).toEqual([
      expect.objectContaining({ month: '2026-11-01', made_by_owner: true, mails: 1 })
    ]);
    const resent = await t.as<{ n: number }>(
      ROOT,
      `select public.resend_foundation_monthly_report($1) as n`,
      [list[0]?.id]
    );
    expect(resent[0]?.n).toBe(1);
    expect(await t.service(`select * from public.foundation_report_mail_due()`)).toHaveLength(2);

    const cmp = await t.as<Record<string, unknown>>(
      ROOT,
      `select foundation, centres, classes, learners from public.foundation_comparison('2026-11-01', '2026-11-30')`
    );
    expect(cmp).toEqual([
      { foundation: 'Ubuntu Robotics Trust', centres: 1, classes: 1, learners: 10 }
    ]);
    await expect(
      t.as(LEAD, `select * from public.foundation_comparison('2026-11-01', '2026-11-30')`)
    ).rejects.toThrow(/owner/);
  });
});

describe('monthly reports as a module (migration 0182, modules MOD-14)', () => {
  it('none made while off for the foundation; made again once back on', async () => {
    const { org } = await setUp(10);
    const set = (state: string) =>
      t.as(ROOT, `select public.set_module_org_setting($1, 'monthly_reports', $2, $3)`, [
        org,
        state,
        'Not in this foundation’s licence'
      ]);
    await set('off');
    const make = () =>
      t.service<{ n: number }>(
        `select public.foundation_monthly_make('2026-12-01T08:00:00+02:00') as n`
      );
    expect((await make())[0]?.n).toBe(0);
    await expect(
      t.as(ROOT, `select public.make_foundation_monthly_report($1, '2026-11-01')`, [org])
    ).rejects.toThrow(/not switched on/);
    await set('default');
    expect((await make())[0]?.n).toBe(1);
  });
});
