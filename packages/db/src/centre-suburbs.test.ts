// Impact reporting IR-7b2b2b1 (migration 0578): foundation centres keep a city and suburb, their
// members are counted once at the centre's suburb, and the foundation reads only its own centres.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const OTHER = '00000000-0000-4000-8000-000000000032';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const PARENT = '00000000-0000-4000-8000-000000000036';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

const AREA = { country: 'ZA', region: 'Gauteng', city: 'Johannesburg' };
const touch = (user: string) =>
  t.as(
    user,
    `select q.* from (select set_config('request.headers', $1, true)) h,
       lateral (select public.touch_adult()) q`,
    [JSON.stringify({ 'x-rfa-area': JSON.stringify(AREA) })]
  );
const rows = (measure: string) =>
  t.owner<Record<string, unknown>>(
    `select user_type, region, city, suburb, organisation_id, value::int as value
       from public.place_counts where measure = $1 order by user_type, suburb`,
    [measure]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [OTHER]: 'other@example.org',
    [VERIFIER]: 'verifier@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, OTHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
});

async function foundation(admin: string, name: string, register: string) {
  const { id: org } = await one(
    t.as<{ id: string }>(
      admin,
      `select public.register_organisation('foundation', $1, 'Gauteng', null, $2, true) as id`,
      [name, register]
    )
  );
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  const { id: centre } = await one(
    t.as<{ id: string }>(
      admin,
      `select public.save_foundation_centre($1, null, 'Soweto Centre', 'Gauteng', 'township') as id`,
      [org]
    )
  );
  return { org, centre };
}

async function learnerIn(centre: string, className: string) {
  const { id: klass } = await one(
    t.as<{ id: string }>(LEAD, `select public.create_centre_class($1, $2, '3-4', 'en') as id`, [
      centre,
      className
    ])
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
  return klass;
}

describe('foundation centres suburbs (IR-7b2b2b1)', () => {
  it('lets the admin set a centre city and suburb, never a street, and nobody else', async () => {
    const { org, centre } = await foundation(LEAD, 'Ubuntu Robotics Trust', 'NPO-987-654');
    await expect(
      t.as(OTHER, `select public.set_foundation_centre_place($1, $2, 'Soweto', 'Orlando West')`, [
        org,
        centre
      ])
    ).rejects.toThrow(/only the foundation's admin/);
    await expect(
      t.as(LEAD, `select public.set_foundation_centre_place($1, $2, 'Soweto', '7 Vilakazi St')`, [
        org,
        centre
      ])
    ).rejects.toThrow(/never a street/);
    await expect(
      t.as(LEAD, `select public.set_foundation_centre_place($1, $2, null, 'Orlando West')`, [
        org,
        centre
      ])
    ).rejects.toThrow(/needs its city/);
    await t.as(
      LEAD,
      `select public.set_foundation_centre_place($1, $2, ' Soweto ', 'Orlando West')`,
      [org, centre]
    );
    const c = await one(
      t.owner<{ city: string; suburb: string }>(
        `select city, suburb from public.foundation_centres where id = $1`,
        [centre]
      )
    );
    expect(c).toEqual({ city: 'Soweto', suburb: 'Orlando West' });
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'foundation.centre_place_set'`
    );
    expect(audit).toHaveLength(1);
  });

  it('counts learners and class staff once at their centre suburb, on both maps', async () => {
    const { org, centre } = await foundation(LEAD, 'Ubuntu Robotics Trust', 'NPO-987-654');
    // Two classes at the same centre: the learner still counts once.
    await learnerIn(centre, 'Saturday robots');
    await learnerIn(centre, 'Sunday robots');
    const { learner_id } = await one(
      t.owner<{ learner_id: string }>(`select learner_id from public.class_learners limit 1`)
    );
    await t.as(
      LEAD,
      `select public.set_foundation_centre_place($1, $2, 'Soweto', 'Orlando West')`,
      [org, centre]
    );
    await t.as(ROOT, `select public.record_legal_signoff('place_counts', $1)`, ['Signed off']);
    await t.as(ROOT, `select public.set_legal_switch('place_counts', true)`);
    await touch(LEAD);
    await t.service(`select public.count_learner_place($1, $2::jsonb)`, [
      learner_id,
      JSON.stringify(AREA)
    ]);
    const place = { region: 'Gauteng', city: 'Soweto', suburb: 'Orlando West' };
    expect(await rows('active_users_centre_suburb')).toEqual([
      { user_type: 'adult', ...place, organisation_id: org, value: 1 },
      { user_type: 'learner', ...place, organisation_id: org, value: 1 }
    ]);
    expect(await rows('active_users_site_suburb')).toEqual([
      { user_type: 'adult', ...place, organisation_id: null, value: 1 },
      { user_type: 'learner', ...place, organisation_id: null, value: 1 }
    ]);
    // Count-only: nothing about the person is kept with a count.
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'place_counts' order by column_name`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'city',
      'country',
      'id',
      'measure',
      'month',
      'organisation_id',
      'region',
      'suburb',
      'user_type',
      'value'
    ]);
  });

  it('gives the foundation its own suburbs with the minimum group, and nobody else', async () => {
    const { org } = await foundation(LEAD, 'Ubuntu Robotics Trust', 'NPO-987-654');
    const { org: other } = await foundation(OTHER, 'Siyakha Makers', 'NPO-111-222');
    await t.owner(
      `insert into public.place_counts
         (month, measure, user_type, country, region, city, suburb, organisation_id, value)
       values ('2026-11-01', 'active_users_centre_suburb', 'learner', 'ZA', 'Gauteng', 'Soweto', 'Orlando West', $1, 14),
              ('2026-11-01', 'active_users_centre_suburb', 'adult', 'ZA', 'Gauteng', 'Soweto', 'Orlando West', $1, 2),
              ('2026-11-01', 'active_users_centre_suburb', 'learner', 'ZA', 'Gauteng', 'Soweto', 'Meadowlands', $1, 5),
              ('2026-11-01', 'active_users_centre_suburb', 'learner', 'ZA', 'Gauteng', 'Soweto', 'Dube', $1, 6),
              ('2026-11-01', 'active_users_centre_suburb', 'learner', 'ZA', 'Gauteng', 'Pretoria', 'Mamelodi', $2, 50)`,
      [org, other]
    );
    const cells = await t.as<{ cell: unknown; value: number | null; suppressed: boolean }>(
      LEAD,
      `select cell, value::int as value, suppressed
         from public.foundation_place_cells($1, '2026-11-01')`,
      [org]
    );
    expect(cells).toEqual([
      { cell: { region: 'other', city: 'other', suburb: 'other' }, value: 11, suppressed: false },
      {
        cell: { region: 'Gauteng', city: 'Soweto', suburb: 'Orlando West' },
        value: 16,
        suppressed: false
      }
    ]);
    await expect(
      t.as(OTHER, `select * from public.foundation_place_cells($1, '2026-11-01')`, [org])
    ).rejects.toThrow(/only the foundation's admin/);
    await expect(
      t.as(LEAD, `select * from public.foundation_place_cells($1, '2026-11-15')`, [org])
    ).rejects.toThrow(/one whole month/);
    // The back office's report never takes the foundation measure.
    await t.as(ROOT, `select public.grant_role($1, 'reports')`, [LEAD]);
    await expect(
      t.as(
        LEAD,
        `select * from public.place_cells('2026-11-01', array['suburb'], '{}', 'active_users_centre_suburb')`
      )
    ).rejects.toThrow(/not a place measure/);
  });
});
