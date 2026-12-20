// Inventory IN-b3 (migration 0341; spec docs/specs/inventory.md IN-6, IN-13): the reorder
// sub-switch the page checks before offering a kit store basket or a shopping list.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const VERIFIER = '00000000-0000-4000-8000-000000000041';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const TEACHER2 = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const LEARNER = '00000000-0000-4000-8000-000000000051';
let t: TestDb;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner(sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({
    role: 'authenticated',
    sub: LEARNER,
    kind: 'learner',
    learner_id: LEARNER,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [VERIFIER]: 'verifier@example.org',
    [ADMIN]: 'admin@example.org',
    [TEACHER]: 'teacher@example.org',
    [TEACHER2]: 'teacher2@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [ADMIN, TEACHER, TEACHER2, STRANGER])
    await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [org, TEACHER]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [org, TEACHER2]);
});

const on = (who: string) =>
  one(t.as<{ on: boolean }>(who, `select public.inventory_reorder_on($1) as on`, [org])).then(
    (r) => r.on
  );

describe('reorder sub-switch (IN-b3)', () => {
  it('is on for staff, can be switched off, and is refused to others', async () => {
    expect(await on(ADMIN)).toBe(true);
    expect(await on(TEACHER)).toBe(true);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('inventory.reorder', 'platform', false, 'Reorder paused for testing')`
    );
    expect(await on(ADMIN)).toBe(false);
    await expect(on(STRANGER)).rejects.toThrow(/not found/);
    await expect(asLearner(`select public.inventory_reorder_on($1)`, [org])).rejects.toThrow();
    await t.owner(`update public.module_switches set is_on = false where module = 'inventory'`);
    await expect(on(ADMIN)).rejects.toThrow(/switched off/);
  });
});
