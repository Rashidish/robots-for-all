// Allowances AL-b2 (migrations 0559, 0560; docs/specs/allowances.md AL-5, AL-6, AL-16): the
// package level. A school's package (its tier) gives allowance values that rank below an exception
// and a sponsor deal and above district, province, quintile and school type. Owners only, audited.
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
const setValues = (pkg: string, values: Record<string, unknown>, who = ROOT) =>
  t.as(who, `select public.set_package_allowances($1, $2::jsonb, 'Programme schools teach more')`, [
    pkg,
    JSON.stringify(values)
  ]);
const givePackage = (pkg: string | null) =>
  t.as(ROOT, `select public.set_organisation_package($1, $2, 'Signed up for the programme')`, [
    org,
    pkg
  ]);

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
});

describe('package allowances (AL-b2)', () => {
  it('give a school its package’s values while it has the package', async () => {
    await setValues('programme', { [L]: 60 });
    expect(await allowance()).toBe(40);
    await givePackage('programme');
    expect(await allowance()).toBe(60);
    // Changing the package's values reaches the school at once.
    await setValues('programme', { [L]: 70 });
    expect(await allowance()).toBe(70);
    // Another package without values, then none: the level above again.
    await givePackage('starter');
    expect(await allowance()).toBe(40);
    await givePackage('programme');
    expect(await allowance()).toBe(70);
    await givePackage(null);
    expect(await allowance()).toBe(40);
    await givePackage('programme');
    await setValues('programme', {});
    expect(await allowance()).toBe(40);
  });

  it('rank below a sponsor deal and an exception, above the wider levels', async () => {
    await t.as(
      ROOT,
      `select public.set_allowance_value($1, 'province', 'Limpopo', null, 50, null, null, null, 'Limpopo gets fifty')`,
      [L]
    );
    expect(await allowance()).toBe(50);
    await setValues('programme', { [L]: 45 });
    await givePackage('programme');
    // The package is more specific than the province, so its smaller value applies.
    expect(await allowance()).toBe(45);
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
      [sponsor, JSON.stringify({ [L]: 80 }), [org]]
    );
    expect(await allowance()).toBe(80);
    await t.as(
      ROOT,
      `select public.set_allowance_value($1, 'organisation', null, $2, 42, null, current_date + 5, null, 'Exception for the test')`,
      [L, org]
    );
    expect(await allowance()).toBe(42);
  });

  it('are audited and listed for owners, add-ons left out', async () => {
    await setValues('programme', { [L]: 60 });
    await givePackage('programme');
    const { n } = await one(
      t.owner<{ n: string }>(
        `select count(*)::text as n from public.audit_log where action = 'allowances.package'`
      )
    );
    expect(Number(n)).toBe(1);
    const { l } = await one(
      t.as<{
        l: { id: string; role: string; values: Record<string, number>; organisations: number }[];
      }>(ROOT, `select public.package_allowances_list() as l`)
    );
    const programme = l.find((p) => p.id === 'programme');
    expect(programme?.values).toEqual({ [L]: 60 });
    expect(programme?.organisations).toBe(1);
    expect(l.every((p) => p.role !== 'addon')).toBe(true);
  });

  it('are for owners only, and check what they are given', async () => {
    await expect(setValues('programme', { [L]: 60 }, ADMIN)).rejects.toThrow(/only an owner/);
    await expect(t.as(ADMIN, `select public.package_allowances_list()`)).rejects.toThrow(
      /only an owner/
    );
    await expect(setValues('nope', { [L]: 60 })).rejects.toThrow(/no such package/);
    await expect(setValues('programme', { 'helper.questions_per_day': 5 })).rejects.toThrow(
      /not an allowance/
    );
    await expect(setValues('programme', { [L]: 100000 })).rejects.toThrow(/from .* to/);
    await expect(setValues('programme', { [L]: 'sixty' })).rejects.toThrow(/is a number/);
  });
});
