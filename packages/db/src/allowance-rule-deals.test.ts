// Allowances AL-e2 (migration 0559; docs/specs/allowances.md AL-15, AL-16): sponsor deals by a
// rule, for example quintile 1 to 3 schools in one district, up to 20. The rule is worked out when
// the deal is saved (verified schools and clubs, the first to join first, up to the most) and
// again on Recheck, schools already in the deal first. Owners only, audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const L = 'accounts.learners_per_class';
let t: TestDb;
let sponsor: string;
let emis = 500100000;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

/** A school or club, verified unless said, joined `daysAgo` days ago. */
const org = async (o: {
  name: string;
  kind?: 'school' | 'club';
  quintile?: number | null;
  province?: string;
  district?: string | null;
  verified?: boolean;
  daysAgo?: number;
}) =>
  one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, emis, quintile, district,
         verified_at, verified_route, created_at)
       values ($1::public.organisation_kind, $2, $3, $4, $5, $6,
         case when $7 then now() end, case when $7 then 'official_phone'::public.verification_route end,
         now() - make_interval(days => $8))
       returning id`,
      [
        o.kind ?? 'school',
        o.name,
        o.province ?? 'Limpopo',
        (o.kind ?? 'school') === 'school' ? String(emis++) : null,
        o.quintile === undefined ? 2 : o.quintile,
        o.district === undefined ? 'Vhembe' : o.district,
        o.verified ?? true,
        o.daysAgo ?? 10
      ]
    )
  ).then((r) => r.id);

const allowance = (id: string) =>
  one(t.owner<{ v: string }>(`select public.module_limit_value($1, $2)::text as v`, [L, id])).then(
    (r) => Number(r.v)
  );

const RULE = { quintiles: [1, 2, 3], province: 'Limpopo', district: 'Vhembe', max: 2 };

const saveRule = (rule: unknown, id: string | null = null, who = ROOT) =>
  one(
    t.as<{ id: string }>(
      who,
      `select public.save_allowance_rule_deal($1, $2, 'Vhembe no-fee schools', $3::jsonb,
         $4::jsonb, null, '2099-12-31', null, 'Sponsor pays for bigger classes') as id`,
      [id, sponsor, JSON.stringify({ [L]: 80 }), JSON.stringify(rule)]
    )
  ).then((r) => r.id);

const dealOrgs = (id: string) =>
  one(
    t.owner<{ orgs: string[]; rule: unknown }>(
      `select organisation_ids::text[] as orgs, rule from public.allowance_deals where id = $1`,
      [id]
    )
  );

beforeEach(async () => {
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
  it('give places to matching verified schools, the first to join first, up to the most', async () => {
    const first = await org({ name: 'Ha-Mutsha Primary', daysAgo: 30 });
    const second = await org({ name: 'Tshilidzini Primary', quintile: 3, daysAgo: 20 });
    const third = await org({ name: 'Mvudi Primary', quintile: 1, daysAgo: 5 });
    const rich = await org({ name: 'Louis Trichardt Prep', quintile: 5 });
    const other = await org({ name: 'Capricorn Primary', district: 'Capricorn' });
    const unverified = await org({ name: 'New Primary', verified: false, daysAgo: 40 });
    const club = await org({ name: 'Vhembe Robots', kind: 'club', quintile: null });

    const preview = await one(
      t.as<{ p: { matched: number; chosen: { id: string }[]; beyond: number } }>(
        ROOT,
        `select public.allowance_rule_preview($1::jsonb, null) as p`,
        [JSON.stringify(RULE)]
      )
    );
    expect(preview.p.matched).toBe(3);
    expect(preview.p.beyond).toBe(1);
    expect(preview.p.chosen.map((c) => c.id)).toEqual([first, second]);

    const id = await saveRule(RULE);
    const d = await dealOrgs(id);
    expect(d.orgs.sort()).toEqual([first, second].sort());
    expect(d.rule).toMatchObject({ kind: 'school', quintiles: [1, 2, 3], max: 2 });
    expect(await allowance(first)).toBe(80);
    expect(await allowance(second)).toBe(80);
    for (const x of [third, rich, other, unverified, club]) expect(await allowance(x)).toBe(40);
  });

  it('recheck keeps schools already in the deal first and drops those that no longer match', async () => {
    const first = await org({ name: 'Ha-Mutsha Primary', daysAgo: 30 });
    const second = await org({ name: 'Tshilidzini Primary', daysAgo: 20 });
    const id = await saveRule(RULE);
    // An older school is verified later: it would come first, but the deal's schools keep their places.
    const older = await org({ name: 'Old Primary', daysAgo: 100 });
    await t.as(
      ROOT,
      `select public.recheck_allowance_rule_deal($1, 'Monthly recheck of the rule')`,
      [id]
    );
    expect((await dealOrgs(id)).orgs.sort()).toEqual([first, second].sort());
    // One school moves to quintile 4: it leaves, the older school takes its place.
    await t.owner(`update public.organisations set quintile = 4 where id = $1`, [second]);
    await t.as(
      ROOT,
      `select public.recheck_allowance_rule_deal($1, 'Monthly recheck of the rule')`,
      [id]
    );
    expect((await dealOrgs(id)).orgs.sort()).toEqual([first, older].sort());
    expect(await allowance(second)).toBe(40);
    expect(await allowance(older)).toBe(80);
    const audits = await t.owner<{ n: string }>(
      `select count(*)::text as n from public.audit_log where action = 'allowances.deal'`
    );
    expect(Number(audits[0]?.n)).toBe(3);
  });

  it('saving the deal by names clears its rule; a named deal has nothing to recheck', async () => {
    const first = await org({ name: 'Ha-Mutsha Primary' });
    const id = await saveRule(RULE);
    await t.as(
      ROOT,
      `select public.save_allowance_deal($1, $2, 'Vhembe no-fee schools', $3::jsonb, $4::uuid[],
         null, '2099-12-31', null, 'Now one named school only')`,
      [id, sponsor, JSON.stringify({ [L]: 80 }), [first]]
    );
    expect((await dealOrgs(id)).rule).toBeNull();
    await expect(
      t.as(ROOT, `select public.recheck_allowance_rule_deal($1, 'Monthly recheck of the rule')`, [
        id
      ])
    ).rejects.toThrow(/no rule/);
  });

  it('refuse bad rules, a rule nobody matches and anyone but an owner', async () => {
    await org({ name: 'Ha-Mutsha Primary' });
    for (const [rule, msg] of [
      [{ max: 5 }, /at least a kind/],
      [{ ...RULE, max: 0 }, /how many at most/],
      [{ ...RULE, max: 501 }, /how many at most/],
      [{ province: 'Limpopo' }, /how many at most/],
      [{ ...RULE, quintiles: [6] }, /1 to 5/],
      [{ ...RULE, school_type: 'no_fee' }, /not both/],
      [{ kind: 'club', quintiles: [1], max: 3 }, /for schools/],
      [{ district: 'Vhembe', kind: 'school', max: 3 }, /province too/],
      [{ ...RULE, colour: 'red' }, /a rule names/],
      [{ ...RULE, district: 'Nowhere' }, /no verified school or club/]
    ] as const) {
      await expect(saveRule(rule)).rejects.toThrow(msg);
    }
    await expect(saveRule(RULE, null, ADMIN)).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ADMIN, `select public.allowance_rule_preview($1::jsonb, null)`, [JSON.stringify(RULE)])
    ).rejects.toThrow(/only an owner/);
  });

  it('keep a report scope for the sponsor’s impact report in step with the deal (AL-e3)', async () => {
    const first = await org({ name: 'Ha-Mutsha Primary', daysAgo: 30 });
    const id = await saveRule(RULE);
    const scope = async () =>
      one(
        t.owner<{ id: string; name: string; orgs: string[] }>(
          `select s.id, s.name, s.organisation_ids::text[] as orgs
             from public.allowance_deals d join public.report_scopes s on s.id = d.report_scope_id
            where d.id = $1`,
          [id]
        )
      );
    const before = await scope();
    expect(before.name).toMatch(/^Sponsor deal: Vhembe no-fee schools · /);
    expect(before.orgs).toEqual([first]);
    const second = await org({ name: 'Tshilidzini Primary', daysAgo: 20 });
    await t.as(
      ROOT,
      `select public.recheck_allowance_rule_deal($1, 'Monthly recheck of the rule')`,
      [id]
    );
    const after = await scope();
    expect(after.id).toBe(before.id);
    expect(after.orgs.sort()).toEqual([first, second].sort());
    // The list gives the scope; the reports role sees it among the scopes.
    const list = await one(
      t.as<{ l: { deals: { report_scope_id: string }[] } }>(
        ROOT,
        `select public.allowance_deals_list() as l`
      )
    );
    expect(list.l.deals[0]?.report_scope_id).toBe(before.id);
    // Ending the deal keeps the scope for the sponsor's last report.
    await t.as(ROOT, `select public.end_allowance_deal($1, 'The sponsor’s year is over')`, [id]);
    const kept = await t.owner<{ n: string }>(
      `select count(*)::text as n from public.report_scopes where id = $1`,
      [before.id]
    );
    expect(kept[0]?.n).toBe('1');
  });
});
