// Lost boards (electronics lab EL-k2b1, migration 0220): an organisation's admin marks a board
// lost or found; a lost board seen again shows the date only, never where or by whom.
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

interface Listed {
  id: string;
  label: string;
  model: string;
  lost_at: string | null;
  seen_after_lost: string | null;
}
const listed = (who = TEACHER) =>
  t.as<Listed>(
    who,
    `select id, label, model, lost_at::text, seen_after_lost::text from public.org_boards($1)`,
    [org]
  );
const today = () => new Date().toISOString().slice(0, 10);

describe('lost boards (EL-k2b1, migration 0220)', () => {
  it("lists the organisation's boards for its admin only, and nothing while the switch is off", async () => {
    expect(await listed()).toEqual([]);
    await switchOn();
    await seenAsLearner();
    const rows = await listed();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.label).toMatch(/^[0-9A-F]{6}$/);
    expect(rows[0]).toMatchObject({ model: 'microbit', lost_at: null, seen_after_lost: null });
    await expect(listed(PARENT)).rejects.toThrow(/admin/);
    await expect(
      asLearner(learner, `select * from public.org_boards($1)`, [org])
    ).rejects.toThrow();
  });

  it('marks a board lost, flags the date it is seen again, and marks it found', async () => {
    await switchOn();
    await seenAsLearner();
    const [b] = await listed();
    if (b === undefined) throw new Error('no board');
    await expect(
      t.as(PARENT, `select public.set_board_lost($1, $2, true)`, [org, b.id])
    ).rejects.toThrow(/admin/);
    await t.as(TEACHER, `select public.set_board_lost($1, $2, true)`, [org, b.id]);
    expect((await listed())[0]).toMatchObject({ lost_at: today(), seen_after_lost: null });

    // Seen again by the adult outside the school: flagged, with the date and nothing else.
    await t.as(MAKER, `select public.board_seen('microbit', '9904ABCD')`);
    expect((await listed())[0]).toMatchObject({ lost_at: today(), seen_after_lost: today() });
    // Seen again in the school too: still one flag.
    await seenAsLearner();
    expect((await listed())[0]?.seen_after_lost).toBe(today());

    await t.as(TEACHER, `select public.set_board_lost($1, $2, false)`, [org, b.id]);
    expect((await listed())[0]).toMatchObject({ lost_at: null, seen_after_lost: null });
  });

  it("refuses another organisation's board and a closed register", async () => {
    await switchOn();
    await t.as(MAKER, `select public.board_seen('microbit', '00C0FFEE')`);
    const [mine] = await t.owner<{ id: string }>(`select id from public.boards`);
    await expect(
      t.as(TEACHER, `select public.set_board_lost($1, $2, true)`, [org, mine?.id])
    ).rejects.toThrow(/not a board/);
    await seenAsLearner();
    const [b] = await listed();
    await t.as(ROOT, `select public.set_legal_switch('board_register', false)`);
    await expect(
      t.as(TEACHER, `select public.set_board_lost($1, $2, true)`, [org, b?.id])
    ).rejects.toThrow(/closed/);
  });
});
