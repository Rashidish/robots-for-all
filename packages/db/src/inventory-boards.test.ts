// Inventory IN-b1 (migration 0339; spec docs/specs/inventory.md IN-2, IN-14): boards on the
// inventory page by code, with the class they were last used in (never a learner) and their status:
// in use, spare, or lost, stolen or broken from an open report.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const VERIFIER = '00000000-0000-4000-8000-000000000041';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const TEACHER2 = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const LEARNER = '00000000-0000-4000-8000-000000000051';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let org: string;
let cls: string;
let cls2: string;
let zola: string;
let sipho: string;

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
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [ADMIN, TEACHER, TEACHER2, STRANGER, PARENT])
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

async function enrol(cls: string, name: string): Promise<string> {
  const { enrol_token } = await one(
    t.owner<{ enrol_token: string }>(`select enrol_token from public.classes where id = $1`, [cls])
  );
  return (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 4, 'rocket', 'en', '1.1', 'female') as id`,
        [enrol_token, name]
      )
    )
  ).id;
}
async function seen(learner: string, id: string) {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    await t.db.query(`select public.board_seen('microbit', $1)`, [id]);
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('board_register', $1)`, [
    'Board register signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('board_register', true)`);
};
interface Board {
  id: string;
  code: string;
  class_name: string | null;
  status: string;
  may_change: boolean;
}
const boards = (who: string) =>
  t.as<Board>(
    who,
    `select id, code, class_name, status, may_change from public.inventory_boards($1)`,
    [org]
  );

describe('boards on the inventory page (IN-b1)', () => {
  beforeEach(async () => {
    zola = await enrol(cls, 'Zola');
    sipho = await enrol(cls2, 'Sipho');
  });

  it('lists the boards with the class last used in, never a learner, for the admin', async () => {
    await switchOn();
    await seen(zola, 'AAAA1111');
    await seen(sipho, 'BBBB2222');
    const all = await boards(ADMIN);
    expect(all.map((b) => b.class_name).sort()).toEqual(['Grade 5', 'Grade 6']);
    expect(all.every((b) => b.status === 'in_use' && b.may_change)).toBe(true);
    expect(JSON.stringify(all)).not.toMatch(/Zola|Sipho/);
    // A teacher sees the boards last used in their own class only, and may not change them.
    const mine = await boards(TEACHER);
    expect(mine).toMatchObject([{ class_name: 'Grade 5', may_change: false }]);
    await expect(boards(STRANGER)).rejects.toThrow(/not found/);
    await expect(asLearner(`select * from public.inventory_boards($1)`, [org])).rejects.toThrow();
  });

  it('marks a board spare and back, logged, and shows a report as its status', async () => {
    await switchOn();
    await seen(zola, 'AAAA1111');
    const [b] = await boards(ADMIN);
    await expect(
      t.as(TEACHER, `select public.inventory_board_spare($1, $2, true)`, [org, b?.id])
    ).rejects.toThrow(/admin/);
    await t.as(ADMIN, `select public.inventory_board_spare($1, $2, true)`, [org, b?.id]);
    expect((await boards(ADMIN))[0]?.status).toBe('spare');
    await t.as(ADMIN, `select public.report_org_board($1, $2, 'broken')`, [org, b?.id]);
    expect((await boards(ADMIN))[0]?.status).toBe('broken');
    await t.as(ADMIN, `select public.update_org_board_report($1, $2, true)`, [org, b?.id]);
    await t.as(ADMIN, `select public.inventory_board_spare($1, $2, false)`, [org, b?.id]);
    expect((await boards(ADMIN))[0]?.status).toBe('in_use');
    const log = await t.as<{ action: string }>(
      ADMIN,
      `select action from public.inventory_log_list($1)`,
      [org]
    );
    expect(log.filter((l) => l.action === 'board_status')).toHaveLength(2);
  });

  it('shows nothing while the board register is closed or the inventory is off', async () => {
    await seen(zola, 'AAAA1111');
    expect(await boards(ADMIN)).toEqual([]);
    await switchOn();
    await seen(zola, 'AAAA1111');
    expect(await boards(ADMIN)).toHaveLength(1);
    await t.owner(`update public.module_switches set is_on = false where module = 'inventory'`);
    await expect(boards(ADMIN)).rejects.toThrow(/switched off/);
  });
});
