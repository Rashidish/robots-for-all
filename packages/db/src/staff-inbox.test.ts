// The staff inbox (inventory IN-a3a, IN-4a; migration 0385): running-low alerts reach each admin
// of the organisation, done for everyone once filled or seen, email by choice per kind of notice,
// only the adult's own notices, and none for a family group's parents.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const VERIFIER = '00000000-0000-4000-8000-000000000041';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const ADMIN2 = '00000000-0000-4000-8000-000000000014';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const LEARNER = '00000000-0000-4000-8000-000000000051';
let t: TestDb;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

interface Notice {
  id: number;
  kind: string;
  organisation: string;
  params: { item_id: string; name?: string; quantity: number; reorder_level: number };
  read: boolean;
  done: boolean;
}
interface Inbox {
  notices: Notice[];
  unread: number;
  email: Record<string, boolean>;
}

const inbox = async (who: string) =>
  (await one(t.as<{ l: Inbox }>(who, `select public.staff_inbox_list() as l`))).l;
const save = async (who: string, o: string, item: Record<string, unknown>) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.inventory_save($1, null, $2) as id`, [
        o,
        JSON.stringify(item)
      ])
    )
  ).id;
const count = (who: string, item: string, qty: number) =>
  t.as(who, `select public.inventory_count($1, $2, null)`, [item, qty]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [VERIFIER]: 'verifier@example.org',
    [ADMIN]: 'admin@example.org',
    [ADMIN2]: 'admin2@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [ADMIN, ADMIN2, TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'admin')`, [org, ADMIN2]);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [org, TEACHER]);
});

describe('running-low alerts in the staff inbox (IN-4a)', () => {
  it('reach every admin, not teachers, and are done for everyone once filled again', async () => {
    const glue = await save(ADMIN, org, {
      kind: 'consumable',
      name: 'Glue sticks',
      quantity: 10,
      reorder_level: 5
    });
    await count(ADMIN, glue, 4);
    for (const who of [ADMIN, ADMIN2]) {
      const mine = await inbox(who);
      expect(mine.unread).toBe(1);
      expect(mine.notices).toHaveLength(1);
      expect(mine.notices[0]).toMatchObject({
        kind: 'inventory_low',
        organisation: 'Sizwe Primary',
        params: { item_id: glue, name: 'Glue sticks', quantity: 4, reorder_level: 5 },
        read: false,
        done: false
      });
    }
    expect((await inbox(TEACHER)).notices).toEqual([]);

    // One admin reads it: only theirs is read.
    const id = (await inbox(ADMIN)).notices[0]?.id;
    await t.as(ADMIN, `select public.staff_inbox_read($1)`, [id]);
    expect((await inbox(ADMIN)).unread).toBe(0);
    expect((await inbox(ADMIN2)).unread).toBe(1);
    // Another adult can't mark it.
    await t.as(TEACHER, `select public.staff_inbox_read($1)`, [id]);
    expect((await inbox(ADMIN2)).notices[0]?.read).toBe(false);

    // Filled again: done for both, still listed for 30 days.
    await count(ADMIN, glue, 40);
    for (const who of [ADMIN, ADMIN2]) {
      const mine = await inbox(who);
      expect(mine.unread).toBe(0);
      expect(mine.notices[0]?.done).toBe(true);
    }
    // Low again: a new notice above the done one.
    await count(ADMIN, glue, 1);
    const again = await inbox(ADMIN2);
    expect(again.notices.map((n) => [n.done, n.params.quantity])).toEqual([
      [false, 1],
      [true, 4]
    ]);
  });

  it('an alert marked seen on the inventory page is done in the inbox', async () => {
    const glue = await save(ADMIN, org, {
      kind: 'consumable',
      name: 'Glue',
      quantity: 9,
      reorder_level: 5
    });
    await count(ADMIN, glue, 2);
    const alert = await one(
      t.owner<{ id: number }>(`select id from public.inventory_alerts where item_id = $1`, [glue])
    );
    await t.as(ADMIN, `select public.inventory_alert_seen($1)`, [alert.id]);
    expect((await inbox(ADMIN2)).notices[0]?.done).toBe(true);
  });

  it('an admin who leaves loses the organisation’s notices', async () => {
    const glue = await save(ADMIN, org, {
      kind: 'consumable',
      name: 'Glue',
      quantity: 9,
      reorder_level: 5
    });
    await count(ADMIN, glue, 2);
    await t.as(ADMIN, `select public.remove_staff($1, $2)`, [org, ADMIN2]);
    expect((await inbox(ADMIN2)).notices).toEqual([]);
    expect((await inbox(ADMIN)).notices).toHaveLength(1);
  });

  it('a family group’s alerts stay on its inventory page', async () => {
    const { id: fam } = await one(
      t.as<{ id: string }>(PARENT, `select public.create_family_group('en') as id`)
    );
    const famOrg = (
      await one(
        t.owner<{ o: string }>(`select organisation_id as o from public.classes where id = $1`, [
          fam
        ])
      )
    ).o;
    const glue = await save(PARENT, famOrg, {
      kind: 'consumable',
      name: 'Glue',
      quantity: 9,
      reorder_level: 5
    });
    await count(PARENT, glue, 2);
    expect(
      (await t.owner(`select 1 from public.inventory_alerts where item_id = $1`, [glue])).length
    ).toBe(1);
    expect((await inbox(PARENT)).notices).toEqual([]);
  });
});

describe('email by choice, own notices only', () => {
  it('email is off until the adult ticks it, per kind of notice', async () => {
    expect((await inbox(ADMIN)).email).toEqual({});
    await t.as(ADMIN, `select public.staff_inbox_set_email('inventory_low', true)`);
    expect((await inbox(ADMIN)).email).toEqual({ inventory_low: true });
    await t.as(ADMIN, `select public.staff_inbox_set_email('inventory_low', false)`);
    expect((await inbox(ADMIN)).email).toEqual({ inventory_low: false });
    await expect(
      t.as(ADMIN, `select public.staff_inbox_set_email('anything', true)`)
    ).rejects.toThrow(/unknown kind/);
  });

  it('learners have no staff inbox and nobody reads the tables', async () => {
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
      await expect(t.db.query(`select public.staff_inbox_list()`)).rejects.toThrow(/only adults/);
    } finally {
      await t.db.exec('reset role');
      await t.db.query(`select set_config('request.jwt.claims', '', false)`);
    }
    await expect(t.as(ADMIN, `select * from public.staff_inbox`)).rejects.toThrow(
      /permission denied/
    );
    await expect(t.as(ADMIN, `select public.staff_inbox_prune()`)).rejects.toThrow(
      /permission denied/
    );
  });
});
