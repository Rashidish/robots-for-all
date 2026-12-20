// The exhibition block (migration 0296; event builder EV-58, EV-k3a): stands and the rubric by the
// organiser only, judges' scores within each criterion's points, one people's choice vote per
// checked-in pass (never for your own team's stand), and results shown once published.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const SAM = '00000000-0000-4000-8000-000000000021';
const TEACHER = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Stand {
  id: string;
  name: string;
  team: string | null;
  mark: number | null;
  judges: number | null;
  votes: number | null;
  my_scores: Record<string, number> | null;
}
interface Exhibition {
  can_edit: boolean;
  can_judge: boolean;
  voting_open: boolean;
  published: boolean;
  criteria: { id: string; name: string; max_points: number }[];
  stands: Stand[];
}
const show = async (who: string | null) => {
  const sql = `select public.exhibition($1) as v`;
  const rows = who
    ? await t.as<{ v: Exhibition | null }>(who, sql, [comp])
    : await t.anon<{ v: Exhibition | null }>(sql, [comp]);
  return rows[0]?.v ?? null;
};
const stand = async (p: Record<string, unknown>, who = LEAD) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
const criterion = async (name: string, max: number) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_stand_criterion($1, null, $2, $3) as id`, [
        comp,
        name,
        max
      ])
    )
  ).id;
const score = (who: string, s: string, scores: Record<string, number>) =>
  t.as(who, `select public.score_stand($1, $2::jsonb)`, [s, JSON.stringify(scores)]);
const vote = (who: string, s: string, pass: string) =>
  t.as(who, `select public.vote_stand($1, $2)`, [s, pass]);
/** A pass of the given kind, optionally checked in at the door. */
const pass = async (
  kind: 'ticket' | 'staff' | 'team',
  who: string | null,
  team: string | null,
  checkedIn = true
) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.event_passes (competition_id, kind, user_id, team_id)
       values ($1, $2, $3, $4) returning id`,
      [comp, kind, who, team]
    )
  );
  if (checkedIn)
    await t.owner(
      `insert into public.event_pass_scans (pass_id, competition_id, day, at, direction, method)
       values ($1, $2, current_date, now(), 'in', 'scan')`,
      [id, comp]
    );
  return id;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [SAM]: 'sam@example.org',
    [TEACHER]: 'teacher@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, SAM, TEACHER, STRANGER])
    await t.as(u, `select public.touch_adult()`);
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
       values ($1, 'Robot Expo', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    comp,
    JUDGE
  ]);
});

describe('the exhibition (EV-58)', () => {
  it('stands and a rubric from the organiser; judges score; results once published', async () => {
    await expect(stand({ name: 'Solar car' }, STRANGER)).rejects.toThrow(/organiser/);
    const car = await stand({ name: 'Solar car', place: 'Stand 1', about: 'It runs on sunlight.' });
    const arm = await stand({ name: 'Robot arm', place: 'Stand 2' });
    await expect(stand({ name: 'solar CAR' })).rejects.toThrow(/already/);
    const idea = await criterion('The idea', 10);
    const build = await criterion('How well it is built', 5);
    await expect(criterion('Too many points', 21)).rejects.toThrow(/1 to 20/);

    // Judges only, within each criterion's points.
    await expect(score(STRANGER, car, { [idea]: 5 })).rejects.toThrow(/judges/);
    await expect(score(JUDGE, car, { [idea]: 11 })).rejects.toThrow(/0 to its/);
    await score(JUDGE, car, { [idea]: 8, [build]: 4 });
    await score(LEAD, car, { [idea]: 6, [build]: 5 });
    await score(JUDGE, arm, { [idea]: 5 });
    expect((await show(JUDGE))?.stands.find((s) => s.id === car)?.my_scores).toEqual({
      [idea]: 8,
      [build]: 4
    });
    // A judge's points can't be cut below by changing the criterion.
    await expect(
      t.as(LEAD, `select public.save_stand_criterion($1, $2, 'The idea', 7)`, [comp, idea])
    ).rejects.toThrow(/more points/);

    // Before publishing, only the organiser sees the marks.
    const open = await show(null);
    expect(open?.stands.map((s) => [s.name, s.mark])).toEqual([
      ['Solar car', null],
      ['Robot arm', null]
    ]);
    const lead = await show(LEAD);
    expect(lead?.stands.find((s) => s.id === car)).toMatchObject({ mark: 11.5, judges: 2 });

    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    const pub = await show(null);
    expect(pub?.published).toBe(true);
    expect(pub?.stands.find((s) => s.id === arm)).toMatchObject({ mark: 5, judges: 1, votes: 0 });
    // Published scores are fixed until the organiser takes them back.
    await expect(score(JUDGE, arm, { [idea]: 6 })).rejects.toThrow(/published/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'events.stand_results'`
    );
    expect(audit).toHaveLength(1);
    const listed = await one(
      t.anon<{ ids: string[] }>(`select public.events_with_exhibition() as ids`)
    );
    expect(listed.ids).toEqual([comp]);
  });

  it("one people's choice vote per checked-in pass, never for your own team's stand", async () => {
    const { id: klass } = await one(
      t.owner<{ id: string }>(
        `insert into public.classes (organisation_id, name, grade_band, class_code, enrol_token)
         values ($1, 'Grade 6A', '5-6', 'BCDFGH', repeat('a', 32)) returning id`,
        [org]
      )
    );
    await t.owner(`insert into public.class_staff (class_id, user_id) values ($1, $2)`, [
      klass,
      TEACHER
    ]);
    const { id: team } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_teams (competition_id, class_id, name)
         values ($1, $2, 'Rhino Rangers') returning id`,
        [comp, klass]
      )
    );
    const ours = await stand({ name: 'Rhino tracker', team });
    const theirs = await stand({ name: 'Water pump' });
    const ticket = await pass('ticket', SAM, null);
    const home = await pass('ticket', SAM, null, false);
    const teamPass = await pass('team', null, team);

    await expect(vote(SAM, theirs, ticket)).rejects.toThrow(/isn't open/);
    await t.as(LEAD, `select public.set_peoples_choice($1, true)`, [comp]);
    expect((await show(null))?.voting_open).toBe(true);

    await expect(vote(SAM, theirs, home)).rejects.toThrow(/checked in/);
    await expect(vote(STRANGER, theirs, ticket)).rejects.toThrow(/checked in/);
    await vote(SAM, ours, ticket);
    await vote(SAM, theirs, ticket); // moves the one vote
    await expect(vote(TEACHER, ours, teamPass)).rejects.toThrow(/own stand/);
    await vote(TEACHER, theirs, teamPass);

    const mine = await one(
      t.as<{ v: { pass: string; label: string; stand: string | null }[] }>(
        SAM,
        `select public.my_stand_votes($1) as v`,
        [comp]
      )
    );
    expect(mine.v).toEqual([expect.objectContaining({ pass: ticket, stand: theirs })]);
    const counts = await t.owner<{ stand_id: string; votes: number }>(
      `select stand_id, votes from public.stand_results($1)`,
      [comp]
    );
    expect(Object.fromEntries(counts.map((c) => [c.stand_id, c.votes]))).toEqual({
      [ours]: 0,
      [theirs]: 2
    });

    // Publishing closes the vote.
    await t.as(LEAD, `select public.publish_stand_results($1, true)`, [comp]);
    await expect(vote(SAM, ours, ticket)).rejects.toThrow(/isn't open/);
  });

  it('is hidden with its module off', async () => {
    await stand({ name: 'Solar car' });
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_exhibition' and kind = 'club'`
    );
    await expect(stand({ name: 'Robot arm' })).rejects.toThrow(/switched off/);
    expect((await show(null))?.stands).toEqual([]);
  });
});
