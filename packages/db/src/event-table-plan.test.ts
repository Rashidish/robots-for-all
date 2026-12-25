// The table plan (migration 0440; event builder EV-91, EV-SF-e) and the judging-hall rule
// (migration 0441; EV-92, EV-SF-f): the organiser lays out halls, rows and tables, gives each
// project a category and so a project ID (ENG-012), places projects by hand or by category;
// judging times close a hall to all but learners and judges, and check-in there is refused.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const DESK = '00000000-0000-4000-8000-000000000013';
const FAN = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Table {
  id: string;
  row: string;
  number: number;
  width_cm: number;
  depth_cm: number;
}
interface Plan {
  on: boolean;
  can_edit: boolean;
  categories: { code: string; name: string; subs: string[] }[];
  halls: {
    id: string;
    name: string;
    rows: { label: string; tables: number }[];
    tables: Table[];
  }[];
  projects: {
    stand_id: string;
    name: string;
    category: string | null;
    code: string | null;
    table_id: string | null;
    table: { hall: string; row: string; number: number } | null;
  }[];
}
const plan = async (who: string | null) => {
  const sql = `select public.table_plan($1) as v`;
  const rows = who
    ? await t.as<{ v: Plan | null }>(who, sql, [comp])
    : await t.anon<{ v: Plan | null }>(sql, [comp]);
  return rows[0]?.v ?? null;
};
const halls = (items: unknown, who = LEAD) =>
  t.as(who, `select public.save_table_plan_halls($1, $2::jsonb)`, [comp, JSON.stringify(items)]);
const category = async (stand: string, cat: string | null, who = LEAD) =>
  (
    await one(
      t.as<{ v: string | null }>(who, `select public.set_project_category($1, $2) as v`, [
        stand,
        cat
      ])
    )
  ).v;
const place = (stand: string, table: string | null, who = LEAD) =>
  t.as(who, `select public.place_project($1, $2)`, [stand, table]);
const auto = async (who = LEAD) =>
  (await one(t.as<{ v: number }>(who, `select public.auto_place_projects($1) as v`, [comp]))).v;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [DESK]: 'desk@example.org',
    [FAN]: 'fan@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, DESK, FAN]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility, event_day)
       values ($1, 'Science Expo', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public', true) returning id`,
      [org]
    )
  ));
  await t.owner(
    `insert into public.competition_judges (competition_id, user_id, roles) values
       ($1, $2, array['judge']), ($1, $3, array['scorekeeper'])`,
    [comp, JUDGE, DESK]
  );
});

const stand = async (name: string) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify({ name })
      ])
    )
  ).id;

describe('the table plan (EV-91)', () => {
  it('only the organiser lays out halls, rows and tables, 150 × 80 cm by default', async () => {
    await expect(
      halls([{ name: 'Hall A', rows: [{ label: 'A', tables: 3 }] }], JUDGE)
    ).rejects.toThrow(/organiser/);
    await expect(halls([{ name: 'Hall A', rows: [] }])).rejects.toThrow(/1 to 26 rows/);
    await expect(halls([{ name: 'Hall A', rows: [{ label: '1', tables: 3 }] }])).rejects.toThrow(
      /one or two letters/
    );
    await expect(halls([{ name: 'Hall A', rows: [{ label: 'A', tables: 61 }] }])).rejects.toThrow(
      /1 to 60 tables/
    );
    await halls([
      {
        name: 'Main hall',
        rows: [
          { label: 'A', tables: 3 },
          { label: 'B', tables: 2, width_cm: 120, depth_cm: 60 }
        ]
      },
      { name: 'Library', rows: [{ label: 'A', tables: 1 }] }
    ]);
    const p = await plan(null);
    expect(p?.on).toBe(true);
    expect(p?.can_edit).toBe(false);
    expect(p?.halls.map((h) => h.name)).toEqual(['Main hall', 'Library']);
    expect(p?.halls[0]?.rows).toEqual([
      { label: 'A', tables: 3, width_cm: 150, depth_cm: 80 },
      { label: 'B', tables: 2, width_cm: 120, depth_cm: 60 }
    ]);
    expect(p?.halls[0]?.tables).toHaveLength(5);
    expect((await plan(LEAD))?.can_edit).toBe(true);
    const [audit] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'events.table_plan'`
    );
    expect(audit?.n).toBe(1);
  });

  it('gives project IDs by category and places projects by hand or by category', async () => {
    await halls([
      {
        name: 'Main hall',
        rows: [
          { label: 'A', tables: 2 },
          { label: 'B', tables: 2 }
        ]
      }
    ]);
    const car = await stand('Solar car');
    const pump = await stand('Water pump');
    const bee = await stand('Bee counter');
    const crane = await stand('Crane');
    await expect(category(car, 'eng1')).rejects.toThrow(/2 to 5 capital letters/);
    await expect(place(car, null)).rejects.toThrow(/category first/);
    expect(await category(car, 'eng')).toBe('ENG-001');
    expect(await category(pump, 'ENG')).toBe('ENG-002');
    expect(await category(bee, 'BIO')).toBe('BIO-001');
    expect(await category(car, 'ENG')).toBe('ENG-001');
    // Projects without a category show to the organiser only.
    expect((await plan(null))?.projects.map((x) => x.code)).toEqual([
      'BIO-001',
      'ENG-001',
      'ENG-002'
    ]);
    expect((await plan(LEAD))?.projects.map((x) => x.name)).toContain('Crane');
    expect(await category(crane, 'ENG')).toBe('ENG-003');

    const tables = (await plan(LEAD))?.halls[0]?.tables ?? [];
    const b2 = tables.find((x) => x.row === 'B' && x.number === 2)?.id ?? '';
    await place(crane, b2);
    await expect(place(pump, b2)).rejects.toThrow(/another project/);
    await expect(place(pump, b2, JUDGE)).rejects.toThrow(/organiser/);
    // The app places the rest by category, in project ID order, on the free tables.
    expect(await auto()).toBe(3);
    const where = Object.fromEntries(
      ((await plan(null))?.projects ?? []).map((x) => [
        x.code,
        x.table ? `${x.table.row}${x.table.number}` : null
      ])
    );
    expect(where).toEqual({ 'BIO-001': 'A1', 'ENG-001': 'A2', 'ENG-002': 'B1', 'ENG-003': 'B2' });
    // A smaller hall frees the tables it drops; their projects wait to be placed again.
    await halls([{ name: 'Main hall', rows: [{ label: 'A', tables: 2 }] }]);
    const left = (await plan(LEAD))?.projects.filter((x) => x.table_id === null).map((x) => x.code);
    expect(left).toEqual(['ENG-002', 'ENG-003']);
    expect(await auto()).toBe(0);
  });

  it("shows a team's own project tables to its members", async () => {
    await halls([{ name: 'Main hall', rows: [{ label: 'C', tables: 4 }] }]);
    const { id: team } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_teams (competition_id, name, walk_in)
         values ($1, 'Ants', true) returning id`,
        [comp]
      )
    );
    const car = await stand('Solar car');
    await t.owner(`update public.event_stands set team_id = $1 where id = $2`, [team, car]);
    await category(car, 'ENG');
    await auto();
    const { id: kid } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ('Ant-kid', 'robot', 5)
         returning id`
      )
    );
    await t.owner(
      `insert into public.competition_team_members (team_id, competition_id, learner_id)
       values ($1, $2, $3)`,
      [team, comp, kid]
    );
    const claims = JSON.stringify({
      role: 'authenticated',
      kind: 'learner',
      learner_id: kid,
      sv: 1
    });
    await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
    await t.db.exec('set role authenticated');
    let mine: { code: string; table: { hall: string; row: string; number: number } }[] = [];
    try {
      mine =
        (await t.db.query<{ v: typeof mine }>(`select public.my_project_tables($1) as v`, [comp]))
          .rows[0]?.v ?? [];
    } finally {
      await t.db.exec('reset role');
      await t.db.query(`select set_config('request.jwt.claims', '', false)`);
    }
    expect(mine.map((x) => [x.code, x.table.hall, x.table.row, x.table.number])).toEqual([
      ['ENG-001', 'Main hall', 'C', 1]
    ]);
    const fan = await one(
      t.as<{ v: unknown[] }>(FAN, `select public.my_project_tables($1) as v`, [comp])
    );
    expect(fan.v).toEqual([]);
  });

  it("offers the categories its template's table plan records (EV-SF-g2a)", async () => {
    expect((await plan(null))?.categories).toEqual([]);
    const cats = [
      { code: 'BIO', name: 'Biology', subs: ['Plants', 'Animals'] },
      { code: 'ENG', name: 'Engineering', subs: [] }
    ];
    await t.owner(
      `update public.event_templates set scoring = coalesce(scoring, '{}') || $1::jsonb
        where id = 'timed-run' and version = 1`,
      [JSON.stringify({ table_plan: { categories: cats } })]
    );
    await t.owner(
      `update public.competitions set template_id = 'timed-run', template_version = 1
        where id = $1`,
      [comp]
    );
    expect((await plan(null))?.categories).toEqual(cats);
    expect((await plan(LEAD))?.categories).toEqual(cats);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_table_plan' and kind = 'club'`
    );
    expect((await plan(LEAD))?.categories).toEqual([]);
  });

  it('is off with its module off', async () => {
    await halls([{ name: 'Main hall', rows: [{ label: 'A', tables: 2 }] }]);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_table_plan' and kind = 'club'`
    );
    await expect(halls([{ name: 'Main hall', rows: [{ label: 'A', tables: 2 }] }])).rejects.toThrow(
      /switched off/
    );
    const off = await plan(LEAD);
    expect(off?.on).toBe(false);
    expect(off?.halls).toEqual([]);
  });
});

describe('the judging-hall rule (EV-92)', () => {
  const hour = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
  const passOf = async (kind: 'staff' | 'ticket', user: string) =>
    (
      await one(
        t.owner<{ id: string }>(
          `insert into public.event_passes (competition_id, kind, user_id) values ($1, $2, $3)
           returning id`,
          [comp, kind, user]
        )
      )
    ).id;
  const code = async (pass: string) =>
    (
      await one(
        t.owner<{ c: string }>(
          `select 'rfa-pass:' || p.id || '.p.' || public.pass_mac(p.secret, p.id || '.p') as c
             from public.event_passes p where p.id = $1`,
          [pass]
        )
      )
    ).c;
  const scan = async (hall: string | null, passes: string[]) =>
    (
      await one(
        t.as<{ v: { ok: boolean; reason?: string }[] }>(
          LEAD,
          `select public.hall_scans($1, $2, $3::jsonb) as v`,
          [
            comp,
            hall,
            JSON.stringify(
              await Promise.all(
                passes.map(async (p) => ({ code: await code(p), at: new Date().toISOString() }))
              )
            )
          ]
        )
      )
    ).v;

  it('closes a hall to all but learners and judges, and the desk refuses the rest', async () => {
    await halls([
      { name: 'Main hall', rows: [{ label: 'A', tables: 2 }] },
      { name: 'Library', rows: [{ label: 'A', tables: 1 }] }
    ]);
    const [main, library] = ((await plan(LEAD))?.halls ?? []).map((h) => h.id);
    await expect(
      t.as(JUDGE, `select public.save_hall_closures($1, $2::jsonb)`, [comp, '[]'])
    ).rejects.toThrow(/organiser/);
    await expect(
      t.as(LEAD, `select public.save_hall_closures($1, $2::jsonb)`, [
        comp,
        JSON.stringify([{ hall: main, starts_at: hour(1), ends_at: hour(0) }])
      ])
    ).rejects.toThrow(/ends after it starts/);
    await t.as(LEAD, `select public.save_hall_closures($1, $2::jsonb)`, [
      comp,
      JSON.stringify([{ hall: main, starts_at: hour(-1), ends_at: hour(1) }])
    ]);
    const times = await one(
      t.anon<{ v: { hall_name: string }[] }>(`select public.hall_closures($1) as v`, [comp])
    );
    expect(times.v.map((x) => x.hall_name)).toEqual(['Main hall']);

    const visitor = await passOf('ticket', FAN);
    const judge = await passOf('staff', JUDGE);
    const volunteer = await passOf('staff', DESK);
    const results = await scan(main ?? null, [visitor, judge, volunteer]);
    expect(results.map((r) => r.ok)).toEqual([false, true, false]);
    expect(results[0]?.reason).toBe('hall_closed');
    // Another hall, or the door, is open.
    expect((await scan(library ?? null, [visitor])).map((r) => r.ok)).toEqual([true]);
    // A refused scan is not stored.
    const [stored] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.event_pass_scans where pass_id = $1`,
      [volunteer]
    );
    expect(stored?.n).toBe(0);

    // The visitor's pass shows the hall closed.
    const shown = await one(
      t.as<{ v: { pass: string; closed: { hall_name: string }[] }[] }>(
        FAN,
        `select public.my_pass_halls() as v`
      )
    );
    expect(shown.v.map((x) => x.closed.map((c) => c.hall_name))).toEqual([['Main hall']]);
    const judges = await one(t.as<{ v: unknown[] }>(JUDGE, `select public.my_pass_halls() as v`));
    expect(judges.v).toEqual([]);
  });

  it('closes every hall, the door desk included, and self check-in while any is closed', async () => {
    await t.as(LEAD, `select public.save_hall_closures($1, $2::jsonb)`, [
      comp,
      JSON.stringify([{ hall: null, starts_at: hour(-1), ends_at: hour(1) }])
    ]);
    const visitor = await passOf('ticket', FAN);
    expect((await scan(null, [visitor]))[0]?.reason).toBe('hall_closed');
    await expect(
      t.owner(
        `insert into public.event_pass_scans (pass_id, competition_id, day, at, direction, method)
         values ($1, $2, current_date, now(), 'in', 'self')`,
        [visitor, comp]
      )
    ).rejects.toThrow(/learners and judges only/);
    // Out of the judging time the hall is open again.
    await t.as(LEAD, `select public.save_hall_closures($1, $2::jsonb)`, [
      comp,
      JSON.stringify([{ hall: null, starts_at: hour(1), ends_at: hour(2) }])
    ]);
    expect((await scan(null, [visitor]))[0]?.ok).toBe(true);
  });

  it('is off with its module off', async () => {
    await t.as(LEAD, `select public.save_hall_closures($1, $2::jsonb)`, [
      comp,
      JSON.stringify([{ hall: null, starts_at: hour(-1), ends_at: hour(1) }])
    ]);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_hall_rule' and kind = 'club'`
    );
    await expect(
      t.as(LEAD, `select public.save_hall_closures($1, $2::jsonb)`, [comp, '[]'])
    ).rejects.toThrow(/switched off/);
    const visitor = await passOf('ticket', FAN);
    expect((await scan(null, [visitor]))[0]?.ok).toBe(true);
    const off = await one(t.anon<{ v: unknown }>(`select public.hall_closures($1) as v`, [comp]));
    expect(off.v).toBeNull();
  });
});
