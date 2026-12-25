// The class badge wall switch (migration 0205; badge wall spec BW-11): the class's teachers and
// coaches or the organisation's admin switch it off or on; parents and strangers cannot. The badge
// wall's sub-switches and badge posters in paper use (migration 0206, BW-7, BW-11).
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

describe('badge wall sub-switches and posters (migration 0206)', () => {
  it('registers the badge wall sub-switches under certificates', async () => {
    const rows = await t.owner<{ id: string; feature: string }>(
      `select id, feature from public.module_subs where module = 'certificates' order by id`
    );
    expect(rows).toEqual([
      { id: 'certificates.badge_wall', feature: 'badge_wall' },
      // The certificate check page (MOD-g4f, migration 0263).
      { id: 'certificates.check_page', feature: 'cert_check' },
      { id: 'certificates.class_wall', feature: 'class_wall' },
      // Names on certificates (MOD-g4ad, migration 0452).
      { id: 'certificates.names', feature: 'cert_names' },
      { id: 'certificates.posters', feature: 'posters' }
    ]);
  });

  it('counts a printed class poster in paper use, anonymously', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await t.anon(`select public.count_prints($1::jsonb, 'adult')`, [
      JSON.stringify([
        {
          item: 'class-badge-wall',
          kind: 'badge_poster',
          language: 'en',
          grades: [],
          day,
          sheets: 2
        }
      ])
    ]);
    const [row] = await t.owner<{ value: number }>(
      `select value::int as value from public.stats_daily
        where measure = 'paper_sheets' and kind = 'badge_poster' and item = 'class-badge-wall'`
    );
    expect(row?.value).toBe(2);
  });
});
