// Impact reporting IR-2 (migration 0038; spec docs/specs/impact-reporting.md §4.2, §9): the
// anonymous print counter and "I taught this to N learners".
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;

const print = (item: string, extra: Record<string, unknown> = {}) => ({
  item,
  kind: 'handbook',
  language: 'en',
  grades: [3, 4],
  ...extra
});

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const [org] = await t.as<{ id: string }>(
    TEACHER,
    `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
  );
  await t.as(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en')`, [org?.id]);
});

describe('print counter (migration 0038)', () => {
  it('counts prints signed out, with no account, and skips bad events', async () => {
    const [kept] = await t.anon<{ n: number }>(`select public.count_prints($1::jsonb, $2) as n`, [
      JSON.stringify([
        print('p1-crank-01'),
        print('p1-crank-01', { kind: 'answer_sheet', grades: [] }),
        print('j-mission-01', { kind: 'mission_sheet', grades: [0] }),
        print('Bad Id'),
        print('p1-crank-01', { kind: 'poster' }),
        print('p1-crank-01', { grades: [13] })
      ]),
      'adult'
    ]);
    expect(kept?.n).toBe(3);
    const rows = await t.owner<Record<string, unknown>>(
      `select item, kind::text, grades, who, day = current_date as today from public.print_events order by id`
    );
    expect(rows).toEqual([
      { item: 'p1-crank-01', kind: 'handbook', grades: [3, 4], who: 'adult', today: true },
      { item: 'p1-crank-01', kind: 'answer_sheet', grades: [], who: 'adult', today: true },
      { item: 'j-mission-01', kind: 'mission_sheet', grades: [0], who: 'adult', today: true }
    ]);
    // No account id, time or address columns at all.
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'print_events' order by 1`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'day',
      'grades',
      'id',
      'item',
      'kind',
      'language',
      'who'
    ]);
  });

  it('keeps a queued day up to 2 days back, and nobody can read the events', async () => {
    await t.anon(`select public.count_prints($1::jsonb)`, [
      JSON.stringify([
        print('p1-crank-01', { day: new Date(Date.now() - 86400000).toISOString().slice(0, 10) }),
        print('p1-crank-01', { day: '2020-01-01' })
      ])
    ]);
    const [r] = await t.owner<{ back: number; who: string | null }>(
      `select min(current_date - day) as back, max(who) as who from public.print_events`
    );
    expect(r).toEqual({ back: 0, who: null });
    await expect(t.anon(`select * from public.print_events`)).rejects.toThrow(/permission/);
    await expect(t.as(TEACHER, `select * from public.print_events`)).rejects.toThrow(/permission/);
  });

  it('takes at most 20 at a time and stops at the per-minute limit', async () => {
    await expect(
      t.anon(`select public.count_prints($1::jsonb)`, [
        JSON.stringify(Array.from({ length: 21 }, () => print('p1-crank-01')))
      ])
    ).rejects.toThrow(/at most 20/);
    await t.owner(
      `insert into public.counter_minutes (minute, calls) values (date_trunc('minute', now()), 600)`
    );
    const [kept] = await t.anon<{ n: number }>(`select public.count_prints($1::jsonb) as n`, [
      JSON.stringify([print('p1-crank-01')])
    ]);
    expect(kept?.n).toBe(0);
  });
});

describe('I taught this (migration 0038)', () => {
  it('a signed-out teacher records an anonymous count with the class’s girls and boys', async () => {
    await t.anon(`select public.record_taught('p1-crank-01', 26, null, 4, 'Limpopo', 14, 12)`);
    const rows = await t.owner(
      `select lesson_id, learners, grade, province, girls, boys, adult_id, signed_in,
              taught_on = current_date as today from public.taught_counts`
    );
    expect(rows).toEqual([
      {
        lesson_id: 'p1-crank-01',
        learners: 26,
        grade: 4,
        province: 'Limpopo',
        girls: 14,
        boys: 12,
        adult_id: null,
        signed_in: false,
        today: true
      }
    ]);
    await expect(
      t.anon(`select public.record_taught('p1-crank-01', 10, null, null, null, 8, 8)`)
    ).rejects.toThrow();
    await expect(
      t.anon(`select public.record_taught('p1-crank-01', 10, current_date + 1)`)
    ).rejects.toThrow(/last year/);
  });

  it('a signed-in teacher records their own, without gender counts; a parent can’t', async () => {
    await t.as(TEACHER, `select public.record_taught('p1-crank-01', 30, null, 4, null, 15, 15)`);
    const mine = await t.as<{ learners: number }>(
      TEACHER,
      `select learners from public.my_taught('p1-crank-01')`
    );
    expect(mine).toEqual([{ learners: 30 }]);
    const [row] = await t.owner(`select girls, boys, signed_in from public.taught_counts`);
    expect(row).toEqual({ girls: null, boys: null, signed_in: true });
    await expect(t.as(PARENT, `select public.record_taught('p1-crank-01', 2)`)).rejects.toThrow(
      /teachers and coaches/
    );
    expect(await t.as(PARENT, `select * from public.my_taught('p1-crank-01')`)).toEqual([]);
    await expect(t.as(TEACHER, `select * from public.taught_counts`)).rejects.toThrow(/permission/);
  });
});
