// Inventory IN-a3c1 (migration 0393; spec docs/specs/inventory.md IN-1, IN-4a): a foundation's
// items carry a centre, a class's item is at its class's centre, the list carries the centres,
// and only a foundation's own centres can be named.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const FACILITATOR = '00000000-0000-4000-8000-000000000032';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const SCHOOL_ADMIN = '00000000-0000-4000-8000-000000000035';
let t: TestDb;
let org: string;
let soweto: string;
let tembisa: string;
let klass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

interface Item {
  id: string;
  class_id: string | null;
  centre_id: string | null;
  may_change: boolean;
}
interface List {
  admin: boolean;
  centres: { id: string; name: string }[];
  items: Item[];
}

const save = async (
  who: string,
  item: Record<string, unknown>,
  id: string | null = null,
  on = org
) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.inventory_save($1, $2, $3) as id`, [
        on,
        id,
        JSON.stringify(item)
      ])
    )
  ).id;
const list = async (who: string, on = org) =>
  (await one(t.as<{ l: List }>(who, `select public.inventory_list($1) as l`, [on]))).l;
const centreOf = async (who: string, id: string) =>
  (await list(who)).items.find((i) => i.id === id)?.centre_id;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [FACILITATOR]: 'facilitator@example.org',
    [VERIFIER]: 'verifier@example.org',
    [SCHOOL_ADMIN]: 'school@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, FACILITATOR, SCHOOL_ADMIN]) await t.as(u, `select public.touch_adult()`);
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
         null, 'NPO-987-654', true) as id`
    )
  ));
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  const centre = async (name: string) =>
    (
      await one(
        t.as<{ id: string }>(
          LEAD,
          `select public.save_foundation_centre($1, null, $2, 'Gauteng', 'township') as id`,
          [org, name]
        )
      )
    ).id;
  soweto = await centre('Soweto Centre');
  tembisa = await centre('Tembisa Centre');
  const { token } = await one(
    t.as<{ token: string }>(
      LEAD,
      `select public.create_staff_invitation($1, 'facilitator'::public.staff_role) as token`,
      [org]
    )
  );
  await t.as(FACILITATOR, `select public.accept_staff_invitation($1)`, [token]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(
      FACILITATOR,
      `select public.create_centre_class($1, 'Saturday robots', '3-4', 'en') as id`,
      [soweto]
    )
  ));
});

describe('centres on inventory items (IN-4a)', () => {
  it('lists the centres; a shared item keeps its centre, a class item is at its class’s centre', async () => {
    const l = await list(LEAD);
    expect(l.centres.map((c) => c.name)).toEqual(['Soweto Centre', 'Tembisa Centre']);

    const glue = await save(LEAD, {
      kind: 'consumable',
      name: 'Glue sticks',
      quantity: 40,
      centre_id: tembisa
    });
    const loose = await save(LEAD, { kind: 'part', part: 'dc-motor', quantity: 5 });
    const straws = await save(FACILITATOR, {
      kind: 'consumable',
      name: 'Straws',
      quantity: 100,
      class_id: klass,
      // Ignored: a class's item is at its class's centre.
      centre_id: tembisa
    });
    expect(await centreOf(LEAD, glue)).toBe(tembisa);
    expect(await centreOf(LEAD, loose)).toBeNull();
    expect(await centreOf(LEAD, straws)).toBe(soweto);

    // Changing an item without naming a centre keeps it; naming none clears it.
    await save(LEAD, { kind: 'consumable', name: 'Glue sticks', quantity: 30 }, glue);
    expect(await centreOf(LEAD, glue)).toBe(tembisa);
    await save(
      LEAD,
      { kind: 'consumable', name: 'Glue sticks', quantity: 30, centre_id: '' },
      glue
    );
    expect(await centreOf(LEAD, glue)).toBeNull();

    // The facilitator sees the shared items and their class's, with the centres' names.
    const f = await list(FACILITATOR);
    expect(f.admin).toBe(false);
    expect(f.centres).toHaveLength(2);
    expect(f.items.map((i) => i.id).sort()).toEqual([glue, loose, straws].sort());

    // The log has the centre in what changed.
    const log = await t.db.query<{ after: { centre_id: string | null } }>(
      `select after from public.inventory_log where item_id = $1 and action = 'add'`,
      [straws]
    );
    expect(log.rows[0]?.after.centre_id).toBe(soweto);
  });

  it('a removed centre leaves its shared items without one', async () => {
    const glue = await save(LEAD, {
      kind: 'consumable',
      name: 'Glue sticks',
      quantity: 40,
      centre_id: tembisa
    });
    await t.as(LEAD, `select public.remove_foundation_centre($1, $2)`, [org, tembisa]);
    expect(await centreOf(LEAD, glue)).toBeNull();
  });

  it('refuses another foundation’s centre and centres on other organisations', async () => {
    const { id: school } = await one(
      t.as<{ id: string }>(
        SCHOOL_ADMIN,
        `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
      )
    );
    await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [school]);
    await expect(
      save(
        SCHOOL_ADMIN,
        { kind: 'part', part: 'dc-motor', quantity: 1, centre_id: soweto },
        null,
        school
      )
    ).rejects.toThrow(/centres belong to foundations/);
    expect((await list(SCHOOL_ADMIN, school)).centres).toEqual([]);

    const { id: other } = await one(
      t.as<{ id: string }>(
        SCHOOL_ADMIN,
        `select public.register_organisation('foundation', 'Other Trust', 'Limpopo', null,
           'NPO-111-222', true) as id`
      )
    );
    await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [other]);
    await expect(
      save(
        SCHOOL_ADMIN,
        { kind: 'part', part: 'dc-motor', quantity: 1, centre_id: soweto },
        null,
        other
      )
    ).rejects.toThrow(/not in this foundation/);
  });
});
