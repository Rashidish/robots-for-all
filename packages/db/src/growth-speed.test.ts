// Growth engine GE-d (migration 0493): speed to value. Days from an organisation being set up to
// its first lesson (an answer sheet, a "taught on paper" mark or a signed-in taught count) and to
// the first impact report sent to it; nudges for our own team when one is late (never a message to
// the organisation); medians public only over 10 or more; and the growth view's counts.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const REPORTS = '00000000-0000-4000-8000-000000000003';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let org: string;
let cls: string;
let learner: string;

interface Row {
  id: string;
  name: string;
  first_lesson: string | null;
  first_report: string | null;
  days_to_lesson: number | null;
  days_to_report: number | null;
  lesson_nudge: boolean;
  report_nudge: boolean;
}
interface Speed {
  medians: {
    lesson: { organisations: number; median_days: number | null; public_ok: boolean };
    report: { organisations: number; median_days: number | null; public_ok: boolean };
  };
  organisations: Row[];
  nudges: { id: string; needs: string }[];
}

const first = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const speed = async (who = OWNER) =>
  (await first(t.as<{ r: Speed }>(who, `select public.ge_speed() r`))).r;
const mine = async () => {
  const row = (await speed()).organisations.find((o) => o.id === org);
  if (row === undefined) throw new Error('organisation not listed');
  return row;
};
const setUpDaysAgo = (days: number) =>
  t.owner(
    `update public.organisations set created_at = now() - make_interval(days => $2) where id = $1`,
    [org, days]
  );
const today = () => new Date().toISOString().slice(0, 10);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [REPORTS]: 'reports@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'reports')`, [REPORTS]);
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await first(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  ));
  ({ id: cls } = await first(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await first(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await first(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
});

describe('time to first lesson (GE-11, GE-12)', () => {
  it('an answer sheet ends the wait; until then our team sees a nudge, the school gets nothing', async () => {
    await setUpDaysAgo(3);
    let row = await mine();
    expect(row).toMatchObject({ first_lesson: null, days_to_lesson: null, lesson_nudge: true });
    expect((await speed()).nudges).toContainEqual(
      expect.objectContaining({ id: org, needs: 'lesson' })
    );
    // Nothing is sent to the organisation: no staff inbox line, no parent message.
    const inbox = await t.owner<{ n: number }>(
      `select count(*)::int n from public.staff_messages where organisation_id = $1`,
      [org]
    );
    expect(inbox[0]?.n).toBe(0);

    await t.owner(
      `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
         built_working, recorded_at)
       values ($1, $2, 'p1-crank-01', 'p1-crank-01-81feed', 9, array[true, true], true, now())`,
      ['a'.repeat(32), learner]
    );
    row = await mine();
    expect(row).toMatchObject({ first_lesson: today(), days_to_lesson: 3, lesson_nudge: false });
  });

  it('a sheet from before the learner joined the class does not count', async () => {
    await t.owner(
      `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
         built_working, recorded_at)
       values ($1, $2, 'p1-crank-01', 'p1-crank-01-81feed', 9, array[true], true,
         now() - interval '5 days')`,
      ['b'.repeat(32), learner]
    );
    expect((await mine()).first_lesson).toBeNull();
  });

  it('a signed-in taught count by its staff counts; an anonymous one cannot be tied to it', async () => {
    await t.owner(
      `insert into public.taught_counts (lesson_id, taught_on, learners, adult_id, signed_in)
       values ('p1-crank-01', current_date, 20, null, false)`
    );
    expect((await mine()).first_lesson).toBeNull();
    await t.owner(
      `insert into public.taught_counts (lesson_id, taught_on, learners, adult_id, signed_in)
       values ('p1-crank-01', current_date, 20, $1, true)`,
      [TEACHER]
    );
    expect((await mine()).first_lesson).toBe(today());
  });

  it('a "taught on paper" mark in one of its classes counts', async () => {
    await t.owner(
      `insert into public.taught_on_paper (class_id, learner_id, lesson_id, marked_by)
       values ($1, $2, 'p2-mcu-01', $3)`,
      [cls, learner, TEACHER]
    );
    expect((await mine()).first_lesson).toBe(today());
  });

  it('a person on our team marks a nudge helped, and it leaves the list', async () => {
    await setUpDaysAgo(3);
    await t.as(OWNER, `select public.ge_nudge_helped($1, 'lesson')`, [org]);
    const row = await mine();
    expect(row).toMatchObject({ lesson_nudge: false, first_lesson: null });
    expect((await speed()).nudges).toEqual([]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'growth.nudge_helped'`
    );
    expect(audit).toHaveLength(1);
  });
});

describe('time to first impact report (GE-11, GE-12)', () => {
  it('nudges after 30 days, ends when a report is recorded as sent', async () => {
    await setUpDaysAgo(40);
    expect(await mine()).toMatchObject({ report_nudge: true, first_report: null });
    await t.as(OWNER, `select public.ge_report_sent($1, 'by_hand', current_date)`, [org]);
    expect(await mine()).toMatchObject({
      report_nudge: false,
      first_report: today(),
      days_to_report: 40
    });
  });

  it('a day must be between the day it was set up and today', async () => {
    await setUpDaysAgo(2);
    await expect(
      t.as(OWNER, `select public.ge_report_sent($1, 'by_hand', current_date + 1)`, [org])
    ).rejects.toThrow(/between/);
    await expect(
      t.as(OWNER, `select public.ge_report_sent($1, 'by_hand', current_date - 10)`, [org])
    ).rejects.toThrow(/between/);
  });

  it('a printed report for a scope counts for each organisation in it, once a day', async () => {
    const [scope] = await t.owner<{ id: string }>(
      `insert into public.report_scopes (name, organisation_ids) values ('Sizwe', array[$1]::uuid[])
       returning id`,
      [org]
    );
    const n = async () =>
      (
        await first(
          t.as<{ n: number }>(REPORTS, `select public.ge_report_sent_scope($1, 'printed') n`, [
            scope?.id
          ])
        )
      ).n;
    expect(await n()).toBe(1);
    expect(await n()).toBe(0);
    expect((await mine()).first_report).toBe(today());
  });

  it('a foundation monthly report mail that went out counts', async () => {
    const [report] = await t.owner<{ id: string }>(
      `insert into public.foundation_monthly_reports (organisation_id, month, report)
       values ($1, date_trunc('month', now())::date, '{}'::jsonb) returning id`,
      [org]
    );
    await t.owner(
      `insert into public.foundation_report_mails (report_id, user_id, sent_at)
       values ($1, $2, now())`,
      [report?.id, TEACHER]
    );
    expect((await mine()).first_report).toBe(today());
  });
});

describe('medians, the growth view and who may see them (GE-11, GE-14)', () => {
  it('medians are public only over 10 or more organisations', async () => {
    await t.as(OWNER, `select public.ge_report_sent($1, 'by_hand', current_date)`, [org]);
    const { medians } = await speed();
    expect(medians.report).toMatchObject({ organisations: 1, median_days: 0, public_ok: false });
    const { r } = await first(
      t.as<{ r: Record<string, unknown> }>(REPORTS, `select public.ge_speed_public() r`)
    );
    expect(r).toEqual({ lesson_median_days: null, report_median_days: null });
  });

  it('families and event organisers are not measured', async () => {
    const kinds = (await speed()).organisations.map((o) => o.id);
    const others = await t.owner<{ id: string }>(
      `select id from public.organisations where kind::text in ('family', 'organiser')`
    );
    for (const o of others) expect(kinds).not.toContain(o.id);
  });

  it('the growth view counts pilots, calls, drafts, issues, AI spend, the measures and nudges', async () => {
    await setUpDaysAgo(3);
    const { r } = await first(
      t.as<{ r: Record<string, unknown> }>(OWNER, `select public.ge_growth_view() r`)
    );
    expect(Object.keys(r).sort()).toEqual(
      [
        'ai_spend',
        'drafts_waiting',
        'issues_sent',
        'nudges',
        'open_calls',
        'pilot_stages',
        'pilots',
        'speed'
      ].sort()
    );
    expect(r.nudges).toBe(1);
  });

  it('only our growth roles see the measures; the reports role may record a report', async () => {
    await expect(t.as(TEACHER, `select public.ge_speed()`)).rejects.toThrow(/role/);
    await expect(t.as(TEACHER, `select public.ge_growth_view()`)).rejects.toThrow(/role/);
    await expect(
      t.as(TEACHER, `select public.ge_report_sent($1, 'by_hand', current_date)`, [org])
    ).rejects.toThrow(/role/);
    await expect(t.as(TEACHER, `select public.ge_speed_public()`)).rejects.toThrow(/role/);
    await expect(t.as(REPORTS, `select public.ge_speed()`)).rejects.toThrow(/role/);
    await expect(
      t.as(REPORTS, `select public.ge_report_sent($1, 'by_hand', current_date)`, [org])
    ).resolves.toBeDefined();
  });
});
