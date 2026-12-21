// The connected board's label (electronics lab EL-j2c2, migration 0222; its code since EL-l1,
// migration 0337): an organisation's admin who connects one of its boards sees the same code as on
// the Boards list; nobody else does.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const MAKER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let learner: string;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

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

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('board_register', $1)`, [
    'Board register signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('board_register', true)`);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [MAKER]: 'maker@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [TEACHER, PARENT, MAKER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  learner = (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Zola', 4, 'rocket', 'en', '1.1', 'female') as id`,
        [enrol_token]
      )
    )
  ).id;
});

const seenAsLearner = (id = '9904ABCD') =>
  one(asLearner<{ ok: boolean }>(learner, `select public.board_seen('microbit', $1) as ok`, [id]));

const label = (who: string, id = '9904ABCD', model = 'microbit') =>
  one(
    t.as<{ label: string | null }>(who, `select public.board_label($1, $2) as label`, [model, id])
  );

describe('board label (EL-j2c2)', () => {
  it('shows the organisation admin the label from the Boards list', async () => {
    await switchOn();
    expect((await seenAsLearner()).ok).toBe(true);
    const [row] = await t.as<{ label: string }>(
      TEACHER,
      `select code as label from public.org_boards($1)`,
      [org]
    );
    expect(row?.label).toMatch(/^B-[2-9A-HJKMNP-TV-Z]{6}$/);
    expect((await label(TEACHER)).label).toBe(row?.label);
    // The ID is matched however it is written.
    expect((await label(TEACHER, '9904abcd')).label).toBe(row?.label);
  });

  it('gives nothing to someone outside the organisation, for an unknown board or a bad ID', async () => {
    await switchOn();
    await seenAsLearner();
    expect((await label(PARENT)).label).toBeNull();
    expect((await label(MAKER)).label).toBeNull();
    expect((await label(TEACHER, 'FFFF0000')).label).toBeNull();
    expect((await label(TEACHER, '9904ABCD', 'pico')).label).toBeNull();
    expect((await label(TEACHER, "x'; --")).label).toBeNull();
  });

  it('shows a person their own board code, so they can report it lost (EL-41)', async () => {
    await switchOn();
    await t.as(MAKER, `select public.board_seen('microbit', '00C0FFEE')`);
    const own = (await label(MAKER, '00C0FFEE')).label;
    expect(own).toMatch(/^B-[2-9A-HJKMNP-TV-Z]{6}$/);
    // A school board stays the school's: someone who only holds it at home gets nothing.
    await seenAsLearner();
    expect((await label(MAKER)).label).toBeNull();
  });

  it('gives nothing while the register is closed', async () => {
    await switchOn();
    await seenAsLearner();
    await t.as(ROOT, `select public.set_legal_switch('board_register', false)`);
    expect((await label(TEACHER)).label).toBeNull();
  });

  it('is not open to a learner', async () => {
    await switchOn();
    await seenAsLearner();
    const [row] = await asLearner<{ label: string | null }>(
      learner,
      `select public.board_label('microbit', '9904ABCD') as label`
    );
    expect(row?.label).toBeNull();
  });
});
