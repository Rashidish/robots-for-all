// Parent engagement PE-f part 2 (migration 0068): one certificate code per parent badge, made only
// for a badge the parent holds, checked on /verify/ without a name.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const code = (badge: string) =>
  one(
    t.service<{ code: string; awarded_at: string }>(
      `select * from public.parent_badge_certificate_code($1, $2)`,
      [PARENT, badge]
    )
  );

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  await t.as(PARENT, `select public.enrol_child($1, 'Bee', 4, 'robot', 'en', '1.0', 'female')`, [
    enrol_token
  ]);
});

describe('parent badge certificates (PE-19)', () => {
  it('one code per badge the parent holds, checked without a name', async () => {
    await expect(code('home-builder')).rejects.toThrow(/not earned/);
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    const first = await code('home-builder');
    expect(first.code).toMatch(/^RFA-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{2}$/);
    expect((await code('home-builder')).code).toBe(first.code);
    const [shown] = await t.anon<Record<string, unknown>>(
      `select * from public.verify_certificate($1)`,
      [first.code]
    );
    expect(shown).toMatchObject({
      badge_id: 'home-builder',
      issued_by_label: 'Robots For All',
      valid: true
    });
    expect(JSON.stringify(shown)).not.toContain(PARENT);
  });

  it('only the certificate service asks', async () => {
    await expect(
      t.as(PARENT, `select * from public.parent_badge_certificate_code($1, 'home-builder')`, [
        PARENT
      ])
    ).rejects.toThrow();
  });
});
