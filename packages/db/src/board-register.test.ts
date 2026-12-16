// The board register EL-k1 (migration 0218): a keyed hash with its context, never a person,
// only while the `board_register` legal switch is on.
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

interface Board {
  board_hash: string;
  model: string;
  organisation_id: string | null;
  org_kind: string | null;
  province: string | null;
  grade_band: string | null;
  age_band: string | null;
  individual: boolean;
}
const boards = () =>
  t.owner<Board>(
    `select board_hash, model, organisation_id, org_kind, province, grade_band, age_band,
            individual from public.boards order by individual`
  );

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

describe('board register (EL-k1, migration 0218)', () => {
  it('keeps nothing while the switch is off', async () => {
    expect(
      (
        await one(
          asLearner<{ open: boolean }>(learner, `select public.board_register_open() as open`)
        )
      ).open
    ).toBe(false);
    expect((await seenAsLearner()).ok).toBe(false);
    expect(await boards()).toHaveLength(0);
  });

  it("keeps a keyed hash with the class's context, never the learner", async () => {
    await switchOn();
    expect((await seenAsLearner()).ok).toBe(true);
    expect((await seenAsLearner('9904abcd')).ok).toBe(true); // the same board again
    const rows = await boards();
    expect(rows).toHaveLength(1);
    const [b] = rows;
    expect(b?.board_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(b?.board_hash).not.toContain('9904');
    expect(b).toMatchObject({
      model: 'microbit',
      organisation_id: org,
      org_kind: 'school',
      province: 'Limpopo',
      grade_band: '3-4',
      individual: false
    });
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'boards'`
    );
    const names = cols.map((c) => c.column_name).join(',');
    expect(names).not.toMatch(/learner|user|nickname|name/);
  });

  it('tags a board connected outside any organisation as individual, 18+', async () => {
    await switchOn();
    const { ok } = await one(
      t.as<{ ok: boolean }>(MAKER, `select public.board_seen('microbit', '00C0FFEE') as ok`)
    );
    expect(ok).toBe(true);
    const rows = await boards();
    expect(rows[0]).toMatchObject({ organisation_id: null, individual: true });
  });

  it('refuses IDs that do not look like one, and signed-out callers', async () => {
    await switchOn();
    expect((await seenAsLearner("x'; drop")).ok).toBe(false);
    await expect(t.anon(`select public.board_seen('microbit', '9904ABCD')`)).rejects.toThrow();
    expect(await boards()).toHaveLength(0);
  });

  it('lets no app role read the key or the boards', async () => {
    await expect(t.as(TEACHER, `select * from public.board_register_key`)).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.boards`)).rejects.toThrow();
  });
});
