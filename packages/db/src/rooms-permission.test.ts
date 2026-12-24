// Build together BT-D1 (migration 0375; build together §2a, BT-23): permission first. A class,
// team or club group is off until its teacher or coach switches Build together on; in a family
// group only a parent opens a room, or lets the child start one.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OWNER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let cls: string;
let family: string;
let thandi: string;
let lulu: string;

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
const learnerJoin = async (who: string, circle: string, room: string | null = null) =>
  (
    await one(
      asLearner<{ j: { room: string } }>(who, `select public.room_join('class', $1, $2) as j`, [
        circle,
        room
      ])
    )
  ).j.room;
const adultJoin = async (who: string, circle: string) =>
  (
    await one(
      t.as<{ j: { room: string } }>(who, `select public.room_join('class', $1) as j`, [circle])
    )
  ).j.room;
const open = async (room: string) =>
  (
    await one(
      t.service<{ c: { open: boolean } }>(`select public.room_check($1, '{}') as c`, [room])
    )
  ).c.open;
const switchClass = (who: string, c: string, on: boolean) =>
  t.as(who, `select public.set_build_together_off('class', $1, $2)`, [c, !on]);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OWNER]: 'owner@example.org'
  });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
  org = await id(
    TEACHER,
    `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
  );
  cls = await id(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [org]);
  const token = (
    await one(
      t.as<{ enrol_token: string }>(
        TEACHER,
        `select enrol_token from public.classes where id = $1`,
        [cls]
      )
    )
  ).enrol_token;
  thandi = await id(
    PARENT,
    `select public.enrol_child($1, 'Thandi', 5, 'robot', 'en', '1.0', 'female') as id`,
    [token]
  );
  await t.owner(
    `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
    [cls, thandi]
  );
  family = await id(PARENT, `select public.create_family_group('en') as id`);
  lulu = await id(
    PARENT,
    `select public.enrol_into_family('Lulu', 4, 'robot', 'en', '1.0', 'female', '7-9') as id`
  );
  await t.as(OWNER, `select public.set_build_together(true)`);
});

describe('Build together permission first (BT-D1, 0375)', () => {
  it('a class is off until its teacher switches it on; off again closes its open rooms', async () => {
    const circles = () =>
      asLearner<{ kind: string; id: string }>(thandi, `select kind, id from public.room_circles()`);
    expect((await circles()).map((c) => c.id)).not.toContain(cls);
    await expect(learnerJoin(thandi, cls)).rejects.toThrow(/ask your teacher or coach/);
    await expect(adultJoin(TEACHER, cls)).rejects.toThrow(/ask your teacher or coach/);
    const state = () =>
      t.as<{ s: { on: boolean; family: boolean } }>(
        TEACHER,
        `select public.class_build_together($1) as s`,
        [cls]
      );
    expect((await one(state())).s).toEqual({ on: false, family: false, family_rooms: true });
    await expect(switchClass(PARENT, cls, true)).rejects.toThrow(/teacher or coach/);

    await switchClass(TEACHER, cls, true);
    expect((await one(state())).s.on).toBe(true);
    expect((await circles()).map((c) => c.id)).toContain(cls);
    const r = await learnerJoin(thandi, cls);
    expect(await open(r)).toBe(true);

    await switchClass(TEACHER, cls, false);
    expect(await open(r)).toBe(false);
    const audit = await t.owner<{ after: { on: boolean } }>(
      `select after from public.audit_log where action = 'rooms.class_switch' order by id`
    );
    expect(audit.map((a) => a.after.on)).toEqual([true, false]);
  });

  it('in a family group only a parent opens a room, or lets the child start one', async () => {
    await expect(learnerJoin(lulu, family)).rejects.toThrow(/ask a parent/);
    const r = await adultJoin(PARENT, family);
    expect(await open(r)).toBe(true);
    // The child may join the room a parent opened.
    expect(await learnerJoin(lulu, family, r)).toBe(r);
    // The parent lets the child start rooms (the family class's switch).
    await switchClass(PARENT, family, true);
    const own = await learnerJoin(lulu, family);
    expect(await open(own)).toBe(true);
    const s = await one(
      t.as<{ s: { on: boolean; family: boolean; family_rooms: boolean } }>(
        PARENT,
        `select public.class_build_together($1) as s`,
        [family]
      )
    );
    expect(s.s).toEqual({ on: true, family: true, family_rooms: true });
    // Switched back: the child can't start one, but the parent's own room stays open.
    await switchClass(PARENT, family, false);
    await expect(learnerJoin(lulu, family)).rejects.toThrow(/ask a parent/);
    expect(await open(r)).toBe(true);
  });

  it('family rooms switched off (MOD-g4w): no circle, no room, open ones end; on again as before', async () => {
    const r = await adultJoin(PARENT, family);
    const circles = () =>
      t.as<{ id: string }>(PARENT, `select id from public.room_circles() where kind = 'class'`);
    expect((await circles()).map((c) => c.id)).toContain(family);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('build_together.family_circles', 'platform', false, 'Paused for testing')`
    );
    expect((await circles()).map((c) => c.id)).not.toContain(family);
    await expect(adultJoin(PARENT, family)).rejects.toThrow(/families is switched off/);
    expect(await open(r)).toBe(false);
    const s = await one(
      t.as<{ s: { family_rooms: boolean } }>(
        PARENT,
        `select public.class_build_together($1) as s`,
        [family]
      )
    );
    expect(s.s.family_rooms).toBe(false);
    // A school class is untouched.
    await switchClass(TEACHER, cls, true);
    expect(await open(await adultJoin(TEACHER, cls))).toBe(true);
    await t.owner(
      `delete from public.module_sub_values where sub = 'build_together.family_circles'`
    );
    expect(await open(await adultJoin(PARENT, family))).toBe(true);
  });

  it('the ticket says whether picture messages and passing are on (MOD-g4u, MOD-g4v)', async () => {
    await switchClass(TEACHER, cls, true);
    const ticket = async () =>
      (
        await one(
          t.as<{ j: { pictures: boolean; swap: boolean } }>(
            TEACHER,
            `select public.room_join('class', $1) as j`,
            [cls]
          )
        )
      ).j;
    expect(await ticket()).toMatchObject({ pictures: true, swap: true });
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason) values
         ('build_together.pictures', 'platform', false, 'Paused for testing'),
         ('build_together.swap', 'platform', false, 'Paused for testing')`
    );
    expect(await ticket()).toMatchObject({ pictures: false, swap: false });
  });
});
