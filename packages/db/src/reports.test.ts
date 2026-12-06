// Impact reporting IR-4 (migration 0040; spec §6): scopes, filters, the minimum group size
// setting, saved reports, and running costs, all for the reports role or owners.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ANALYST = '00000000-0000-4000-8000-000000000002';
const OWNER = '00000000-0000-4000-8000-000000000003';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const TEACHER2 = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
const orgs: string[] = [];

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const today = () => new Date().toISOString().slice(0, 10);

const school = async (teacher: string, name: string, emis: string, province: string, n: number) => {
  await t.as(teacher, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      teacher,
      `select public.register_organisation('school', $1, $2, $3, null) as id`,
      [name, province, emis]
    )
  );
  orgs.push(org);
  const { id: cls } = await one(
    t.as<{ id: string }>(teacher, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  );
  const { enrol_token: token } = await one(
    t.as<{ enrol_token: string }>(teacher, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  for (let i = 0; i < n; i++)
    await t.as(PARENT, `select public.enrol_child($1, $2, 5, 'robot', 'en', '1.1', 'female')`, [
      token,
      `${name.slice(0, 3)} ${String.fromCharCode(65 + i)}`
    ]);
};
const cells = (user: string, splits: string[], filters: object = {}, scope: string | null = null) =>
  t.as<{ cell: Record<string, unknown>; value: number | null }>(
    user,
    `select cell, value::int as value from public.stats_cells('learners_enrolled', $1::date, $1::date, $2, $3::jsonb, $4)`,
    [today(), splits, JSON.stringify(filters), scope]
  );

beforeEach(async () => {
  orgs.length = 0;
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ANALYST]: 'analyst@example.org',
    [OWNER]: 'owner@example.org',
    [TEACHER]: 'teacher@example.org',
    [TEACHER2]: 'teacher2@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'reports')`, [ANALYST]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(PARENT, `select public.touch_adult()`);
  await school(TEACHER, 'Sizwe Primary', '500123456', 'Limpopo', 12);
  await school(TEACHER2, 'Lerato Primary', '500123457', 'Gauteng', 11);
  await t.service(`select public.build_stats()`);
});

describe('report builder (migration 0040)', () => {
  it('filters and scopes, with at most two splits', async () => {
    expect(await cells(ANALYST, ['province'])).toEqual([
      { cell: { province: 'Gauteng' }, value: 11 },
      { cell: { province: 'Limpopo' }, value: 12 }
    ]);
    expect(await cells(ANALYST, [], { province: 'Limpopo' })).toEqual([{ cell: {}, value: 12 }]);
    const { id: scope } = await one(
      t.as<{ id: string }>(ANALYST, `select public.save_report_scope(null, 'Funder A', $1) as id`, [
        [orgs[1]]
      ])
    );
    expect(await cells(ANALYST, [], {}, scope)).toEqual([{ cell: {}, value: 11 }]);
    // A scope of one school can't be split by gender or age band.
    await expect(cells(ANALYST, ['gender'], {}, scope)).rejects.toThrow(/too narrow/);
    await expect(cells(ANALYST, ['grade', 'gender', 'province'])).rejects.toThrow(/two splits/);
    await expect(cells(ANALYST, [], { learner_id: 'x' })).rejects.toThrow(/not a filter/);
  });

  it('the minimum group size can be raised by an owner, never below 10', async () => {
    await expect(t.as(ANALYST, `select public.set_report_min_group(12)`)).rejects.toThrow(/owner/);
    await expect(t.as(OWNER, `select public.set_report_min_group(9)`)).rejects.toThrow(/below 10/);
    await t.as(OWNER, `select public.set_report_min_group(12)`);
    expect(await cells(ANALYST, ['province'])).toEqual([
      { cell: { province: 'Gauteng' }, value: null },
      { cell: { province: 'Limpopo' }, value: null }
    ]);
  });

  it('saves and re-runs reports; only its owner or an owner deletes one', async () => {
    const spec = { measures: ['learners_enrolled'], splits: ['province'], period: 'month' };
    const { id } = await one(
      t.as<{ id: string }>(
        ANALYST,
        `select public.save_report(null, 'Funder monthly', 'funder', $1) as id`,
        [JSON.stringify(spec)]
      )
    );
    expect(
      await t.as(OWNER, `select name, audience, spec from public.saved_report_list()`)
    ).toEqual([{ name: 'Funder monthly', audience: 'funder', spec }]);
    await expect(t.as(TEACHER, `select * from public.saved_report_list()`)).rejects.toThrow(
      /reports role/
    );
    await t.as(OWNER, `select public.delete_report($1)`, [id]);
    expect(await t.as(ANALYST, `select * from public.saved_report_list()`)).toEqual([]);
  });

  it('owners enter running costs; reports read them; nobody reads the tables', async () => {
    await expect(
      t.as(ANALYST, `select public.set_running_cost('2026-11-01', 1200, 0, null)`)
    ).rejects.toThrow(/owner/);
    await t.as(OWNER, `select public.set_running_cost('2026-11-15', 1200.5, 1, 'Hosting and SMS')`);
    expect(
      await t.as(
        ANALYST,
        `select month::text, cost_zar::float as cost, safety_incidents from public.running_cost_list('2026-01-01', '2026-12-31')`
      )
    ).toEqual([{ month: '2026-11-01', cost: 1200.5, safety_incidents: 1 }]);
    for (const table of ['running_costs', 'saved_reports', 'report_scopes', 'stats_daily'])
      await expect(t.as(ANALYST, `select * from public.${table}`)).rejects.toThrow(/permission/);
    expect(
      (await t.as<{ name: string }>(ANALYST, `select name from public.report_organisations()`)).map(
        (r) => r.name
      )
    ).toEqual(['Lerato Primary', 'Sizwe Primary']);
  });
});

describe('paper and online (migration 0100, paper use PU-3)', () => {
  const cell = (
    measure: string,
    kind: string,
    value: number,
    org: string | null = null,
    item: string | null = null
  ) =>
    t.owner(
      `insert into public.stats_daily (day, measure, kind, organisation_id, value, item)
       values (current_date, $1, $2, $3, $4, $5)`,
      [measure, kind, org, value, item]
    );

  it('lets only owners set the factors, each with a source; anyone signed in reads them', async () => {
    const set = (who: string, factor: string, value: number, source: string) =>
      t.as(who, `select public.set_paper_factor($1, $2, $3, '2026-12-01')`, [
        factor,
        value,
        source
      ]);
    await expect(set(ANALYST, 'sheets_per_tree', 8000, 'A published study')).rejects.toThrow(
      /only an owner/
    );
    await expect(set(OWNER, 'sheets_per_tree', 8000, 'tiny')).rejects.toThrow(/check/);
    await expect(set(OWNER, 'double_sided_share', 1.5, 'Our own print survey')).rejects.toThrow(
      /check/
    );
    await expect(set(OWNER, 'trees_saved', 1, 'A published study')).rejects.toThrow(/check/);
    await set(OWNER, 'sheets_per_tree', 8000, 'A published study');
    await set(OWNER, 'sheets_per_tree', 8333, 'A newer published study');
    expect(await t.as(TEACHER, `select * from public.paper_factor_list()`)).toEqual([
      {
        factor: 'sheets_per_tree',
        value: 8333,
        source: 'A newer published study',
        as_of: expect.anything()
      }
    ]);
    await expect(t.anon(`select * from public.paper_factor_list()`)).rejects.toThrow(/permission/);
    await t.as(OWNER, `select public.clear_paper_factor('sheets_per_tree')`);
    expect(await t.as(TEACHER, `select * from public.paper_factor_list()`)).toEqual([]);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'reports.paper_factor%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'reports.paper_factor',
      'reports.paper_factor',
      'reports.paper_factor_clear'
    ]);
  });

  it('sums pages and work by kind for reports, hiding small work counts', async () => {
    await cell('paper_sheets', 'handbook', 40);
    await cell('paper_sheets', 'handbook', 2, null, 'p1-gear-01');
    await cell('work_on_paper', 'formal_task', 12);
    await cell('work_on_screen', 'formal_task', 3);
    const rows = await t.as(
      ANALYST,
      `select * from public.paper_summary(current_date - 7, current_date)`
    );
    expect(rows).toEqual([
      { kind: 'formal_task', sheets: null, on_paper: 12, on_screen: null },
      { kind: 'handbook', sheets: 42, on_paper: null, on_screen: null }
    ]);
    await expect(
      t.as(PARENT, `select * from public.paper_summary(current_date - 7, current_date)`)
    ).rejects.toThrow(/reports role/);
  });

  it('shows a school its own paper, to its SMT only', async () => {
    const [sizwe, lerato] = orgs as [string, string];
    await t.as(TEACHER, `select public.add_staff($1, $2, 'principal')`, [sizwe, TEACHER2]);
    await cell('paper_sheets', 'task_brief', 56, sizwe);
    await cell('work_on_paper', 'formal_task', 2, sizwe);
    await cell('paper_sheets', 'task_brief', 99, lerato);
    await expect(
      t.as(TEACHER, `select * from public.school_paper($1, current_date - 7)`, [sizwe])
    ).rejects.toThrow(/SMT/);
    expect(
      await t.as(TEACHER2, `select * from public.school_paper($1, current_date - 7)`, [sizwe])
    ).toEqual([
      { kind: 'formal_task', sheets: null, on_paper: 2, on_screen: null },
      { kind: 'task_brief', sheets: 56, on_paper: null, on_screen: null }
    ]);
  });
});
