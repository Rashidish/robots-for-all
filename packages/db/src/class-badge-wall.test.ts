// The class badge wall switch (migration 0205; badge wall spec BW-11): the class's teachers and
// coaches or the organisation's admin switch it off or on; parents and strangers cannot.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let cls: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const off = async () =>
  (
    await one(
      t.owner<{ badge_wall_off: boolean }>(
        `select badge_wall_off from public.classes where id = $1`,
        [cls]
      )
    )
  ).badge_wall_off;

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [TEACHER, PARENT, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  ));
});

describe('class badge wall switch (migration 0205)', () => {
  it('starts on; the teacher switches it off and on; others cannot', async () => {
    expect(await off()).toBe(false);
    await t.as(TEACHER, `select public.set_class_badge_wall($1, true)`, [cls]);
    expect(await off()).toBe(true);
    for (const u of [PARENT, STRANGER])
      await expect(t.as(u, `select public.set_class_badge_wall($1, false)`, [cls])).rejects.toThrow(
        /teachers and coaches/
      );
    expect(await off()).toBe(true);
    await t.as(TEACHER, `select public.set_class_badge_wall($1, false)`, [cls]);
    expect(await off()).toBe(false);
  });

  it('the teacher can read the switch through the class', async () => {
    const row = await one(
      t.as<{ badge_wall_off: boolean }>(
        TEACHER,
        `select badge_wall_off from public.classes where id = $1`,
        [cls]
      )
    );
    expect(row.badge_wall_off).toBe(false);
  });
});
