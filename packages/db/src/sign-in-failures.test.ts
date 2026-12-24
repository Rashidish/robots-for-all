// Access and profile AP-c3b (migration 0413): failed learner sign-in tries are counted per hour,
// never who, as security.learner_sign_in_failures; a spike opens a back-office alert (warning at
// 100 in an hour, critical at 300), which owners can retune. Service role only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learner = '';

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const figure = async () =>
  Number(
    (
      await one(
        t.service<{ value: string }>(
          `select value from public.telemetry_db_figures()
            where metric = 'security.learner_sign_in_failures'`
        )
      )
    ).value
  );
const fail = (n: number, at?: string) =>
  t.service(
    `select public.count_learner_sign_in_failure(${at ? '$1::timestamptz' : 'now()'})
       from generate_series(1, ${n})`,
    at ? [at] : []
  );
const openAlert = async () =>
  (
    await t.owner<{ severity: string }>(
      `select severity from public.telemetry_alerts
        where metric = 'security.learner_sign_in_failures' and cleared_at is null`
    )
  )[0]?.severity ?? null;

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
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
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
});

describe('failed sign-in tries spike alert (AP-c3b)', () => {
  it('counts each wrong PIN, never a right one, and keeps no one', async () => {
    await t.service(`select public.record_pin_attempt($1, false)`, [learner]);
    await t.service(`select public.record_pin_attempt($1, false)`, [learner]);
    await t.service(`select public.record_pin_attempt($1, true)`, [learner]);
    expect(await figure()).toBe(2);
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'learner_sign_in_failures' order by 1`
    );
    expect(cols.map((c) => c.column_name)).toEqual(['failures', 'hour']);
  });

  it('a normal day raises nothing; a spike warns, then is critical, then clears', async () => {
    await fail(20);
    await t.service(`select public.telemetry_record_db()`);
    expect(await openAlert()).toBe(null);
    await fail(90);
    await t.service(`select public.telemetry_record_db()`);
    expect(await openAlert()).toBe('warning');
    await fail(200);
    await t.service(`select public.telemetry_record_db()`);
    expect(await openAlert()).toBe('critical');
    await t.owner(`delete from public.learner_sign_in_failures`);
    await t.service(`select public.telemetry_record_db()`);
    expect(await openAlert()).toBe(null);
  });

  it('the last hour includes part of the hour before; old counts go', async () => {
    await fail(5, '2025-01-01T08:10:00Z');
    expect(await t.owner(`select count(*)::int as n from public.learner_sign_in_failures`)).toEqual(
      [{ n: 1 }]
    );
    const at = async (when: string) =>
      Number(
        (
          await one(
            t.owner<{ v: string }>(
              `select public.learner_sign_in_failures_last_hour($1::timestamptz) as v`,
              [when]
            )
          )
        ).v
      );
    expect(await at('2025-01-01T08:30:00Z')).toBe(5);
    expect(await at('2025-01-01T09:30:00Z')).toBe(3); // half of the hour before, rounded
    expect(await at('2025-01-01T10:30:00Z')).toBe(0);
    await fail(1); // now: the 2025 hour is long past and goes
    expect(await t.owner(`select count(*)::int as n from public.learner_sign_in_failures`)).toEqual(
      [{ n: 1 }]
    );
  });

  it('is for the service only', async () => {
    await expect(t.as(PARENT, `select public.count_learner_sign_in_failure()`)).rejects.toThrow(
      /permission denied/
    );
    await expect(t.as(PARENT, `select * from public.learner_sign_in_failures`)).rejects.toThrow(
      /permission denied/
    );
  });
});
