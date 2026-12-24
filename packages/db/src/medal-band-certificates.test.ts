// Medal bands on certificates (migration 0417; event builder EV-87, EV-88, EV-SF-b3): a learner's
// competition certificate carries their team's project band from its final mark, once the
// exhibition's results are published; the code keeps the band that was printed.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let comp: string;
let klass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = async (p: Promise<{ id: string }[]>) => (await one(p)).id;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, PARENT]) await t.as(u, `select public.touch_adult()`);
  const org = await id(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  klass = await id(
    t.as<{ id: string }>(LEAD, `select public.create_class($1, 'Club A', '5-6', 'en') as id`, [org])
  );
  comp = await id(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Science Expo', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  );
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    comp,
    JUDGE
  ]);
});

/** A learner with a parent's record consent, in a team with a stand. Returns their award. */
async function entrant(nickname: string, stand: string, extra: Record<string, unknown> = {}) {
  const learner = await id(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
      [nickname]
    )
  );
  await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
    learner,
    PARENT
  ]);
  await t.owner(
    `insert into public.consents (learner_id, user_id, control, class_id, notice_version)
     values ($1, $2, 'record', null, '1')`,
    [learner, PARENT]
  );
  const team = await id(
    t.owner<{ id: string }>(
      `insert into public.competition_teams (competition_id, class_id, name)
       values ($1, $2, $3) returning id`,
      [comp, klass, `Team ${nickname}`]
    )
  );
  await t.owner(
    `insert into public.competition_team_members (team_id, competition_id, learner_id)
     values ($1, $2, $3)`,
    [team, comp, learner]
  );
  const s = await id(
    t.as<{ id: string }>(LEAD, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
      comp,
      JSON.stringify({ name: stand, team, ...extra })
    ])
  );
  const award = await id(
    t.owner<{ id: string }>(
      `insert into public.competition_awards (competition_id, learner_id, place, bracket, team_name)
       values ($1, $2, null, '4-6', $3) returning id`,
      [comp, learner, `Team ${nickname}`]
    )
  );
  return { stand: s, award };
}
const criterion = (name: string) =>
  id(
    t.as<{ id: string }>(LEAD, `select public.save_stand_criterion($1, null, $2, 10) as id`, [
      comp,
      name
    ])
  );
const score = (s: string, scores: Record<string, number>) =>
  t.as(JUDGE, `select public.score_stand($1, $2::jsonb)`, [s, JSON.stringify(scores)]);
const bandOf = async (award: string) =>
  (await one(t.service<{ b: string | null }>(`select public.award_medal_band($1) as b`, [award])))
    .b;
const certFor = async (award: string) =>
  one(
    t.service<{ medal_band: string | null; code: string | null }>(
      `select medal_band, code from public.competition_certificates_for($1, $2)`,
      [PARENT, award]
    )
  );

describe('medal bands on certificates (EV-SF-b3)', () => {
  it('a project’s band reaches its learners’ certificates once results are published', async () => {
    const car = await entrant('Zee', 'Solar car');
    const kite = await entrant('Amo', 'Kite');
    const idea = await criterion('The idea');
    const build = await criterion('How well it is built');
    await score(car.stand, { [idea]: 9, [build]: 8 }); // 85%
    await score(kite.stand, { [idea]: 4, [build]: 4 }); // 40%
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, true)`, [
      comp,
      JSON.stringify([
        { kind: 'gold', min: 80 },
        { kind: 'silver', min: 70 }
      ])
    ]);
    await t.owner(`update public.competitions set results_confirmed_at = now() where id = $1`, [
      comp
    ]);

    // Not before the exhibition's results are published.
    expect(await bandOf(car.award)).toBeNull();
    expect((await certFor(car.award)).medal_band).toBeNull();

    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    expect(await bandOf(car.award)).toBe('gold');
    expect(await bandOf(kite.award)).toBeNull();
    expect((await certFor(car.award)).medal_band).toBe('gold');
    const kids = await t.as<{ competition: string; medal_band: string | null }>(
      PARENT,
      `select competition, medal_band from public.my_children_competition_awards()
        order by medal_band nulls last`
    );
    expect(kids.map((k) => k.medal_band)).toEqual(['gold', null]);

    // The code keeps the band that was printed; never the mark, and no names.
    const { code } = await one(
      t.service<{ code: string }>(
        `select public.issue_competition_code($1, 'Robot Club') as code`,
        [car.award]
      )
    );
    const v = await one(
      t.anon<{ medal_band: string | null; valid: boolean }>(
        `select * from public.verify_certificate($1)`,
        [code]
      )
    );
    expect(v).toMatchObject({ medal_band: 'gold', valid: true });
    expect(JSON.stringify(v)).not.toMatch(/Zee|85|17/);
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, false)`, [
      comp,
      JSON.stringify([{ kind: 'gold', min: 90 }])
    ]);
    expect(await bandOf(car.award)).toBeNull();
    expect(await certFor(car.award)).toMatchObject({ code, medal_band: 'gold' });
  });

  it('follows the head judge’s moderated mark with the project rubric', async () => {
    const car = await entrant('Zee', 'Solar car');
    const idea = await criterion('The idea');
    await score(car.stand, { [idea]: 9 }); // 90%
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, false)`, [
      comp,
      JSON.stringify([
        { kind: 'gold', min: 80 },
        { kind: 'bronze', min: 60 }
      ])
    ]);
    await t.as(LEAD, `select public.set_rubric_mode($1, 'moderated')`, [comp]);
    await t.as(LEAD, `select public.moderate_stand($1, 65)`, [car.stand]);
    await t.owner(`update public.competitions set results_confirmed_at = now() where id = $1`, [
      comp
    ]);
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    expect(await bandOf(car.award)).toBe('bronze');
  });

  it('carries no band with its module off, and none on a special award', async () => {
    const car = await entrant('Zee', 'Solar car');
    const idea = await criterion('The idea');
    await score(car.stand, { [idea]: 9 });
    await t.as(LEAD, `select public.save_medal_bands($1, $2::jsonb, false)`, [
      comp,
      JSON.stringify([{ kind: 'gold', min: 80 }])
    ]);
    await t.owner(`update public.competitions set results_confirmed_at = now() where id = $1`, [
      comp
    ]);
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    await t.owner(`update public.competition_awards set award_kind = 'design' where id = $1`, [
      car.award
    ]);
    expect((await certFor(car.award)).medal_band).toBeNull();
    await t.owner(`update public.competition_awards set award_kind = null where id = $1`, [
      car.award
    ]);
    expect((await certFor(car.award)).medal_band).toBe('gold');
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_medal_bands' and kind = 'club'`
    );
    expect(await bandOf(car.award)).toBeNull();
  });
});
