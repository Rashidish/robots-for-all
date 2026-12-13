// Modules MOD-b (migration 0179; docs/specs/modules.md MOD-5 to MOD-9): platform switches,
// defaults per kind, each organisation's setting, bulk changes with a preview, owners only,
// reasons and the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
let t: TestDb;

async function org(kind: string, name: string): Promise<string> {
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name) values ($1, $2) returning id`,
    [kind, name]
  );
  if (o === undefined) throw new Error('no organisation');
  return o.id;
}
const on = async (module: string, orgId: string | null) =>
  (await t.owner<{ on: boolean }>(`select public.module_on($1, $2) as on`, [module, orgId]))[0]?.on;
const audit = async (action: string) =>
  t.owner<{ target: string; reason: string }>(
    `select target, override_reason as reason from public.audit_log where action = $1 order by id`,
    [action]
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [EDITOR]: 'ed@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'content_editor')`, [
    EDITOR
  ]);
});

describe('modules in the back office', () => {
  it('are owners only and need a reason (MOD-9)', async () => {
    await expect(
      t.as(EDITOR, `select public.set_module_switch('seasons', false, 'Trying it out now')`)
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ROOT, `select public.set_module_switch('seasons', false, 'short')`)
    ).rejects.toThrow(/reason/);
    await expect(t.as(EDITOR, `select * from public.modules_for_back_office()`)).rejects.toThrow(
      /only an owner/
    );
  });

  it('switch a module off for the platform, and its CPT-8 switch for competitions (MOD-8)', async () => {
    await t.as(ROOT, `select public.set_module_switch('seasons', false, 'Seasons paused for now')`);
    expect(await on('seasons', null)).toBe(false);
    await t.as(
      ROOT,
      `select public.set_module_switch('match_play', false, 'Match play needs more judges')`
    );
    const [cs] = await t.owner<{ is_on: boolean }>(
      `select is_on from public.competition_switches where key = 'match_play'`
    );
    expect(cs?.is_on).toBe(false);
    const rows = await t.as<{ id: string; platform_on: boolean; platform_reason: string }>(
      ROOT,
      `select id, platform_on, platform_reason from public.modules_for_back_office()
        where id in ('seasons', 'match_play') order by id`
    );
    expect(rows).toEqual([
      { id: 'match_play', platform_on: false, platform_reason: 'Match play needs more judges' },
      { id: 'seasons', platform_on: false, platform_reason: 'Seasons paused for now' }
    ]);
    expect((await audit('modules.platform')).map((a) => a.target)).toEqual([
      'module:seasons',
      'module:match_play'
    ]);
  });

  it('set defaults per kind, never for core or competition kinds (MOD-6)', async () => {
    const club = await org('club', 'Robot club');
    await t.as(
      ROOT,
      `select public.set_module_kind_default('seasons', 'club', false, 'Clubs ask for seasons')`
    );
    expect(await on('seasons', club)).toBe(false);
    await expect(
      t.as(ROOT, `select public.set_module_kind_default('lessons', 'club', false, 'Not allowed')`)
    ).rejects.toThrow(/core learning/);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_kind_default('match_play', 'club', false, 'Use the other page')`
      )
    ).rejects.toThrow(/organiser switches/);
  });

  it("set one organisation's add-on modules on, off or back to the default (MOD-5)", async () => {
    const club = await org('club', 'Robot club');
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'build_together', 'off', 'The club asked for this')`,
      [club]
    );
    expect(await on('build_together', club)).toBe(false);
    expect(await on('build_together_voice', club)).toBe(false);
    const rows = await t.as<{ id: string; setting: string; stopped_by: string | null }>(
      ROOT,
      `select id, setting, stopped_by from public.modules_for_organisation($1)
        where id in ('build_together', 'build_together_voice', 'lessons') order by id`,
      [club]
    );
    expect(rows).toEqual([
      { id: 'build_together', setting: 'off', stopped_by: 'organisation' },
      { id: 'build_together_voice', setting: 'default', stopped_by: 'needs:build_together' },
      { id: 'lessons', setting: 'default', stopped_by: null }
    ]);
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'build_together', 'default', 'Back to the default')`,
      [club]
    );
    expect(await on('build_together', club)).toBe(true);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_org_setting($1, 'lessons', 'off', 'Trying to withhold it')`,
        [club]
      )
    ).rejects.toThrow(/core learning/);
    expect(await audit('modules.organisation')).toHaveLength(2);
  });

  it('preview a bulk change without changing anything, then apply it (MOD-7)', async () => {
    const a = await org('club', 'A club');
    const b = await org('club', 'B club');
    const f = await org('family', 'The Dlaminis');
    const call = (apply: boolean) =>
      t.as<{ organisation: string; before_state: string; on_before: boolean; on_after: boolean }>(
        ROOT,
        `select organisation, before_state, on_before, on_after
           from public.bulk_set_module_org_setting('seasons', 'off', null, 'club',
             'Seasons not in the club pilot', $1)`,
        [apply]
      );
    const preview = await call(false);
    expect(preview).toEqual([
      { organisation: 'A club', before_state: 'default', on_before: true, on_after: false },
      { organisation: 'B club', before_state: 'default', on_before: true, on_after: false }
    ]);
    expect(await on('seasons', a)).toBe(true);
    expect(await audit('modules.organisation')).toHaveLength(0);
    await call(true);
    expect(await on('seasons', a)).toBe(false);
    expect(await on('seasons', b)).toBe(false);
    expect(await on('seasons', f)).toBe(true);
    expect(await audit('modules.organisation')).toHaveLength(2);
    // A list of organisations works the same way.
    const listed = await t.as<{ organisation: string }>(
      ROOT,
      `select organisation from public.bulk_set_module_org_setting('seasons', 'on', $1, null,
         'Pilot families get seasons', true)`,
      [[f]]
    );
    expect(listed).toEqual([{ organisation: 'The Dlaminis' }]);
    await expect(
      t.as(
        ROOT,
        `select * from public.bulk_set_module_org_setting('seasons', 'on', $1, 'club',
           'Both kinds of target', false)`,
        [[f]]
      )
    ).rejects.toThrow(/list of organisations or one kind/);
  });

  it('find organisations by name', async () => {
    await org('club', 'Robot club');
    await org('club', 'Chess club');
    const rows = await t.as<{ name: string }>(
      ROOT,
      `select name from public.module_find_organisations('robot')`
    );
    expect(rows).toEqual([{ name: 'Robot club' }]);
  });
});
