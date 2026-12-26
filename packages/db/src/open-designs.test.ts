// The open designs library's switches and module (migration 0485; open designs OD-4, OD-5,
// lawyer review §3.19): closed while either switch is off, never in a package, tier or add-on,
// and refused to anyone acting inside a paying organisation whatever the switches say.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OWNER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let thandi: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = async (who: string, sql: string, params: unknown[] = []) =>
  (await one(t.as<{ id: string }>(who, sql, params))).id;

async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  params: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const adultWhy = async (who: string, o: string | null) =>
  (
    await one(
      t.as<{ why: string | null }>(who, `select public.open_designs_stopped($1) as why`, [o])
    )
  ).why;
const learnerWhy = async (who: string) =>
  (
    await one(
      asLearner<{ why: string | null }>(who, `select public.open_designs_stopped(null) as why`)
    )
  ).why;

const bothOn = async () => {
  await t.as(OWNER, `select public.record_legal_signoff('open_designs', $1)`, [
    'A lawyer confirmed the open designs licences and credit lines.'
  ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs', true)`);
  await t.owner(`update public.module_switches set is_on = true where module = 'open_designs'`);
};
const giveTier = (tier: string) =>
  t.owner(
    `insert into public.organisation_packages (organisation_id, package_id, reason)
     values ($1, $2, 'Signed up for the programme pilot') on conflict (organisation_id)
     do update set package_id = excluded.package_id`,
    [org, tier]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OWNER]: 'owner@example.org'
  });
  for (const u of [TEACHER, PARENT, OWNER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
  org = await id(
    TEACHER,
    `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
  );
  const cls = await id(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
    org
  ]);
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  thandi = await id(
    PARENT,
    `select public.enrol_child($1, 'Thandi', 5, 'robot', 'en', '1.0', 'female') as id`,
    [enrol_token]
  );
  await t.owner(
    `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
    [cls, thandi]
  );
});

describe('the open designs library (migration 0485)', () => {
  it('is closed while the legal switch is off, then while the module is off', async () => {
    expect(await t.anon(`select public.open_designs_stopped(null) as why`)).toEqual([
      { why: 'legal' }
    ]);
    expect(await adultWhy(PARENT, null)).toBe('legal');
    await t.as(OWNER, `select public.record_legal_signoff('open_designs', $1)`, [
      'A lawyer confirmed the open designs licences and credit lines.'
    ]);
    await t.as(OWNER, `select public.set_legal_switch('open_designs', true)`);
    expect(await adultWhy(PARENT, null)).toBe('platform');
    await t.owner(`update public.module_switches set is_on = true where module = 'open_designs'`);
    expect(await adultWhy(PARENT, null)).toBeNull();
    expect(await t.anon(`select public.open_designs_stopped(null) as why`)).toEqual([
      { why: null }
    ]);
  });

  it('starts with both switches off, AI drafting and the finder off', async () => {
    const rows = await t.owner<{ key: string; is_on: boolean }>(
      `select key, is_on from public.legal_switches where key like 'open_designs%' order by key`
    );
    expect(rows).toEqual([
      { key: 'open_designs', is_on: false },
      { key: 'open_designs_ai', is_on: false },
      // The finder (migration 0503, OD-b1).
      { key: 'open_designs_finder', is_on: false }
    ]);
  });

  it('is refused inside an organisation on a paid tier, with both switches on (acceptance 2)', async () => {
    await bothOn();
    expect(await adultWhy(TEACHER, org)).toBeNull();
    expect(await learnerWhy(thandi)).toBeNull();
    await giveTier('starter');
    expect(await adultWhy(TEACHER, org)).toBeNull();
    await giveTier('programme');
    expect(await adultWhy(TEACHER, org)).toBe('paying');
    // A learner always acts inside their class's organisation.
    expect(await learnerWhy(thandi)).toBe('paying');
    // The teacher's own free account may still see it (owner, 2026-12-25).
    expect(await adultWhy(TEACHER, null)).toBeNull();
  });

  it('is refused inside an organisation with an add-on, even on the free tier', async () => {
    await bothOn();
    await giveTier('starter');
    await t.owner(
      `insert into public.module_package_items (package_id, module)
       values ('addon-live-help', 'live_sessions') on conflict do nothing`
    );
    await t.owner(
      `insert into public.module_org_settings (organisation_id, module, is_on, reason)
       values ($1, $2, true, 'Add-on: live help sessions')`,
      [org, 'live_sessions']
    );
    expect(await adultWhy(TEACHER, org)).toBe('paying');
  });

  it("can't be added to any tier, add-on or package (acceptance 3)", async () => {
    for (const p of ['starter', 'programme', 'events', 'addon-training', 'addon-live-help'])
      await expect(
        t.owner(
          `insert into public.module_package_items (package_id, module) values ($1, 'open_designs')`,
          [p]
        )
      ).rejects.toThrow(/never in a package, tier or add-on/);
    await expect(
      t.owner(
        `update public.module_package_items set module = 'open_designs'
          where package_id = 'programme' and module = 'certificates'`
      )
    ).rejects.toThrow(/never in a package, tier or add-on/);
  });
});
