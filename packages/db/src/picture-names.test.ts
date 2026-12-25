// Sign-in without a card, part 2 (access and profile AP-12, AP-c2; migration 0399): picture names
// for Grades R to 2, who may read and choose them, and the sign-in service's lookup.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let learner: string;
let enrol = '';

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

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
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  const c = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );

  enrol = c.enrol_token;
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 1, 'rocket', 'en', '1.0', 'female') as id`,
      [c.enrol_token]
    )
  ));
});

/** As the database owner, for set-up and looking inside. */
const su = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await t.db.query<T>(sql, params)).rows;
const NAME = /^[a-z]{2,10}-[a-z]{2,10}-[0-9]{4}$/;
const pictureOf = async (id: string) =>
  (
    await one(
      su<{ picture_name: string | null }>(
        `select picture_name from public.learners where id = $1`,
        [id]
      )
    )
  ).picture_name;

describe('picture names (AP-c2, migration 0399)', () => {
  it('gives Grades R to 2 a picture name that stays when they move up; Grade 3 and up get none', async () => {
    const name = await pictureOf(learner);
    expect(name).toMatch(NAME);
    const { id: older } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Sipho M', 4, 'rocket', 'en', '1.0', 'male') as id`,
        [enrol]
      )
    );
    expect(await pictureOf(older)).toBeNull();
    await su(`update public.learners set grade = 3 where id = $1`, [learner]);
    expect(await pictureOf(learner)).toBe(name);
    await expect(
      su(`update public.learners set picture_name = 'Lion-frog-1234' where id = $1`, [learner])
    ).rejects.toThrow();
  });

  it('only their parent and their teacher read it; app roles have no column', async () => {
    const name = await pictureOf(learner);
    for (const who of [PARENT, TEACHER])
      expect(
        await one(
          t.as<{ n: string }>(who, `select public.learner_picture_name($1) as n`, [learner])
        )
      ).toEqual({ n: name });
    expect(
      await t.as(PARENT, `select learner_id, picture_name from public.my_children_picture_names()`)
    ).toEqual([{ learner_id: learner, picture_name: name }]);
    expect(await t.as(STRANGER, `select * from public.my_children_picture_names()`)).toEqual([]);
    await expect(
      t.as(STRANGER, `select public.learner_picture_name($1)`, [learner])
    ).rejects.toThrow(/teacher, coach or parent/);
    await expect(
      t.as(PARENT, `select picture_name from public.learners where id = $1`, [learner])
    ).rejects.toThrow(/permission denied/);
  });

  it('a parent or teacher chooses the two pictures; the number stays unless that name is taken', async () => {
    const name = (await pictureOf(learner)) ?? '';
    const digits = name.slice(-4);
    // The random name can already be owl-frog (1 in 144): choosing the same name changes nothing
    // and writes no audit, so start from another pair with the same number.
    if (name.startsWith('owl-frog-')) {
      await su(`update public.learners set picture_name = $2 where id = $1`, [
        learner,
        `lion-zebra-${digits}`
      ]);
    }
    const chosen = await one(
      t.as<{ n: string }>(PARENT, `select public.set_picture_name($1, 'owl', 'frog') as n`, [
        learner
      ])
    );
    expect(chosen.n).toBe(`owl-frog-${digits}`);
    expect(await pictureOf(learner)).toBe(`owl-frog-${digits}`);
    const [audit] = await su<{ action: string; after: unknown }>(
      `select action, after from public.audit_log where target = $1`,
      [learner]
    );
    expect(audit).toEqual({
      action: 'learner.picture_name',
      after: { picture_name: `owl-frog-${digits}` }
    });
    // Another Junior learner choosing the same pictures with the same number gets a new number.
    const { id: other } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Sipho M', 0, 'rocket', 'en', '1.0', 'male') as id`,
        [enrol]
      )
    );
    await su(`update public.learners set picture_name = $2 where id = $1`, [
      other,
      `lion-dog-${digits}`
    ]);
    const second = await one(
      t.as<{ n: string }>(TEACHER, `select public.set_picture_name($1, 'owl', 'frog') as n`, [
        other
      ])
    );
    expect(second.n).toMatch(/^owl-frog-[0-9]{4}$/);
    expect(second.n).not.toBe(`owl-frog-${digits}`);
    await expect(
      t.as(PARENT, `select public.set_picture_name($1, 'owl', 'dragon')`, [learner])
    ).rejects.toThrow(/two of the pictures/);
    await expect(
      t.as(STRANGER, `select public.set_picture_name($1, 'owl', 'frog')`, [learner])
    ).rejects.toThrow(/teacher, coach or parent/);
  });

  it('the sign-in service finds the learner by picture name while they may sign in', async () => {
    const name = (await pictureOf(learner)) ?? '';
    expect(
      await t.service(`select nickname from public.learner_for_picture_sign_in($1)`, [
        ` ${name.toUpperCase()} `
      ])
    ).toEqual([{ nickname: 'Thandi R' }]);
    await expect(
      t.as(PARENT, `select * from public.learner_for_picture_sign_in($1)`, [name])
    ).rejects.toThrow(/permission denied/);
    await su(`update public.adults set locked_until = now() + interval '1 day'`);
    expect(await t.service(`select * from public.learner_for_picture_sign_in($1)`, [name])).toEqual(
      []
    );
  });
});
