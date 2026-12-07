// Event builder EV-c part 3 (migration 0105, EV-30; owner rule 2026-12-06: nobody runs an event
// or takes part until verified and their consent is received): event organiser organisations,
// templates published to organisers, and guest teams approved only once their consents are in.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ORG_LEAD = '00000000-0000-4000-8000-000000000021';
const MANAGER = '00000000-0000-4000-8000-000000000022';
const VERIFIER = '00000000-0000-4000-8000-000000000023';
const COACH = '00000000-0000-4000-8000-000000000024';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('guest_teams', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('guest_teams', true)`);
};
const registerOrganiser = () =>
  one(
    t.as<{ id: string }>(
      ORG_LEAD,
      `select public.register_organisation('organiser', 'Gauteng Robotics League', 'Gauteng',
         null, 'NPO-123-456', true) as id`
    )
  ).then((r) => r.id);
const saveEvent = (org: string, format = 'robot_timed') =>
  one(
    t.as<{ id: string }>(
      ORG_LEAD,
      `select public.save_competition(null, $1, null, 'League Day', 'A league event.',
         $2::public.competition_format, null, array['4-6'], now() - interval '1 day',
         now() + interval '10 days', 1, 3, 'open', 'entrants') as id`,
      [org, format]
    )
  ).then((r) => r.id);
const template = (id: string) =>
  one(
    t.owner<{ template_id: string; template_version: number }>(
      `select template_id, template_version from public.competitions where id = $1`,
      [id]
    )
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ORG_LEAD]: 'league@example.org',
    [MANAGER]: 'manager@example.org',
    [VERIFIER]: 'verifier@example.org',
    [COACH]: 'coach@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [ORG_LEAD, COACH]) await t.as(u, `select public.touch_adult()`);
});

describe('event organisers (EV-30, migration 0105)', () => {
  it('register only behind the legal switch, never hold classes, run events once verified', async () => {
    await expect(registerOrganiser()).rejects.toThrow(/waiting for the lawyer/);
    await switchOn();
    const org = await registerOrganiser();
    await expect(
      t.as(ORG_LEAD, `select public.create_class($1, 'Team A', '4-6', 'en')`, [org])
    ).rejects.toThrow(/doesn't hold classes/);
    await expect(saveEvent(org)).rejects.toThrow(/once Robots For All has verified it/);
    await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
    const event = await saveEvent(org);
    expect(await template(event)).toEqual({ template_id: 'timed-run', template_version: 1 });
  });

  it('run events only from templates published to organisers, of the event’s format', async () => {
    await switchOn();
    const org = await registerOrganiser();
    await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
    const event = await saveEvent(org);
    const choose = (id: string, v: number) =>
      t.as(ORG_LEAD, `select public.set_competition_template($1, $2, $3)`, [event, id, v]);
    await expect(choose('league-run', 1)).rejects.toThrow(/isn't published/);
    await expect(
      t.as(ORG_LEAD, `select public.record_event_template('league-run', 1, 'robot_timed', true)`)
    ).rejects.toThrow(/competition managers/);
    await t.as(
      MANAGER,
      `select public.record_event_template('league-run', 1, 'robot_timed', true)`
    );
    await t.as(
      MANAGER,
      `select public.record_event_template('league-show', 2, 'robot_showcase', true)`
    );
    await expect(
      t.as(MANAGER, `select public.record_event_template('league-run', 1, 'robot_match', true)`)
    ).rejects.toThrow(/another format/);
    await expect(choose('league-show', 2)).rejects.toThrow(/isn't published/);
    await choose('league-run', 1);
    expect(await template(event)).toEqual({ template_id: 'league-run', template_version: 1 });
    // A draft's other changes keep the template; opening it keeps it even once withdrawn (EV-5).
    await t.as(
      MANAGER,
      `select public.record_event_template('league-run', 1, 'robot_timed', false)`
    );
    await t.as(ORG_LEAD, `select public.set_competition_status($1, 'open')`, [event]);
    expect(await template(event)).toEqual({ template_id: 'league-run', template_version: 1 });
    await expect(choose('timed-run', 1)).rejects.toThrow(/only a draft/);
    // Every built-in format is there for everyone.
    const builtIn = await t.as<{ id: string }>(
      ORG_LEAD,
      `select id from public.event_templates where version = 1 and id not like 'league-%' order by id`
    );
    expect(builtIn.map((r) => r.id)).toEqual([
      'mission-day',
      'robot-matches',
      'season-skills-run',
      'showcase',
      'simulator-challenge',
      'surprise-maze-day',
      'timed-run'
    ]);
  });

  it('approve a guest team only once its consents are in; without list approval, automatically', async () => {
    await switchOn();
    const org = await registerOrganiser();
    await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
    const event = await saveEvent(org);
    const { code } = await one(
      t.as<{ code: string }>(ORG_LEAD, `select public.set_event_settings($1, $2, 2027) as code`, [
        event,
        JSON.stringify({
          registration: {
            platform_teams: false,
            guest_teams: true,
            team_min: 1,
            team_max: 4,
            fields: ['team_name', 'birth_year', 'coach_name', 'coach_email'],
            coach_min_age: 18,
            deadline_days: 0,
            max_teams: 10,
            approval: false
          },
          consents: { kinds: ['take_part'], wording_version: 1, parent_for_children: true }
        })
      ])
    );
    await t.as(ORG_LEAD, `select public.set_competition_status($1, 'open')`, [event]);
    const { id: team } = await one(
      t.service<{ id: string }>(
        `select public.register_guest_team(gen_random_uuid(), $1, $2, $3, $4, $5, 1) as id`,
        [
          COACH,
          code,
          JSON.stringify({ name: 'Volt' }),
          JSON.stringify([
            { birth_year: 2014, gender: 'female' },
            { birth_year: 2008, gender: 'male' }
          ]),
          Buffer.from('sealed:coach')
        ]
      )
    );
    const status = () =>
      one(
        t.owner<{ status: string }>(`select status from public.guest_teams where id = $1`, [team])
      );
    expect(await status()).toEqual({ status: 'waiting' });
    await expect(
      t.as(ORG_LEAD, `select public.decide_guest_team($1, 'approved', null)`, [team])
    ).rejects.toThrow(/consents are recorded/);
    const members = await t.as<{ id: string; child: boolean }>(
      COACH,
      `select id, child from public.guest_team_members($1) order by seat`,
      [team]
    );
    expect(members.map((m) => m.child)).toEqual([true, false]);
    const [first, second] = members;
    if (!first || !second) throw new Error('members');
    await t.as(COACH, `select public.record_guest_consent($1, 'take_part', 'parent')`, [first.id]);
    expect(await status()).toEqual({ status: 'waiting' });
    await t.as(COACH, `select public.record_guest_consent($1, 'take_part', 'participant')`, [
      second.id
    ]);
    expect(await status()).toEqual({ status: 'approved' });
  });
});
