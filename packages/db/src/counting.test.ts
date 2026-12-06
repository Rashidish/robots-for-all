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
    // No account id, time or address columns at all; the school only for formal prints (0098).
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'print_events' order by 1`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'copies',
      'day',
      'grades',
      'id',
      'item',
      'kind',
      'language',
      'organisation_id',
      'sheets',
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

describe('paper used, in sheets (migration 0098, paper use PU-1)', () => {
  const sheets = () =>
    t.owner<{
      item: string;
      kind: string;
      user_type: string | null;
      school: boolean;
      value: number;
    }>(
      `select item, kind, user_type, organisation_id is not null as school, value::int as value
         from public.stats_daily where measure = 'paper_sheets' order by item, kind`
    );

  it('adds sheets × copies to paper_sheets as each print arrives; wrong values count as 1', async () => {
    await t.anon(`select public.count_prints($1::jsonb, 'adult')`, [
      JSON.stringify([
        print('p1-crank-01', { sheets: 4 }),
        print('p1-crank-01', { sheets: 4 }),
        print('p1-crank-01', { kind: 'answer_sheet', sheets: 1, copies: 30 }),
        print('p1-gear-01', { sheets: 'many', copies: 900 })
      ])
    ]);
    expect(await sheets()).toEqual([
      { item: 'p1-crank-01', kind: 'answer_sheet', user_type: 'adult', school: false, value: 30 },
      { item: 'p1-crank-01', kind: 'handbook', user_type: 'adult', school: false, value: 8 },
      { item: 'p1-gear-01', kind: 'handbook', user_type: 'adult', school: false, value: 1 }
    ]);
    // The daily build still rolls the raw events into prints and deletes them; sheets stay.
    await t.service(`select public.build_stats()`);
    expect(await t.owner(`select count(*)::int as n from public.print_events`)).toEqual([{ n: 0 }]);
    expect((await sheets()).map((r) => r.value)).toEqual([30, 8, 1]);
  });

  it('counts formal prints for the school, only from its staff, never the person', async () => {
    const [cls] = await t.owner<{ id: string; org: string }>(
      `select id, organisation_id as org from public.classes limit 1`
    );
    const event = (kind: string, extra: Record<string, unknown> = {}) => ({
      item: 't1-practical',
      kind,
      language: 'en',
      grades: [4],
      ...extra
    });
    const send = (who: string, events: unknown[], org: string | null, klass: string | null) =>
      t.as<{ n: number }>(who, `select public.count_school_prints($1::jsonb, $2, $3) as n`, [
        JSON.stringify(events),
        org,
        klass
      ]);
    await expect(send(PARENT, [event('task_brief')], cls?.org ?? '', null)).rejects.toThrow(
      /school's staff/
    );
    await expect(send(PARENT, [event('teacher_file')], null, cls?.id ?? '')).rejects.toThrow(
      /school's staff/
    );
    expect(
      await send(
        TEACHER,
        [
          event('task_brief', { sheets: 2, copies: 28 }),
          event('task_staff', { sheets: 3 }),
          // Only formal kinds go this way; a handbook is counted anonymously.
          event('handbook', { sheets: 5 })
        ],
        cls?.org ?? '',
        null
      )
    ).toEqual([{ n: 2 }]);
    expect(
      await send(
        TEACHER,
        [{ ...event('teacher_file', { sheets: 12 }), item: 'teacher-file' }],
        null,
        cls?.id ?? ''
      )
    ).toEqual([{ n: 1 }]);
    expect(await sheets()).toEqual([
      { item: 't1-practical', kind: 'task_brief', user_type: 'adult', school: true, value: 56 },
      { item: 't1-practical', kind: 'task_staff', user_type: 'adult', school: true, value: 3 },
      { item: 'teacher-file', kind: 'teacher_file', user_type: 'adult', school: true, value: 12 }
    ]);
    // The school's province, quintile and area come with it, for the reports' splits.
    expect(
      await t.owner(
        `select count(*)::int as n from public.stats_daily s
           join public.organisations o on o.id = s.organisation_id
          where s.measure = 'paper_sheets' and s.province is not distinct from o.province
            and s.quintile is not distinct from o.quintile and s.area is not distinct from o.area::text`
      )
    ).toEqual([{ n: 3 }]);
  });
});
