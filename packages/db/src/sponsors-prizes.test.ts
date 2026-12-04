// Competitions CPT-7 part 1 (migration 0057; spec §4.6, CP-32, CP-33, CP-35): sponsors kept by
// competition managers against the rule list, named on official competitions only; prizes listed
// by the organiser per place or award, handed over through the winners' school or club.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const MANAGER = '00000000-0000-4000-8000-000000000013';
const OUTSIDER = '00000000-0000-4000-8000-000000000014';
const LOGO = 'data:image/png;base64,iVBORw0KGgo=';
let t: TestDb;
let school: string;
let klass: string;
let comp: string;
const learners: Record<string, string> = {};

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const sponsor = (who: string, name: string, rules = true, logo: string | null = LOGO) =>
  t.as<{ id: string }>(
    who,
    `select public.save_sponsor(null, $1, 'Proud to back young builders', 'https://example.org/',
       $2, $3) as id`,
    [name, logo, rules]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [MANAGER]: 'manager@example.org',
    [OUTSIDER]: 'outsider@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  for (const u of [LEAD, TEACHER, MANAGER, OUTSIDER]) await t.as(u, `select public.touch_adult()`);
  ({ id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  ));
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email'
      where id = $1`,
    [school]
  );
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Show Day', 'Robot showcase.',
         'robot_showcase'::public.competition_format, null, array['4-6'], $2::timestamptz,
         $3::timestamptz, 1, 3, 'own', 'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  for (const name of ['Ant', 'Bee']) {
    learners[name] = (
      await one(
        t.owner<{ id: string }>(
          `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
          [`${name}-kid`]
        )
      )
    ).id;
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      klass,
      learners[name]
    ]);
  }
});

describe('sponsors (CP-32, CP-35)', () => {
  it('managers keep sponsors against the rules; official competitions only', async () => {
    await expect(sponsor(LEAD, 'Acme Tools')).rejects.toThrow(/competition manager/);
    await expect(sponsor(MANAGER, 'Acme Tools', false)).rejects.toThrow(/sponsor rules/);
    await expect(sponsor(MANAGER, 'Shit Beer')).rejects.toThrow(/isn't allowed/);
    await expect(
      sponsor(MANAGER, 'Acme Tools', true, 'https://cdn.example/logo.png')
    ).rejects.toThrow();
    const { id } = await one(sponsor(MANAGER, 'Acme Tools'));
    await expect(
      t.as(MANAGER, `select public.set_competition_sponsor($1, $2)`, [comp, id])
    ).rejects.toThrow(/only official/);
    await t.owner(`update public.competitions set official = true where id = $1`, [comp]);
    await t.as(MANAGER, `select public.set_competition_sponsor($1, $2)`, [comp, id]);
    expect(await t.anon(`select name, link from public.competition_sponsor($1)`, [comp])).toEqual([
      { name: 'Acme Tools', link: 'https://example.org/' }
    ]);
    await t.as(MANAGER, `select public.retire_sponsor($1, true, 'Contract ended')`, [id]);
    expect(await t.anon(`select * from public.competition_sponsor($1)`, [comp])).toHaveLength(0);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'competitions.sponsor%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'competitions.sponsor',
      'competitions.sponsor_set',
      'competitions.sponsor_retired'
    ]);
  });
});

describe('prizes (CP-33)', () => {
  it('the organiser lists prizes; the winners’ teacher confirms the hand-over', async () => {
    await expect(
      t.as(
        TEACHER,
        `select public.save_prize(null, $1, 1, null, 'A robot kit', 'under_100', 'Sunrise PTA')`,
        [comp]
      )
    ).rejects.toThrow(/don't organise/);
    const { id: prize } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_prize(null, $1, 1, null, 'A robot kit', '100_to_500', 'Sunrise PTA')
           as id`,
        [comp]
      )
    );
    // Before results: the prize shows, with no winner.
    const before = await t.anon<{ what: string; winner: string | null }>(
      `select what, winner from public.prizes_for($1)`,
      [comp]
    );
    expect(before).toEqual([{ what: 'A robot kit', winner: null }]);
    // Results: Ant's team is 1st.
    for (const l of [learners.Ant, learners.Bee])
      await t.owner(
        `insert into public.competition_awards (competition_id, learner_id, place, bracket, team_name)
         values ($1, $2, $3, '4-6', $4)`,
        [comp, l, l === learners.Ant ? 1 : null, l === learners.Ant ? 'Bolts' : 'Nuts']
      );
    await t.owner(`update public.competitions set results_confirmed_at = now() where id = $1`, [
      comp
    ]);
    const rows = await t.as<{ winner: string; mine: boolean; handed_over_at: string | null }>(
      TEACHER,
      `select winner, mine, handed_over_at from public.prizes_for($1)`,
      [comp]
    );
    expect(rows).toEqual([{ winner: 'Bolts', mine: true, handed_over_at: null }]);
    await expect(
      t.as(OUTSIDER, `select public.confirm_prize_handover($1, '4-6', 'Bolts')`, [prize])
    ).rejects.toThrow(/only their teacher/);
    await expect(
      t.as(TEACHER, `select public.confirm_prize_handover($1, '4-6', 'Nuts')`, [prize])
    ).rejects.toThrow(/didn't win/);
    await t.as(TEACHER, `select public.confirm_prize_handover($1, '4-6', 'Bolts')`, [prize]);
    const [done] = await t.anon<{ handed_over_at: string | null; mine: boolean }>(
      `select handed_over_at, mine from public.prizes_for($1)`,
      [comp]
    );
    expect(done?.handed_over_at).not.toBeNull();
    expect(done?.mine).toBe(false);
    await expect(
      t.as(
        LEAD,
        `select public.save_prize(null, $1, 2, null, 'Stickers', 'under_100', 'Sunrise PTA')`,
        [comp]
      )
    ).rejects.toThrow(/reopen them first/);
    await expect(t.as(LEAD, `select public.remove_prize($1)`, [prize])).rejects.toThrow(
      /handed over/
    );
  });
});

describe('sponsor report (CP-34)', () => {
  it('counts only, small groups hidden, after results, for managers', async () => {
    const { id } = await one(sponsor(MANAGER, 'Acme Tools'));
    await t.owner(`update public.competitions set official = true where id = $1`, [comp]);
    await t.as(MANAGER, `select public.set_competition_sponsor($1, $2)`, [comp, id]);
    await expect(t.as(MANAGER, `select * from public.sponsor_report($1)`, [comp])).rejects.toThrow(
      /results are confirmed/
    );
    // Twelve entrants from one school in Gauteng (two from beforeEach, ten more).
    for (let i = 0; i < 10; i++) {
      const { id: l } = await one(
        t.owner<{ id: string }>(
          `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
          [`Kid-${i}`]
        )
      );
      await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
        klass,
        l
      ]);
    }
    await t.owner(
      `insert into public.competition_awards (competition_id, learner_id, bracket)
       select $1, cl.learner_id, '4-6' from public.class_learners cl where cl.class_id = $2`,
      [comp, klass]
    );
    await t.owner(`update public.competitions set results_confirmed_at = now() where id = $1`, [
      comp
    ]);
    await expect(t.as(LEAD, `select * from public.sponsor_report($1)`, [comp])).rejects.toThrow(
      /competition manager/
    );
    const r = await one(
      t.as<{
        sponsor: string;
        entrants: number | null;
        schools: number | null;
        no_fee: number | null;
        provinces: Record<string, number | null>;
      }>(
        MANAGER,
        `select sponsor, entrants::int, schools::int, no_fee::int, provinces
           from public.sponsor_report($1)`,
        [comp]
      )
    );
    expect(r).toEqual({
      sponsor: 'Acme Tools',
      entrants: 12,
      schools: null,
      no_fee: null,
      provinces: { Gauteng: 12 }
    });
    expect(JSON.stringify(r)).not.toMatch(/Sunrise|Ant-kid/);
  });
});
