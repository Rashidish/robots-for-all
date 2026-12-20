// Inventory IN-b2 (migration 0340; spec docs/specs/inventory.md IN-5, IN-13, IN-14): tools signed
// out to an adult of the organisation or a class (never a learner), back in, overdue, and the
// tools sub-switch.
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
let cls: string;
let cls2: string;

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
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  ));
  ({ id: cls2 } = await one(
    t.as<{ id: string }>(TEACHER2, `select public.create_class($1, 'Grade 6', '5-6', 'en') as id`, [
      org
    ])
  ));
});

const save = (who: string, item: Record<string, unknown>, id: string | null = null) =>
  one(
    t.as<{ id: string }>(who, `select public.inventory_save($1, $2, $3) as id`, [
      org,
      id,
      JSON.stringify(item)
    ])
  ).then((r) => r.id);
const signOut = (who: string, item: string, user: string | null, klass: string | null, qty = 1) =>
  one(
    t.as<{ id: string }>(who, `select public.inventory_sign_out($1, $2, $3, $4) as id`, [
      item,
      user,
      klass,
      qty
    ])
  ).then((r) => r.id);
interface List {
  tools: boolean;
  items: { id: string; kind: string; adult_only: boolean; signouts: { out_to: string }[] }[];
  overdue: { out_to: string }[];
}
const list = async (who: string) =>
  (await one(t.as<{ l: List }>(who, `select public.inventory_list($1) as l`, [org]))).l;

describe('tools (IN-b2)', () => {
  it('signs a tool out to an adult or a class and back in, logged', async () => {
    await t.as(TEACHER, `select public.touch_adult('Ms Dlamini')`);
    const knife = await save(ADMIN, {
      kind: 'tool',
      name: 'Craft knife',
      quantity: 2,
      adult_only: true
    });
    const mat = await save(ADMIN, { kind: 'tool', name: 'Cutting mat', quantity: 1 });
    // An adult-only tool goes to an adult; a class may have the mat.
    await expect(signOut(TEACHER, knife, null, cls)).rejects.toThrow(/adult-only/);
    await expect(signOut(TEACHER, knife, TEACHER, cls)).rejects.toThrow(/adult or a class/);
    await expect(signOut(TEACHER, knife, LEARNER, null)).rejects.toThrow(/not staff/);
    const out = await signOut(TEACHER, knife, TEACHER, null);
    await signOut(ADMIN, mat, null, cls2);
    await expect(signOut(ADMIN, mat, ADMIN, null)).rejects.toThrow(/not that many/);
    const l = await list(ADMIN);
    expect(l.tools).toBe(true);
    const k = l.items.find((i) => i.id === knife);
    expect(k).toMatchObject({
      kind: 'tool',
      adult_only: true,
      signouts: [{ out_to: 'Ms Dlamini' }]
    });
    expect(l.items.find((i) => i.id === mat)?.signouts).toMatchObject([{ out_to: 'Grade 6' }]);
    await t.as(ADMIN, `select public.inventory_sign_in($1)`, [out]);
    expect((await list(ADMIN)).items.find((i) => i.id === knife)?.signouts).toEqual([]);
    const log = await t.as<{ action: string }>(
      ADMIN,
      `select action from public.inventory_log_list($1)`,
      [org]
    );
    expect(log.filter((x) => x.action === 'tool_out')).toHaveLength(2);
    expect(log.filter((x) => x.action === 'tool_in')).toHaveLength(1);
    await expect(t.as(STRANGER, `select public.inventory_sign_in($1)`, [out])).rejects.toThrow(
      /not found/
    );
    await expect(asLearner(`select public.inventory_sign_in($1)`, [out])).rejects.toThrow();
  });

  it('lists overdue tools and refuses a due date in the past', async () => {
    const glue = await save(ADMIN, { kind: 'tool', name: 'Glue gun', quantity: 1 });
    const s = await signOut(ADMIN, glue, ADMIN, null);
    expect((await list(ADMIN)).overdue).toEqual([]);
    await t.owner(`update public.inventory_signouts set due_on = current_date - 2 where id = $1`, [
      s
    ]);
    expect((await list(ADMIN)).overdue).toHaveLength(1);
    await expect(
      t.as(ADMIN, `select public.inventory_sign_out($1, $2, null, 1, current_date - 1)`, [
        glue,
        ADMIN
      ])
    ).rejects.toThrow(/passed/);
    // Only a tool has the adult-only flag and is signed out.
    const tape = await save(ADMIN, {
      kind: 'consumable',
      name: 'Tape',
      quantity: 3,
      adult_only: true
    });
    expect((await list(ADMIN)).items.find((i) => i.id === tape)?.adult_only).toBe(false);
    await expect(signOut(ADMIN, tape, ADMIN, null)).rejects.toThrow(/only tools/);
  });

  it('hides and refuses tools while the sub-switch is off, keeping them', async () => {
    const glue = await save(ADMIN, { kind: 'tool', name: 'Glue gun', quantity: 1 });
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('inventory.tools', 'platform', false, 'Tools paused for testing')`
    );
    const l = await list(ADMIN);
    expect(l.tools).toBe(false);
    expect(l.items).toEqual([]);
    await expect(signOut(ADMIN, glue, ADMIN, null)).rejects.toThrow(/switched off/);
    await expect(save(ADMIN, { kind: 'tool', name: 'Saw', quantity: 1 })).rejects.toThrow(
      /switched off/
    );
    await t.owner(`delete from public.module_sub_values where sub = 'inventory.tools'`);
    expect((await list(ADMIN)).items).toHaveLength(1);
  });
});
