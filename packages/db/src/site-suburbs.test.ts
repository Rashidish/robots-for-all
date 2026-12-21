// Impact reporting IR-7b2a (migration 0348): a learner or adult who belongs to a school or club
// is also counted at that site's suburb, never from the IP; the report reads it with the minimum.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000002';
const STRANGER = '00000000-0000-4000-8000-000000000003';
let t: TestDb;
let school = '';
let learner = '';

const AREA = { country: 'ZA', region: 'Gauteng', city: 'Johannesburg' };
const touch = (user: string) =>
  t.as(
    user,
    `select q.* from (select set_config('request.headers', $1, true)) h,
       lateral (select public.touch_adult()) q`,
    [JSON.stringify({ 'x-rfa-area': JSON.stringify(AREA) })]
  );
const suburbs = () =>
  t.owner<Record<string, unknown>>(
    `select user_type, country, region, city, suburb, value::int as value
       from public.place_counts where measure = 'active_users_site_suburb' order by user_type`
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  school =
    (
      await t.owner<{ id: string }>(
        `insert into public.organisations (kind, name, province, emis)
         values ('school', 'Hill Primary', 'Gauteng', '700111222') returning id`
      )
    )[0]?.id ?? '';
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [school, ADMIN]
  );
  const cls =
    (
      await t.owner<{ id: string }>(
        `insert into public.classes (organisation_id, name, grade_band, class_code, enrol_token)
         values ($1, 'Grade 5A', '5-6', 'BCDFGH', $2) returning id`,
        [school, 'a'.repeat(32)]
      )
    )[0]?.id ?? '';
  learner =
    (
      await t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ('Ant-kid', 'robot', 5) returning id`
      )
    )[0]?.id ?? '';
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    cls,
    learner
  ]);
  await t.as(ROOT, `select public.record_legal_signoff('place_counts', $1)`, ['Signed off']);
  await t.as(ROOT, `select public.set_legal_switch('place_counts', true)`);
});

describe('site suburbs (IR-7b2a)', () => {
  it('lets the admin set a city and suburb, never a street, and nobody else', async () => {
    await expect(
      t.as(STRANGER, `select public.set_organisation_place($1, 'Johannesburg', 'Melville')`, [
        school
      ])
    ).rejects.toThrow(/only the organisation/);
    await expect(
      t.as(ADMIN, `select public.set_organisation_place($1, 'Johannesburg', '12 Main Road')`, [
        school
      ])
    ).rejects.toThrow(/never a street/);
    await expect(
      t.as(ADMIN, `select public.set_organisation_place($1, null, 'Melville')`, [school])
    ).rejects.toThrow(/needs its city/);
    await t.as(ADMIN, `select public.set_organisation_place($1, ' Johannesburg ', 'Melville')`, [
      school
    ]);
    const [o] = await t.owner<{ city: string; suburb: string }>(
      `select city, suburb from public.organisations where id = $1`,
      [school]
    );
    expect(o).toEqual({ city: 'Johannesburg', suburb: 'Melville' });
  });

  it('counts staff and learners once a month at their site suburb', async () => {
    // No suburb yet: only the place count.
    await touch(ADMIN);
    expect(await suburbs()).toEqual([]);
    await t.as(ADMIN, `select public.set_organisation_place($1, 'Johannesburg', 'Melville')`, [
      school
    ]);
    await t.service(`select public.count_learner_place($1, $2::jsonb)`, [
      learner,
      JSON.stringify({ country: 'ZA', region: 'Gauteng', city: 'Sandton' })
    ]);
    await t.service(`select public.count_learner_place($1, $2::jsonb)`, [
      learner,
      JSON.stringify(AREA)
    ]);
    expect(await suburbs()).toEqual([
      {
        user_type: 'learner',
        country: 'ZA',
        region: 'Gauteng',
        city: 'Johannesburg',
        suburb: 'Melville',
        value: 1
      }
    ]);
  });

  it('reports the site measure by suburb with the minimum group', async () => {
    await t.owner(
      `insert into public.place_counts (month, measure, user_type, country, region, city, suburb, value)
       values ('2026-11-01', 'active_users_site_suburb', 'learner', 'ZA', 'Gauteng', 'Johannesburg', 'Melville', 14),
              ('2026-11-01', 'active_users_site_suburb', 'learner', 'ZA', 'Gauteng', 'Johannesburg', 'Brixton', 3),
              ('2026-11-01', 'active_users_site_suburb', 'learner', 'ZA', 'Gauteng', 'Johannesburg', 'Auckland Park', 9)`
    );
    await t.as(ROOT, `select public.grant_role($1, 'reports')`, [ADMIN]);
    const rows = await t.as<{ cell: unknown; value: number | null }>(
      ADMIN,
      `select cell, value::int as value
         from public.place_cells('2026-11-01', array['suburb'], '{}', 'active_users_site_suburb')`
    );
    expect(rows).toEqual([
      { cell: { suburb: 'other' }, value: 12 },
      { cell: { suburb: 'Melville' }, value: 14 }
    ]);
    await expect(
      t.as(ADMIN, `select * from public.place_cells('2026-11-01', array['suburb'])`)
    ).rejects.toThrow(/not a split/);
  });
});
