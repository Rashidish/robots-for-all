// The post-event impact report block (migration 0299; event builder EV-58, EV-k3d): figures from
// the event's records (people counted only in groups of the minimum size), the organiser's story,
// and a published copy, frozen when published, for anyone who can see the event.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let comp: string;
let team: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
type Figures = Record<string, number | null>;
interface Report {
  on: boolean;
  figures: Figures | null;
  story: string | null;
  published: Figures | null;
}
const report = async (who: string) =>
  (await t.as<{ v: Report | null }>(who, `select public.event_impact($1) as v`, [comp]))[0]?.v ??
  null;
const pub = async () =>
  (
    await t.anon<{ v: { story: string | null; figures: Figures } | null }>(
      `select public.event_impact_public($1) as v`,
      [comp]
    )
  )[0]?.v ?? null;
/** Adds learners of the given genders to the team. */
const learners = async (genders: string[]) => {
  for (const [i, g] of genders.entries()) {
    const { id } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade, gender)
         values ($1, 'robot', 6, $2) returning id`,
        [`Kid ${i} ${g}`, g]
      )
    );
    await t.owner(
      `insert into public.competition_team_members (team_id, competition_id, learner_id)
       values ($1, $2, $3)`,
      [team, comp, id]
    );
  }
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  ));
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Robot Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    comp,
    JUDGE
  ]);
  const { id: klass } = await one(
    t.owner<{ id: string }>(
      `insert into public.classes (organisation_id, name, grade_band, class_code, enrol_token)
       values ($1, 'Grade 6A', '5-6', 'BCDFGH', repeat('a', 32)) returning id`,
      [org]
    )
  );
  ({ id: team } = await one(
    t.owner<{ id: string }>(
      `insert into public.competition_teams (competition_id, class_id, name)
       values ($1, $2, 'Rhino Rangers') returning id`,
      [comp, klass]
    )
  ));
});

describe('the post-event impact report (EV-58)', () => {
  it('counts the event, withholding small groups of people', async () => {
    await learners(['female', 'female', 'male']);
    expect(await report(STRANGER)).toBeNull();
    const small = (await report(LEAD))?.figures;
    expect(small).toMatchObject({
      teams: 1,
      teams_arrived: 1,
      participants: null,
      female: null,
      male: null,
      schools: 1,
      staff: 1,
      min_group: 10
    });

    await learners([...Array<string>(9).fill('female'), ...Array<string>(10).fill('male')]);
    const { id: shift } = await one(
      t.owner<{ id: string }>(
        `insert into public.event_shifts (competition_id, name, starts_at, ends_at, needed)
         values ($1, 'Door', now(), now() + interval '90 minutes', 2) returning id`,
        [comp]
      )
    );
    await t.owner(
      `insert into public.event_shift_people (shift_id, competition_id, user_id) values ($1, $2, $3)`,
      [shift, comp, JUDGE]
    );
    const big = (await report(LEAD))?.figures;
    expect(big).toMatchObject({ participants: 22, female: 11, male: 11, shift_hours: 1.5 });
  });

  it('the organiser writes a story and publishes a frozen copy; anyone can then see it', async () => {
    await expect(
      t.as(STRANGER, `select public.save_impact_story($1, 'Hi there')`, [comp])
    ).rejects.toThrow(/organiser/);
    await t.as(LEAD, `select public.save_impact_story($1, $2)`, [
      comp,
      'Forty learners built robots from cardboard.'
    ]);
    expect(await pub()).toBeNull();
    const none = await one(t.anon<{ ids: string[] }>(`select public.events_with_impact() as ids`));
    expect(none.ids).toEqual([]);

    await t.as(LEAD, `select public.publish_event_impact($1, true)`, [comp]);
    const shown = await pub();
    expect(shown?.story).toBe('Forty learners built robots from cardboard.');
    expect(shown?.figures.teams).toBe(1);
    // Frozen: a team added later doesn't change the published figures, only today's.
    await t.owner(
      `insert into public.competition_teams (competition_id, class_id, name)
       select competition_id, class_id, 'Late Team' from public.competition_teams where id = $1`,
      [team]
    );
    expect((await pub())?.figures.teams).toBe(1);
    expect((await report(LEAD))?.figures?.teams).toBe(2);
    const listed = await one(
      t.anon<{ ids: string[] }>(`select public.events_with_impact() as ids`)
    );
    expect(listed.ids).toEqual([comp]);

    await t.as(LEAD, `select public.publish_event_impact($1, false)`, [comp]);
    expect(await pub()).toBeNull();
    const audit = await t.owner(
      `select 1 from public.audit_log where action = 'events.impact_report'`
    );
    expect(audit).toHaveLength(2);

    await t.owner(`update public.module_switches set is_on = false where module = 'event_impact'`);
    await expect(
      t.as(LEAD, `select public.publish_event_impact($1, true)`, [comp])
    ).rejects.toThrow(/switched off/);
    expect((await report(LEAD))?.figures).toBeNull();
  });
});
