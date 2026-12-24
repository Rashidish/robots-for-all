// Competitions CPT-6 (migration 0059; spec §4.5): anonymous view counts, competition measures in
// impact reporting with the minimum group size, the organiser's statistics page and the event cost.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ANALYST = '00000000-0000-4000-8000-000000000002';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const OTHER = '00000000-0000-4000-8000-000000000013';
let t: TestDb;
let comp: string;
let earlier: string;
let klass: string;
const learners: string[] = [];

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const newCompetition = async (name: string, opens: number) => {
  const { id } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, (select organisation_id from public.classes where id = $1),
         null, $2, 'Robot showcase.', 'robot_showcase'::public.competition_format, null,
         array['4-6'], $3::timestamptz, $4::timestamptz, 1, 3, 'own',
         'public'::public.competition_visibility) as id`,
      [klass, name, inDays(opens), inDays(opens + 30)]
    )
  );
  return id;
};
const stats = async (who: string) =>
  (
    await one(
      t.as<{ s: Record<string, Record<string, unknown>> }>(
        who,
        `select public.competition_statistics($1) as s`,
        [comp]
      )
    )
  ).s;

beforeEach(async () => {
  learners.length = 0;
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ANALYST]: 'analyst@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'reports')`, [ANALYST]);
  for (const u of [LEAD, TEACHER, OTHER]) await t.as(u, `select public.touch_adult()`);
  const { id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  );
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email',
       quintile = 2, area = 'township' where id = $1`,
    [school]
  );
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  earlier = await newCompetition('Last Term', -60);
  comp = await newCompetition('Show Day', -1);
  for (const c of [earlier, comp])
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [c]);
  // Twelve learners: ten girls and two boys, one team each.
  for (let i = 0; i < 12; i += 1) {
    const { id } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade, gender)
         values ($1, 'robot', 5, $2::public.gender) returning id`,
        [`Kid${String.fromCharCode(65 + i)}`, i < 10 ? 'female' : 'male']
      )
    );
    learners.push(id);
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      klass,
      id
    ]);
    await t.as(TEACHER, `select public.save_competition_team(null, $1, $2, $3, $4::uuid[])`, [
      comp,
      klass,
      `Team ${String.fromCharCode(65 + i)}`,
      `{${id}}`
    ]);
  }
  // One of them took part last term too (closed now, so the team goes in directly).
  const { id: old } = await one(
    t.owner<{ id: string }>(
      `insert into public.competition_teams (competition_id, class_id, name)
       values ($1, $2, 'Old Team') returning id`,
      [earlier, klass]
    )
  );
  await t.owner(
    `insert into public.competition_team_members (team_id, competition_id, learner_id)
     values ($1, $2, $3)`,
    [old, earlier, learners[0]]
  );
});

describe('competition statistics (§4.5)', () => {
  it('counts views anonymously, per page and day, never for drafts', async () => {
    expect(
      (
        await one(
          t.anon<{ ok: boolean }>(
            `select public.count_competition_view($1, 'leaderboard', false) as ok`,
            [comp]
          )
        )
      ).ok
    ).toBe(true);
    await t.anon(`select public.count_competition_view($1, 'leaderboard', false)`, [comp]);
    await t.anon(`select public.count_competition_view($1, 'results', true)`, [comp]);
    expect(
      (
        await one(
          t.anon<{ ok: boolean }>(
            `select public.count_competition_view($1, 'admin', false) as ok`,
            [comp]
          )
        )
      ).ok
    ).toBe(false);
    const draft = await newCompetition('Not Yet', 5);
    expect(
      (
        await one(
          t.anon<{ ok: boolean }>(
            `select public.count_competition_view($1, 'competition', false) as ok`,
            [draft]
          )
        )
      ).ok
    ).toBe(false);
    // Nobody reads the rows directly, and they hold no person.
    await expect(t.anon(`select * from public.competition_views`)).rejects.toThrow();
    const rows = await t.owner<Record<string, unknown>>(
      `select * from public.competition_views order by page`
    );
    expect(rows.map((r) => Object.keys(r).sort())[0]).toEqual([
      'competition_id',
      'day',
      'page',
      'signed_in',
      'views'
    ]);
    expect(rows.map((r) => [r.page, r.views])).toEqual([
      ['leaderboard', 2],
      ['results', 1]
    ]);
    const s = await stats(LEAD);
    expect(s.views).toMatchObject({ leaderboard: 2, results: 1, competition: 0, signed_in: 1 });
  });

  it('counts nothing new while view counts are switched off, keeping earlier ones (MOD-g4k)', async () => {
    await t.anon(`select public.count_competition_view($1, 'leaderboard', false)`, [comp]);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('competitions.view_counts', 'platform', false, 'Counting paused for testing')`
    );
    expect(
      (
        await one(
          t.anon<{ ok: boolean }>(
            `select public.count_competition_view($1, 'leaderboard', false) as ok`,
            [comp]
          )
        )
      ).ok
    ).toBe(false);
    await t.owner(`delete from public.module_sub_values where sub = 'competitions.view_counts'`);
    await t.anon(`select public.count_competition_view($1, 'leaderboard', false)`, [comp]);
    const rows = await t.owner<{ views: number }>(
      `select views from public.competition_views where competition_id = $1`,
      [comp]
    );
    expect(rows.map((r) => r.views)).toEqual([2]);
  });

  it('adds competition measures to impact reporting, small groups hidden', async () => {
    await t.anon(`select public.count_competition_view($1, 'competition', false)`, [comp]);
    await t.service(`select public.build_stats()`);
    await t.service(`select public.build_stats()`);
    const cells = (measure: string, splits: string[] = []) =>
      t.as<{ cell: Record<string, unknown>; value: number | null }>(
        ANALYST,
        `select cell, value::int as value from public.stats_cells($1, $2::date, $2::date, $3)`,
        [measure, today(), splits]
      );
    expect((await cells('competition_entrants')).map((c) => c.value)).toEqual([13]);
    // Two boys: hidden, and the girls with them (else the boys follow from the total).
    expect(await cells('competition_entrants', ['gender'])).toEqual(
      expect.arrayContaining([
        { cell: { gender: 'female' }, value: null },
        { cell: { gender: 'male' }, value: null }
      ])
    );
    expect(await cells('competition_entrants', ['grade'])).toEqual([
      { cell: { grade: 5 }, value: 13 }
    ]);
    expect((await cells('competition_teams')).map((c) => c.value)).toEqual([13]);
    // One returning entrant: below the minimum group size.
    expect((await cells('competition_returning')).map((c) => c.value)).toEqual([null]);
    expect(await cells('competition_views', ['kind'])).toEqual([
      { cell: { kind: 'competition' }, value: null }
    ]);
    // Counts carry the school, so a scope of schools can report them; never a learner.
    const rows = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.stats_daily
        where measure = 'competition_entrants' and organisation_id is null`
    );
    expect(rows[0]?.n).toBe(0);
  });

  it("shows the organiser their competition's statistics, people never named", async () => {
    await expect(stats(TEACHER)).rejects.toThrow(/only the organiser/);
    await expect(stats(OTHER)).rejects.toThrow(/only the organiser/);
    const s = await stats(LEAD);
    expect(s.participation).toMatchObject({
      learners: 12,
      teams: 12,
      classes: 1,
      schools: 1,
      teachers: 1,
      first_time: 11,
      returning: null
    });
    // Two boys hide the girls' count too (else it follows from the total).
    expect(s.who?.gender).toEqual({ female: null, male: null });
    expect(s.who?.area).toEqual({ township: 12 });
    expect(JSON.stringify(s)).not.toMatch(/Kid|lead@|teacher@|Sunrise/);
  });

  it('keeps the event cost the organiser enters, audited', async () => {
    await expect(
      t.as(TEACHER, `select public.set_competition_cost($1, 500)`, [comp])
    ).rejects.toThrow(/only the organiser/);
    await expect(t.as(LEAD, `select public.set_competition_cost($1, -1)`, [comp])).rejects.toThrow(
      /R0 to/
    );
    await t.as(LEAD, `select public.set_competition_cost($1, 1500)`, [comp]);
    expect((await stats(LEAD)).cost_zar).toBe(1500);
    const [audit] = await t.owner<{ after: unknown }>(
      `select after from public.audit_log where action = 'competitions.cost'`
    );
    expect(audit?.after).toEqual({ rand: 1500 });
  });
});
