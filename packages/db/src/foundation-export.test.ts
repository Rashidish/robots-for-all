// Foundations FO-h (migration 0175; docs/specs/foundations.md FO-36, FO-37): the foundation's
// export, recorded in its audit log, and the data-processing agreement recorded with its licence.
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

describe('the data-processing agreement (FO-37)', () => {
  it('is recorded by an owner with the licence, and the staff read it', async () => {
    const { org } = await setUp(1);
    await expect(
      t.as(LEAD, `select public.record_foundation_dpa($1, '2026-10-01', 'v1', 'foundation')`, [org])
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.record_foundation_dpa($1, '2026-10-01', 'v1', 'nobody')`, [org])
    ).rejects.toThrow(/responsible party/);
    await expect(
      t.as(ROOT, `select public.record_foundation_dpa($1, '2999-01-01', 'v1', 'foundation')`, [org])
    ).rejects.toThrow(/today or earlier/);
    await t.as(
      ROOT,
      `select public.record_foundation_dpa($1, '2026-10-01', 'DPA 1', 'foundation')`,
      [org]
    );
    const mine = await t.as<{ dpa_version: string; responsible_party: string }>(
      LEAD,
      `select dpa_version, responsible_party from public.foundation_licences where organisation_id = $1`,
      [org]
    );
    expect(mine).toEqual([{ dpa_version: 'DPA 1', responsible_party: 'foundation' }]);
    const terms = await t.as<{ responsible_party: string }>(
      ROOT,
      `select responsible_party from public.foundation_data_terms_for_back_office()`
    );
    expect(terms).toEqual([{ responsible_party: 'foundation' }]);
    const audit = await t.as<{ action: string }>(
      LEAD,
      `select action from public.foundation_audit($1)`,
      [org],
      { mfa: true }
    );
    expect(audit.map((a) => a.action)).toContain('foundation.dpa_recorded');
  });

  it('needs the licence first', async () => {
    const { org } = await setUp(1);
    await t.db.query(`delete from public.foundation_licences where organisation_id = $1`, [org]);
    await expect(
      t.as(ROOT, `select public.record_foundation_dpa($1, '2026-10-01', 'v1', 'foundation')`, [org])
    ).rejects.toThrow(/licence first/);
  });
});

describe('the export (FO-36)', () => {
  it("is the admin's, recorded in the audit log, also after the agreement ended", async () => {
    const { org } = await setUp(1);
    await expect(
      t.as(PARENT, `select public.record_foundation_export($1, 2, 1, 3)`, [org], { mfa: true })
    ).rejects.toThrow(/admin/);
    await t.db.query(
      `update public.foundation_licences set starts_on = '2025-01-01', ends_on = '2025-12-31'
        where organisation_id = $1`,
      [org]
    );
    await t.as(LEAD, `select public.record_foundation_export($1, 2, 1, 3)`, [org], { mfa: true });
    const audit = await t.as<{ action: string; after: Record<string, number> }>(
      LEAD,
      `select action, after from public.foundation_audit($1) where action = 'foundation.exported'`,
      [org],
      { mfa: true }
    );
    expect(audit).toEqual([
      { action: 'foundation.exported', after: { lessons: 2, programmes: 1, reports: 3 } }
    ]);
    await t.as(ROOT, `select public.set_legal_switch('foundations', false)`);
    await expect(
      t.as(LEAD, `select public.record_foundation_export($1, 0, 0, 0)`, [org], { mfa: true })
    ).rejects.toThrow(/switched off/);
  });
});
