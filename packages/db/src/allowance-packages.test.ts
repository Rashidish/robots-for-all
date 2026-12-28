// Allowances AL-b2 (migrations 0559, 0560; docs/specs/allowances.md AL-5 to AL-7, AL-13, AL-16):
// the package level. A school or club with a package gets the package's allowance values, below
// an exception and a sponsor deal and above district, province, quintile and school type
// (acceptance 4); giving, changing or taking away the package, and setting or clearing a value,
// apply at once. Owners only, audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const L = 'accounts.learners_per_class';
let t: TestDb;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const allowance = (limit = L) =>
  one(
    t.owner<{ v: string }>(`select public.module_limit_value($1, $2)::text as v`, [limit, org])
  ).then((r) => Number(r.v));
const setValue = (
  value: number,
  over: {
    pkg?: string;
    limit?: string;
    starts?: string | null;
    ends?: string | null;
    who?: string;
  } = {}
) =>
  t.as(
    over.who ?? ROOT,
    `select public.set_allowance_package_value($1, $2, $3, $4::date, $5::date, null,
       'Programme schools teach bigger classes')`,
    [over.pkg ?? 'programme-test', over.limit ?? L, value, over.starts ?? null, over.ends ?? null]
  );
const givePackage = (pkg: string | null) =>
  t.as(ROOT, `select public.set_organisation_package($1, $2, 'Package for the test')`, [org, pkg]);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [ADMIN]: 'admin@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ADMIN, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.owner(`update public.organisations set quintile = 2 where id = $1`, [org]);
  await t.as(ROOT, `select public.set_allowances_on(true, 'Allowances on for the test')`);
  for (const id of ['programme-test', 'other-test']) {
    await t.as(
      ROOT,
      `select public.save_module_package($1, $2, null, '{}', 'Package for the test')`,
      [id, id === 'programme-test' ? 'Programme test' : 'Other test']
    );
  }
});

describe('package allowance values (AL-b2)', () => {
  it('apply to schools with the package, at once, and stop when it is taken away', async () => {
    await setValue(80);
    expect(await allowance()).toBe(40);
    await givePackage('programme-test');
    expect(await allowance()).toBe(80);
    await setValue(90);
    expect(await allowance()).toBe(90);
    await givePackage('other-test');
    expect(await allowance()).toBe(40);
    await givePackage('programme-test');
    expect(await allowance()).toBe(90);
    await t.as(
      ROOT,
      `select public.clear_allowance_package_value('programme-test', $1, 'Back to the level below')`,
      [L]
    );
    expect(await allowance()).toBe(40);
    await setValue(70);
    await givePackage(null);
    expect(await allowance()).toBe(40);
  });

  it('keep their dates and grace (AL-7)', async () => {
    await givePackage('programme-test');
    await setValue(80, { starts: '2099-01-01' });
    expect(await allowance()).toBe(40);
    await setValue(80, { starts: '2020-01-01', ends: '2020-01-02' });
    expect(await allowance()).toBe(40);
    await t.owner(
      `update public.allowance_package_values set ends_on = current_date - 10
        where package_id = 'programme-test'`
    );
    expect(await allowance()).toBe(80);
  });

  it('rank below an exception and a sponsor deal, above the wider levels (AL-6)', async () => {
    await givePackage('programme-test');
    await t.as(
      ROOT,
      `select public.set_allowance_value($1, 'district', 'Limpopo/Vhembe', null, 50, null, null, null, 'Vhembe gets fifty')`,
      [L]
    );
    await t.as(ROOT, `select public.set_organisation_district($1, 'Vhembe')`, [org]);
    expect(await allowance()).toBe(50);
    await setValue(60);
    expect(await allowance()).toBe(60);
    const { id: sponsor } = await one(
      t.owner<{ id: string }>(
        `insert into public.fr_organisations (name, website, kind, card)
         values ('Bright Futures Trust', 'https://bright.example.org', 'foundation_trust', 'kept')
         returning id`
      )
    );
    await t.as(
      ROOT,
      `select public.save_allowance_deal(null, $1, 'Limpopo reading', $2::jsonb, $3::uuid[],
         null, '2099-12-31', null, 'Sponsor pays for bigger classes')`,
      [sponsor, JSON.stringify({ [L]: 55 }), [org]]
    );
    expect(await allowance()).toBe(55);
    await t.as(
      ROOT,
      `select public.set_allowance_value($1, 'organisation', null, $2, 45, null, current_date + 5, null, 'Exception for the test')`,
      [L, org]
    );
    expect(await allowance()).toBe(45);
  });

  it('preview who has the package and who is over, and are listed', async () => {
    await givePackage('programme-test');
    const { p } = await one(
      t.as<{ p: { organisations: number; over: number; set_now: number | null } }>(
        ROOT,
        `select public.allowance_package_value_preview('programme-test', $1, 0) as p`,
        [L]
      )
    );
    expect(p.organisations).toBe(1);
    expect(p.over).toBe(0);
    expect(p.set_now).toBeNull();
    await setValue(80);
    const { l } = await one(
      t.as<{ l: { id: string; organisations: number; values: { value: number }[] }[] }>(
        ROOT,
        `select public.allowance_package_values_list() as l`
      )
    );
    const row = l.find((x) => x.id === 'programme-test');
    expect(row?.organisations).toBe(1);
    expect(row?.values.map((v) => v.value)).toEqual([80]);
  });

  it('are for owners only, checked, never on an add-on, and audited', async () => {
    await expect(setValue(80, { who: ADMIN })).rejects.toThrow(/only an owner/);
    await expect(setValue(5, { limit: 'helper.questions_per_day' })).rejects.toThrow(
      /not an allowance/
    );
    await expect(setValue(100000)).rejects.toThrow(/from .* to/);
    await expect(setValue(80, { pkg: 'nope' })).rejects.toThrow(/no such package/);
    await expect(setValue(80, { starts: '2030-01-02', ends: '2030-01-01' })).rejects.toThrow(
      /after the start/
    );
    await t.owner(`update public.module_packages set role = 'addon' where id = 'other-test'`);
    await expect(setValue(80, { pkg: 'other-test' })).rejects.toThrow(/add-on/);
    await setValue(80);
    await setValue(85);
    const { n } = await one(
      t.owner<{ n: string }>(
        `select count(*)::text as n from public.audit_log where action = 'allowances.package_value'`
      )
    );
    expect(Number(n)).toBe(2);
  });
});
