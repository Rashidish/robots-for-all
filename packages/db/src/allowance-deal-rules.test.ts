// Allowances AL-e2 (migration 0561; docs/specs/allowances.md AL-15, AL-13, AL-16): sponsor deals
// by a rule, for example quintile 1 to 3 schools in one district, up to 20. The rule picks
// verified schools and clubs when the deal is saved (lowest quintile first, then registered
// first), keeps the ones it had when saved again, and the picked ones get the deal's values.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const L = 'accounts.learners_per_class';
let t: TestDb;
let sponsor: string;
const orgs: Record<string, string> = {};

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const orgId = (name: string): string => {
  const v = orgs[name];
  if (v === undefined) throw new Error(`no school ${name}`);
  return v;
};
const allowance = (org: string) =>
  one(t.owner<{ v: string }>(`select public.module_limit_value($1, $2)::text as v`, [L, org])).then(
    (r) => Number(r.v)
  );
const RULE = { quintiles: [1, 2, 3], province: 'Limpopo', district: 'Vhembe' };
const save = (over: { id?: string | null; rule?: unknown; upTo?: number; who?: string } = {}) =>
  one(
    t.as<{ id: string }>(
      over.who ?? ROOT,
      `select public.save_allowance_deal_by_rule($1, $2, 'Vhembe no-fee schools', $3::jsonb,
         $4::jsonb, $5, null, '2099-12-31', null, 'Sponsor pays for bigger classes') as id`,
      [
        over.id ?? null,
        sponsor,
        JSON.stringify({ [L]: 80 }),
        JSON.stringify(over.rule ?? RULE),
        over.upTo ?? 2
      ]
    )
  ).then((r) => r.id);
const preview = (rule: unknown = RULE, upTo = 2, id: string | null = null) =>
  one(
    t.as<{ p: { matching: number; picked: { name: string }[] } }>(
      ROOT,
      `select public.allowance_deal_rule_preview($1, $2::jsonb, $3) as p`,
      [id, JSON.stringify(rule), upTo]
    )
  ).then((r) => r.p);

const school = async (
  name: string,
  emis: string,
  quintile: number,
  district: string,
  verified = true
) => {
  const { id } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', $1, 'Limpopo', $2, null) as id`,
      [name, emis]
    )
  );
  if (verified) await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [id]);
  await t.owner(`update public.organisations set quintile = $2, district = $3 where id = $1`, [
    id,
    quintile,
    district
  ]);
  orgs[name] = id;
  return id;
};

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [ADMIN]: 'admin@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ADMIN, `select public.touch_adult()`);
  await t.as(ROOT, `select public.set_allowances_on(true, 'Allowances on for the test')`);
  await school('Alpha Primary', '500000001', 3, 'Vhembe');
  await school('Beta Primary', '500000002', 1, 'Vhembe');
  await school('Gamma Primary', '500000003', 2, 'Vhembe');
  await school('Delta High', '500000004', 5, 'Vhembe');
  await school('Epsilon Primary', '500000005', 1, 'Capricorn');
  await school('Zeta Primary', '500000006', 1, 'Vhembe', false);
  ({ id: sponsor } = await one(
    t.owner<{ id: string }>(
      `insert into public.fr_organisations (name, website, kind, card)
       values ('Bright Futures Trust', 'https://bright.example.org', 'foundation_trust', 'kept')
       returning id`
    )
  ));
});

describe('sponsor deals by a rule (AL-e2)', () => {
  it('pick verified matching schools, lowest quintile first, up to the number', async () => {
    const p = await preview();
    expect(p.matching).toBe(3);
    expect(p.picked.map((x) => x.name)).toEqual(['Beta Primary', 'Gamma Primary']);
    await save();
    expect(await allowance(orgId('Beta Primary'))).toBe(80);
    expect(await allowance(orgId('Gamma Primary'))).toBe(80);
    expect(await allowance(orgId('Alpha Primary'))).toBe(40);
    expect(await allowance(orgId('Delta High'))).toBe(40);
    expect(await allowance(orgId('Epsilon Primary'))).toBe(40);
    expect(await allowance(orgId('Zeta Primary'))).toBe(40);
  });

  it('keep the schools they had when saved again', async () => {
    const id = await save();
    await school('Eta Primary', '500000007', 1, 'Vhembe');
    expect((await preview(RULE, 2, id)).picked.map((x) => x.name)).toEqual([
      'Beta Primary',
      'Gamma Primary'
    ]);
    await save({ id, upTo: 3 });
    expect(await allowance(orgId('Eta Primary'))).toBe(80);
    expect(await allowance(orgId('Alpha Primary'))).toBe(40);
    const { l } = await one(
      t.as<{ l: { deals: { rule: unknown; rule_up_to: number; organisations: unknown[] }[] } }>(
        ROOT,
        `select public.allowance_deals_list() as l`
      )
    );
    expect(l.deals[0]?.rule).toEqual(RULE);
    expect(l.deals[0]?.rule_up_to).toBe(3);
    expect(l.deals[0]?.organisations).toHaveLength(3);
  });

  it('stop being by a rule when saved again by named schools', async () => {
    const id = await save();
    await t.as(
      ROOT,
      `select public.save_allowance_deal($1, $2, 'Named now', $3::jsonb, $4::uuid[], null,
         '2099-12-31', null, 'Sponsor names the school now')`,
      [id, sponsor, JSON.stringify({ [L]: 80 }), [orgId('Alpha Primary')]]
    );
    const { r } = await one(
      t.owner<{ r: unknown }>(`select rule as r from public.allowance_deals where id = $1`, [id])
    );
    expect(r).toBeNull();
    expect(await allowance(orgId('Beta Primary'))).toBe(40);
    expect(await allowance(orgId('Alpha Primary'))).toBe(80);
  });

  it('are for owners only, audited, and check the rule', async () => {
    await expect(save({ who: ADMIN })).rejects.toThrow(/only an owner/);
    await expect(save({ rule: {} })).rejects.toThrow(/at least one/);
    await expect(save({ rule: { colour: 'red' } })).rejects.toThrow(/not colour/);
    await expect(save({ rule: { quintiles: [0] } })).rejects.toThrow(/1 to 5/);
    await expect(save({ rule: { kind: 'club', quintiles: [1] } })).rejects.toThrow(/for schools/);
    await expect(save({ rule: { district: 'Vhembe' } })).rejects.toThrow(/its province/);
    await expect(save({ upTo: 0 })).rejects.toThrow(/1 to 500/);
    await expect(save({ rule: { province: 'Gauteng' } })).rejects.toThrow(/no verified/);
    await save();
    const { n } = await one(
      t.owner<{ n: string }>(
        `select count(*)::text as n from public.audit_log where action = 'allowances.deal_rule'`
      )
    );
    expect(Number(n)).toBe(1);
  });
});
