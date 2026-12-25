// Outcome packages OP-a1 (migration 0461; docs/specs/outcome-packages.md §3 to §5a): the tiers and
// add-ons as module packages, the five outcome packages as named bundles, and giving one to an
// organisation in one step. Owners only, with reasons and the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
let t: TestDb;

async function org(kind: string, name: string): Promise<string> {
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name, emis) values ($1, $2, $3) returning id`,
    [kind, name, kind === 'school' ? '500299001' : null]
  );
  if (o === undefined) throw new Error('no organisation');
  return o.id;
}
const on = async (module: string, orgId: string) =>
  (await t.owner<{ on: boolean }>(`select public.module_on($1, $2) as on`, [module, orgId]))[0]?.on;
const give = (orgId: string, op: string | null, who = ROOT) =>
  t.as(who, `select public.set_organisation_outcome_package($1, $2, 'Pilot agreement 2027')`, [
    orgId,
    op
  ]);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [EDITOR]: 'ed@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'content_editor')`, [
    EDITOR
  ]);
  // Schools don't get formal assessment or monthly reports unless their package gives them.
  for (const m of ['formal_assessment', 'monthly_reports'])
    for (const k of ['school', 'club'])
      await t.as(
        ROOT,
        `select public.set_module_kind_default($1, $2, false, 'Only with a paid tier now')`,
        [m, k]
      );
});

describe('outcome packages', () => {
  it('seed the ladder, the add-ons and OP-1 to OP-5 (§3, §4, §5)', async () => {
    const packs = await t.as<{ id: string; role: string; services: string[] }>(
      ROOT,
      `select id, role, services from public.module_packages_for_back_office()`
    );
    expect(packs.filter((p) => p.role === 'tier').map((p) => p.id)).toEqual([
      'starter',
      'programme',
      'events'
    ]);
    expect(packs.filter((p) => p.role === 'addon').map((p) => p.id)).toEqual([
      'addon-training',
      'addon-foundation',
      'addon-live-help'
    ]);
    const ops = await t.as<{
      id: string;
      tier: string;
      launch: boolean;
      available: boolean;
      modules: string[];
      services: string[];
    }>(
      ROOT,
      `select id, tier, launch, available, modules, services
         from public.outcome_packages_for_back_office()`
    );
    expect(ops.map((o) => o.id)).toEqual(['op-1', 'op-2', 'op-3', 'op-4', 'op-5']);
    expect(ops.filter((o) => o.launch).map((o) => o.id)).toEqual(['op-1', 'op-3', 'op-5']);
    expect(ops.find((o) => o.id === 'op-5')?.available).toBe(false);
    const op3 = ops.find((o) => o.id === 'op-3');
    expect(op3?.modules).toEqual(expect.arrayContaining(['event_checkin_qr', 'foundations']));
    expect(op3?.services).toEqual(expect.arrayContaining(['event_set_up', 'foundation_set_up']));
    // Core learning is never in a tier (§2.1).
    expect(ops.every((o) => !o.modules.includes('lessons'))).toBe(true);
    await expect(
      t.as(EDITOR, `select * from public.outcome_packages_for_back_office()`)
    ).rejects.toThrow(/only an owner/);
  });

  it('set the tier and the add-ons in one step, and take the add-ons away again', async () => {
    const f = await org('club', 'Ubuntu Robotics Club');
    expect(await on('monthly_reports', f)).toBe(false);
    await expect(give(f, 'op-3', EDITOR)).rejects.toThrow(/only an owner/);
    await give(f, 'op-3');
    const [p] = await t.as<{ id: string }>(ROOT, `select id from public.organisation_package($1)`, [
      f
    ]);
    expect(p?.id).toBe('events');
    expect(await on('formal_assessment', f)).toBe(true);
    const [own] = await t.owner<{ is_on: boolean; reason: string }>(
      `select is_on, reason from public.module_org_settings
        where organisation_id = $1 and module = 'monthly_reports'`,
      [f]
    );
    expect(own?.is_on).toBe(true);
    expect(own?.reason).toMatch(/^Add-on of Funder-ready programme/);
    expect(await on('monthly_reports', f)).toBe(true);
    const [mine] = await t.as<{ id: string; addon_modules: string[] }>(
      ROOT,
      `select id, addon_modules from public.organisation_outcome_package($1)`,
      [f]
    );
    expect(mine).toEqual({ id: 'op-3', addon_modules: ['foundations', 'monthly_reports'] });
    // Moving to OP-1 drops the foundation add-on and the tier becomes Programme.
    await give(f, 'op-1');
    expect(await on('monthly_reports', f)).toBe(false);
    const [p2] = await t.as<{ id: string }>(
      ROOT,
      `select id from public.organisation_package($1)`,
      [f]
    );
    expect(p2?.id).toBe('programme');
    await give(f, null);
    const none = await t.as(ROOT, `select * from public.organisation_outcome_package($1)`, [f]);
    expect(none).toHaveLength(0);
    const log = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log
        where action = 'modules.organisation_outcome_package'`
    );
    expect(log[0]?.n).toBe(3);
  });

  it('refuse what is not available yet, and keep tiers and add-ons in their place', async () => {
    const s = await org('school', 'Sizwe Primary');
    await expect(give(s, 'op-5')).rejects.toThrow(/not available yet/);
    await expect(
      t.as(ROOT, `select public.set_organisation_package($1, 'addon-training', 'Pilot school')`, [
        s
      ])
    ).rejects.toThrow(/on top of a tier/);
    await expect(
      t.as(
        ROOT,
        `select public.save_outcome_package('op-6', 'Something', 'Schools', 'A good outcome here.',
           'addon-training', '{}', '{}', false, true, 'Trying a wrong tier')`
      )
    ).rejects.toThrow(/not a tier/);
    await expect(
      t.as(ROOT, `select public.delete_module_package('addon-training', 'Not offered anymore')`)
    ).rejects.toThrow(/outcome package is built from/);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_package_role('programme', 'addon', '{}', 'Make it an add-on')`
      )
    ).rejects.toThrow(/built on this tier/);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_package_role('starter', 'tier', '{coffee}', 'Wrong service')`
      )
    ).rejects.toThrow(/unknown service/);
    // Once the Cyber books are final, the owner marks OP-5 available.
    await t.as(
      ROOT,
      `select public.save_outcome_package(id, name, audience, outcome, tier, addons, own_services,
         launch, true, 'The Cyber books are final')
         from public.outcome_packages_for_back_office() where id = 'op-5'`
    );
    await give(s, 'op-5');
    const [mine] = await t.as<{ id: string }>(
      ROOT,
      `select id from public.organisation_outcome_package($1)`,
      [s]
    );
    expect(mine?.id).toBe('op-5');
  });
});
