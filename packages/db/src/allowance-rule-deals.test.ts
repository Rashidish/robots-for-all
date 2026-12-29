// Allowances AL-e2 (migration 0561; docs/specs/allowances.md AL-15, AL-16): sponsor deals by a
// rule, for example quintile 1 to 3 schools in one district, up to 20. Places go to matching
// verified schools first verified first; members keep their places; free places are filled.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const L = 'accounts.learners_per_class';
const RULE = { kind: 'school', quintiles: [1, 2, 3], province: 'Limpopo', district: 'Vhembe' };
let t: TestDb;
let sponsor: string;
let n = 0;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const allowance = (org: string) =>
  one(t.owner<{ v: string }>(`select public.module_limit_value($1, $2)::text as v`, [L, org])).then(
    (r) => Number(r.v)
  );
/** A verified school in Limpopo with a quintile and district. */
const school = async (quintile: number, district = 'Vhembe', verify = true) => {
  n += 1;
  const { id } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', $1, 'Limpopo', $2, null) as id`,
      [`School ${n}`, String(500100000 + n)]
    )
  );
  if (verify) await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [id]);
  await t.owner(`update public.organisations set quintile = $2, district = $3 where id = $1`, [
    id,
    quintile,
    district
  ]);
  return id;
};
const save = (
  over: { id?: string | null; rule?: unknown; places?: number | null; orgs?: string[] | null } = {}
) =>
  one(
    t.as<{ id: string }>(
      ROOT,
      `select public.save_allowance_deal(p_id => $1, p_sponsor => $2, p_name => 'Vhembe no-fee',
         p_values => $3::jsonb, p_orgs => $4::uuid[], p_starts => null, p_ends => '2099-12-31',
         p_grace => null, p_reason => 'Sponsor pays for twenty schools', p_rule => $5::jsonb,
         p_places => $6) as id`,
      [
        over.id ?? null,
        sponsor,
        JSON.stringify({ [L]: 80 }),
        over.orgs ?? null,
        over.rule === undefined ? JSON.stringify(RULE) : JSON.stringify(over.rule),
        over.places === undefined ? 2 : over.places
      ]
    )
  ).then((r) => r.id);
const members = async (id: string) =>
  (
    await one(
      t.owner<{ m: string[] }>(
        `select organisation_ids::text[] as m from public.allowance_deals where id = $1`,
        [id]
      )
    )
  ).m;

beforeEach(async () => {
  n = 0;
  t = await TestDb.create({ [ROOT]: 'root@example.org', [ADMIN]: 'admin@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ADMIN, `select public.touch_adult()`);
  await t.as(ROOT, `select public.set_allowances_on(true, 'Allowances on for the test')`);
  ({ id: sponsor } = await one(
    t.owner<{ id: string }>(
      `insert into public.fr_organisations (name, website, kind, card)
       values ('Bright Futures Trust', 'https://bright.example.org', 'foundation_trust', 'kept')
       returning id`
    )
  ));
});

describe('sponsor deals by a rule (AL-e2)', () => {
  it('give the places to matching verified schools, first verified first', async () => {
    const a = await school(1);
    const b = await school(3);
    const c = await school(2);
    const fee = await school(5);
    const other = await school(1, 'Capricorn');
    const unverified = await school(1, 'Vhembe', false);
    const id = await save();
    expect(await members(id)).toEqual([a, b]);
    expect(await allowance(a)).toBe(80);
    expect(await allowance(b)).toBe(80);
    for (const o of [c, fee, other, unverified]) expect(await allowance(o)).toBe(40);
    const list = await one(
      t.as<{ l: { deals: { waiting: number; places: number }[] } }>(
        ROOT,
        `select public.allowance_deals_list() as l`
      )
    );
    expect(list.l.deals[0]).toMatchObject({ places: 2, waiting: 1 });
  });

  it('keep members in place and fill free places when asked', async () => {
    const a = await school(1);
    const id = await save();
    expect(await members(id)).toEqual([a]);
    const b = await school(2);
    // A member whose quintile changes keeps its place on a fill.
    await t.owner(`update public.organisations set quintile = 4 where id = $1`, [a]);
    const { j } = await one(
      t.as<{ j: number }>(
        ROOT,
        `select public.fill_allowance_deal($1, 'A new Vhembe school joined') as j`,
        [id]
      )
    );
    expect(j).toBe(1);
    expect(await members(id)).toEqual([a, b]);
    expect(await allowance(b)).toBe(80);
    // Saving the deal again checks members against the rule: a no longer matches.
    await save({ id });
    expect(await members(id)).toEqual([b]);
    expect(await allowance(a)).toBe(40);
  });

  it('check the rule and refuse what doesn’t fit', async () => {
    await school(1);
    await expect(save({ rule: {} })).rejects.toThrow(/at least one part/);
    await expect(save({ rule: { colour: 'red' } })).rejects.toThrow(/not part of a rule/);
    await expect(save({ rule: { quintiles: [6] } })).rejects.toThrow(/quintiles are 1 to 5/);
    await expect(save({ rule: { district: 'Vhembe' } })).rejects.toThrow(/with its province/);
    await expect(save({ rule: { kind: 'club', quintiles: [1] } })).rejects.toThrow(/for schools/);
    await expect(save({ places: 0 })).rejects.toThrow(/1 to 500 places/);
    await expect(save({ places: null })).rejects.toThrow(/1 to 500 places/);
    await expect(save({ rule: { province: 'Gauteng' } })).rejects.toThrow(/matches that rule/);
    const a = await school(2);
    await expect(save({ orgs: [a] })).rejects.toThrow(/not both/);
    const named = await one(
      t.as<{ id: string }>(
        ROOT,
        `select public.save_allowance_deal(null, $1, 'Named deal', $2::jsonb, $3::uuid[], null,
           '2099-12-31', null, 'Sponsor pays for one school') as id`,
        [sponsor, JSON.stringify({ [L]: 70 }), [a]]
      )
    );
    await expect(
      t.as(ROOT, `select public.fill_allowance_deal($1, 'Fill the named deal')`, [named.id])
    ).rejects.toThrow(/only a deal by a rule/);
    await expect(
      t.as(ADMIN, `select public.fill_allowance_deal($1, 'Fill the named deal')`, [named.id])
    ).rejects.toThrow(/only an owner/);
  });
});

describe('the sponsor’s impact report (AL-e3)', () => {
  it('makes a report scope with the deal’s schools that follows the deal', async () => {
    const a = await school(1);
    const id = await save({ places: 5 });
    const { s } = await one(
      t.as<{ s: string }>(ROOT, `select public.allowance_deal_report_scope($1) as s`, [id])
    );
    const scope = async () =>
      one(
        t.owner<{ name: string; orgs: string[] }>(
          `select name, organisation_ids::text[] as orgs from public.report_scopes where id = $1`,
          [s]
        )
      );
    expect(await scope()).toMatchObject({ orgs: [a] });
    expect((await scope()).name).toMatch(/^Sponsor deal: Vhembe no-fee /);
    // Free places filled: the scope follows.
    const b = await school(2);
    await t.as(ROOT, `select public.fill_allowance_deal($1, 'A new Vhembe school joined')`, [id]);
    expect((await scope()).orgs).toEqual([a, b]);
    // Asking again gives the same scope; the deal lists it.
    const again = await one(
      t.as<{ s: string }>(ROOT, `select public.allowance_deal_report_scope($1) as s`, [id])
    );
    expect(again.s).toBe(s);
    const list = await one(
      t.as<{ l: { deals: { report_scope_id: string }[] } }>(
        ROOT,
        `select public.allowance_deals_list() as l`
      )
    );
    expect(list.l.deals[0]?.report_scope_id).toBe(s);
    // Ending the deal keeps the scope for the final report.
    await t.as(ROOT, `select public.end_allowance_deal($1, 'The sponsor’s year is over')`, [id]);
    expect((await scope()).orgs).toEqual([a, b]);
    await expect(
      t.as(ADMIN, `select public.allowance_deal_report_scope($1)`, [id])
    ).rejects.toThrow(/only an owner/);
  });
});
