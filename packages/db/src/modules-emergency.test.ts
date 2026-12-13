// Modules MOD-g3 (docs/specs/modules.md MOD-29, migration 0192): the emergency stop. Off at once
// everywhere with a reason, shown until lifted, not switched back on around it, and lifted back to
// what it was. Owners only; everything in the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
let t: TestDb;

const on = async (m: string) =>
  (await t.owner<{ on: boolean }>(`select public.module_platform_on($1) as on`, [m]))[0]?.on;
const stops = () =>
  t.as<{ module: string; reason: string }>(
    ROOT,
    `select * from public.module_emergency_stops_list()`
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [EDITOR]: 'ed@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'content_editor')`, [
    EDITOR
  ]);
  await t.as(ROOT, `select public.set_module_switch('seasons', true, 'On for the test')`);
});

describe('the emergency stop (MOD-29)', () => {
  it('stops a module at once, shows it, refuses switching it on around it, and lifts back', async () => {
    expect(await on('seasons')).toBe(true);
    await t.as(
      ROOT,
      `select public.emergency_stop_module('seasons', 'Rooms misbehaving at a school')`
    );
    expect(await on('seasons')).toBe(false);
    expect(await stops()).toMatchObject([
      { module: 'seasons', reason: 'Rooms misbehaving at a school' }
    ]);
    await expect(
      t.as(ROOT, `select public.set_module_switch('seasons', true, 'Trying to go around')`)
    ).rejects.toThrow(/lift the emergency stop first/);
    await expect(
      t.as(ROOT, `select public.emergency_stop_module('seasons', 'Stopping it again now')`)
    ).rejects.toThrow(/already stopped/);
    await t.as(ROOT, `select public.lift_emergency_stop('seasons', 'Fixed and checked')`);
    expect(await on('seasons')).toBe(true);
    expect(await stops()).toEqual([]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'modules.emergency%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'modules.emergency_stop',
      'modules.emergency_lift'
    ]);
  });

  it('lifting a stop on a module that was off leaves it off', async () => {
    await t.as(ROOT, `select public.set_module_switch('seasons', false, 'Off for the test')`);
    await t.as(ROOT, `select public.emergency_stop_module('seasons', 'Belt and braces stop')`);
    await t.as(ROOT, `select public.lift_emergency_stop('seasons', 'All clear again now')`);
    expect(await on('seasons')).toBe(false);
  });

  it('is for owners only, with a reason', async () => {
    await expect(
      t.as(EDITOR, `select public.emergency_stop_module('seasons', 'Not my place to do it')`)
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(ROOT, `select public.emergency_stop_module('seasons', 'short')`)
    ).rejects.toThrow(/reason/);
    await expect(
      t.as(EDITOR, `select * from public.module_emergency_stops_list()`)
    ).rejects.toThrow(/only an owner/);
  });
});
