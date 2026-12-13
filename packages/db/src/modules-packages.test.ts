// Modules MOD-e1 (migration 0185; docs/specs/modules.md MOD-18, MOD-19, acceptance 5): packages of
// add-on modules, applied to one organisation or many with a preview, under the organisation's own
// settings and above the default for its kind. Owners only, with reasons and the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
let t: TestDb;
let emis = 500100000;

async function org(kind: string, name: string): Promise<string> {
  emis += 1;
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name, emis) values ($1, $2, $3) returning id`,
    [kind, name, kind === 'school' ? String(emis) : null]
  );
  if (o === undefined) throw new Error('no organisation');
  return o.id;
}
const on = async (module: string, orgId: string) =>
  (await t.owner<{ on: boolean }>(`select public.module_on($1, $2) as on`, [module, orgId]))[0]?.on;
const save = (id: string, modules: string[], who = ROOT) =>
  t.as(who, `select public.save_module_package($1, $2, null, $3, 'Packages for the pilot')`, [
    id,
    id === 'programme' ? 'Programme' : id,
    modules
  ]);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [EDITOR]: 'ed@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'content_editor')`, [
    EDITOR
  ]);
  // Schools don't get the price list or class kits unless granted.
  for (const m of ['price_list', 'class_kits'])
    await t.as(
      ROOT,
      `select public.set_module_kind_default($1, 'school', false, 'Not for schools by default')`,
      [m]
    );
});

describe('module packages', () => {
  it('are owners only, need a reason, and hold only add-on modules (MOD-9, §6)', async () => {
    await expect(save('programme', ['price_list'], EDITOR)).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ROOT, `select public.save_module_package('programme', 'Programme', null, '{}', 'no')`)
    ).rejects.toThrow(/reason/);
    await expect(save('programme', ['lessons'])).rejects.toThrow(/can't be in a package/);
    await expect(save('programme', ['simulator_challenges'])).rejects.toThrow(
      /can't be in a package/
    );
  });

  it('grant their modules, under the organisation’s own setting (MOD-18)', async () => {
    const school = await org('school', 'Sizwe Primary');
    expect(await on('price_list', school)).toBe(false);
    await save('programme', ['price_list', 'class_kits']);
    await t.as(
      ROOT,
      `select public.set_organisation_package($1, 'programme', 'Pilot school 2027')`,
      [school]
    );
    expect(await on('price_list', school)).toBe(true);
    expect(await on('class_kits', school)).toBe(true);
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'class_kits', 'off', 'They have their own kits')`,
      [school]
    );
    expect(await on('class_kits', school)).toBe(false);
    const [p] = await t.as<{ name: string; modules: string[] }>(
      ROOT,
      `select name, modules from public.organisation_package($1)`,
      [school]
    );
    expect(p).toEqual({ name: 'Programme', modules: ['class_kits', 'price_list'] });
    await t.as(ROOT, `select public.set_organisation_package($1, null, 'Pilot has ended now')`, [
      school
    ]);
    expect(await on('price_list', school)).toBe(false);
  });

  it('apply to five pilot schools at once with a preview, logged (acceptance 5)', async () => {
    const schools = [];
    for (const n of [1, 2, 3, 4, 5]) schools.push(await org('school', `Pilot school ${n}`));
    await save('programme', ['price_list']);
    const args = [schools];
    const preview = await t.as<{ gained: string[]; before_package: string | null }>(
      ROOT,
      `select gained, before_package from public.bulk_set_organisation_package('programme', $1,
         null, 'Five pilot schools', false)`,
      args
    );
    expect(preview).toHaveLength(5);
    expect(preview.every((r) => r.gained.join() === 'price_list')).toBe(true);
    expect(await on('price_list', schools[0] ?? '')).toBe(false);
    await t.as(
      ROOT,
      `select * from public.bulk_set_organisation_package('programme', $1, null,
         'Five pilot schools', true)`,
      args
    );
    for (const s of schools) expect(await on('price_list', s)).toBe(true);
    const log = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'modules.organisation_package'`
    );
    expect(log[0]?.n).toBe(5);
    const [listed] = await t.as<{ organisations: number }>(
      ROOT,
      `select organisations from public.module_packages_for_back_office() where id = 'programme'`
    );
    expect(listed?.organisations).toBe(5);
    await expect(
      t.as(ROOT, `select public.delete_module_package('programme', 'No longer offered')`)
    ).rejects.toThrow(/still have this package/);
  });
});
