// Competitions CPT-1 (migration 0047; spec CP-1 to CP-3, §3): organisers, set-up, invitations,
// who sees a competition, and moderation.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const MOD = '00000000-0000-4000-8000-000000000002';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const OTHER_LEAD = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let school: string;
let otherSchool: string;
let klass: string;
let otherClass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

async function org(lead: string, name: string, emis: string) {
  await t.as(lead, `select public.touch_adult()`);
  const { id } = await one(
    t.as<{ id: string }>(
      lead,
      `select public.register_organisation('school', $1, 'Gauteng', $2, null) as id`,
      [name, emis]
    )
  );
  return id;
}
const classIn = async (user: string, organisation: string, name: string) =>
  (
    await one(
      t.as<{ id: string }>(user, `select public.create_class($1, $2, '5-6', 'en') as id`, [
        organisation,
        name
      ])
    )
  ).id;

const save = (
  user: string,
  o: {
    id?: string | null;
    org?: string | null;
    cls?: string | null;
    name?: string;
    description?: string | null;
    entry?: string;
    visibility?: string;
    format?: string;
    world?: string | null;
  } = {}
) =>
  one(
    t.as<{ id: string }>(
      user,
      `select public.save_competition($1, $2, $3, $4, $5, $6::public.competition_format, $7,
         array['4-6'], $8::timestamptz, $9::timestamptz, 1, 3, $10,
         $11::public.competition_visibility) as id`,
      [
        o.id ?? null,
        o.org === undefined ? school : o.org,
        o.cls ?? null,
        o.name ?? 'Maze Cup',
        o.description ?? 'A maze race for Grade 5 and 6.',
        o.format ?? 'sim_challenge',
        o.world === undefined ? 'rhino-patrol' : o.world,
        inDays(-1),
        inDays(10),
        o.entry ?? 'own',
        o.visibility ?? 'entrants'
      ]
    )
  ).then((r) => r.id);

const visible = (user: string | null) =>
  (user
    ? t.as<{ name: string; state: string }>(
        user,
        `select name, state from public.competitions_list()`
      )
    : t.anon<{ name: string; state: string }>(`select name, state from public.competitions_list()`)
  ).then((rows) => rows.map((r) => r.name));

/** As a learner session (ADR-0013 claims). */
async function asLearner<T>(learner: string, sql: string): Promise<T[]> {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.owner(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.owner('set role authenticated');
  try {
    return await t.owner<T>(sql);
  } finally {
    await t.owner('reset role');
    await t.owner(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [MOD]: 'mod@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER_LEAD]: 'other@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MOD]);
  school = await org(LEAD, 'Sunrise Primary', '700111222');
  otherSchool = await org(OTHER_LEAD, 'Hilltop Primary', '700333444');
  for (const u of [TEACHER, STRANGER, PARENT]) await t.as(u, `select public.touch_adult()`);
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  klass = await classIn(TEACHER, school, 'Grade 5A');
  otherClass = await classIn(OTHER_LEAD, otherSchool, 'Grade 6B');
});

describe('organisers (spec §2)', () => {
  it('a lead teacher organises; a teacher needs the right, given once the school is verified', async () => {
    await save(LEAD);
    await expect(save(TEACHER)).rejects.toThrow(/can't organise/);
    await expect(
      t.as(LEAD, `select public.set_competition_organiser($1, $2, true)`, [school, TEACHER])
    ).rejects.toThrow(/verified/);
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email' where id = $1`,
      [school]
    );
    await expect(
      t.as(TEACHER, `select public.set_competition_organiser($1, $2, true)`, [school, TEACHER])
    ).rejects.toThrow(/lead teacher/);
    await expect(
      t.as(LEAD, `select public.set_competition_organiser($1, $2, true)`, [school, STRANGER])
    ).rejects.toThrow(/not staff/);
    await t.as(LEAD, `select public.set_competition_organiser($1, $2, true)`, [school, TEACHER]);
    await save(TEACHER);
    expect(
      await t.as(LEAD, `select * from public.competition_organisers_list($1) as u`, [school])
    ).toHaveLength(1);
  });

  it('any teacher organises for their own class, not someone else’s', async () => {
    await save(TEACHER, { org: null, cls: klass });
    await expect(save(TEACHER, { org: null, cls: otherClass })).rejects.toThrow(/don't teach/);
    await expect(save(PARENT, { org: null, cls: klass })).rejects.toThrow(/don't teach/);
  });

  it('only a verified school shows a competition to everyone', async () => {
    await expect(save(LEAD, { visibility: 'public' })).rejects.toThrow(/verified/);
    await expect(save(LEAD, { visibility: 'users' })).rejects.toThrow(/verified/);
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email' where id = $1`,
      [school]
    );
    await save(LEAD, { visibility: 'public' });
  });

  it('simulator formats need a world; real-robot ones none', async () => {
    await expect(save(LEAD, { world: null })).rejects.toThrow(/competitions_world/);
    await expect(save(LEAD, { format: 'robot_timed' })).rejects.toThrow(/competitions_world/);
    await save(LEAD, { format: 'robot_timed', world: null });
  });
});

describe('event templates (event builder EV-5, EV-6)', () => {
  const tpl = (id: string) =>
    t
      .owner<{ template_id: string | null; template_version: number | null }>(
        `select template_id, template_version from public.competitions where id = $1`,
        [id]
      )
      .then((r) => r[0]);

  it('links each competition to its format’s template and keeps the version', async () => {
    const sim = await save(LEAD, { name: 'Template Cup' });
    expect(await tpl(sim)).toEqual({ template_id: 'simulator-challenge', template_version: 1 });
    await t.owner(`update public.competitions set template_version = 2 where id = $1`, [sim]);
    expect((await tpl(sim))?.template_version).toBe(1);
    await save(LEAD, { id: sim, name: 'Template Cup', format: 'robot_match', world: null });
    expect(await tpl(sim)).toEqual({ template_id: 'robot-matches', template_version: 1 });
  });
});

describe('who sees a competition (spec §3)', () => {
  it('a draft only its organisers; open with "entrants" the organiser’s group; public everyone', async () => {
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email' where id = $1`,
      [school]
    );
    const id = await save(TEACHER, { org: null, cls: klass, name: 'Class Cup' });
    expect(await visible(TEACHER)).toEqual(['Class Cup']);
    expect(await visible(LEAD)).toEqual([]);
    await t.as(TEACHER, `select public.set_competition_status($1, 'open')`, [id]);
    expect(await visible(OTHER_LEAD)).toEqual([]);
    expect(await visible(null)).toEqual([]);

    await t.as(TEACHER, `select public.set_competition_status($1, 'draft')`, [id]);
    await save(TEACHER, { id, org: null, cls: klass, name: 'Class Cup', visibility: 'public' });
    await t.as(TEACHER, `select public.set_competition_status($1, 'open')`, [id]);
    expect(await visible(null)).toEqual(['Class Cup']);
    expect(await visible(OTHER_LEAD)).toEqual(['Class Cup']);
  });

  it('"our school" shows to its staff and its learners, not others', async () => {
    const id = await save(LEAD, { name: 'School Cup', visibility: 'organisation' });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [id]);
    expect(await visible(TEACHER)).toEqual(['School Cup']);
    expect(await visible(OTHER_LEAD)).toEqual([]);
    const { id: learner } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ('Zee', 'robot', 5) returning id`
      )
    );
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      klass,
      learner
    ]);
    expect(
      (
        await asLearner<{ name: string }>(learner, `select name from public.competitions_list()`)
      ).map((r) => r.name)
    ).toEqual(['School Cup']);
  });

  it('only a draft can be changed', async () => {
    const id = await save(LEAD);
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [id]);
    await expect(save(LEAD, { id, name: 'Renamed' })).rejects.toThrow(/only a draft/);
    await expect(
      t.as(TEACHER, `select public.set_competition_status($1, 'cancelled')`, [id])
    ).rejects.toThrow(/don't organise/);
  });
});

describe('invitations (CP-2)', () => {
  it('another school’s organiser accepts by code and can then see it', async () => {
    const id = await save(LEAD, { name: 'Invite Cup', entry: 'invited', visibility: 'invited' });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [id]);
    const { invite_code: code } = await one(
      t.as<{ invite_code: string }>(LEAD, `select invite_code from public.my_competitions()`)
    );
    expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$/);
    expect(await visible(OTHER_LEAD)).toEqual([]);
    expect(
      await t.as(OTHER_LEAD, `select name, organiser from public.competition_for_code($1)`, [
        code.toLowerCase()
      ])
    ).toEqual([{ name: 'Invite Cup', organiser: 'Sunrise Primary' }]);
    await expect(
      t.as(STRANGER, `select public.accept_competition_invitation($1, $2, null)`, [
        code,
        otherSchool
      ])
    ).rejects.toThrow(/can't accept/);
    await t.as(OTHER_LEAD, `select public.accept_competition_invitation($1, null, $2)`, [
      code,
      otherClass
    ]);
    expect(await visible(OTHER_LEAD)).toEqual(['Invite Cup']);
    const groups = await t.as<{ id: string; organisation: string; class: string }>(
      LEAD,
      `select * from public.competition_groups_list($1)`,
      [id]
    );
    expect(groups).toMatchObject([{ organisation: 'Hilltop Primary', class: 'Grade 6B' }]);
    await t.as(OTHER_LEAD, `select public.remove_competition_group($1)`, [groups[0]?.id]);
    expect(await visible(OTHER_LEAD)).toEqual([]);
  });

  it('a wrong or own-group code is refused', async () => {
    await save(LEAD, { entry: 'own' });
    const { invite_code: code } = await one(
      t.as<{ invite_code: string }>(LEAD, `select invite_code from public.my_competitions()`)
    );
    await expect(
      t.as(OTHER_LEAD, `select public.accept_competition_invitation($1, $2, null)`, [
        code,
        otherSchool
      ])
    ).rejects.toThrow(/not for an open invitation/);
  });
});

describe('moderation (CP-3)', () => {
  it('a blocked word holds it back for a moderator; hiding is audited', async () => {
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email' where id = $1`,
      [school]
    );
    const id = await save(LEAD, { name: 'Shit robots', visibility: 'public' });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [id]);
    expect(await visible(null)).toEqual([]);
    expect(await visible(LEAD)).toEqual(['Shit robots']);
    // "Kill" inside a word is fine; as a word it is checked.
    expect(
      (await t.owner<{ f: boolean }>(`select public.words_flagged('Skills day') as f`))[0]?.f
    ).toBe(false);

    await expect(
      t.as(LEAD, `select public.moderate_competition($1, 'clear', null)`, [id])
    ).rejects.toThrow(/moderator/);
    const queue = await t.as<{ name: string; needs_check: boolean }>(
      MOD,
      `select name, needs_check from public.competitions_to_moderate()`
    );
    expect(queue).toEqual([{ name: 'Shit robots', needs_check: true }]);
    await t.as(MOD, `select public.moderate_competition($1, 'clear', null)`, [id]);
    expect(await visible(null)).toEqual(['Shit robots']);
    await expect(
      t.as(MOD, `select public.moderate_competition($1, 'hide', '')`, [id])
    ).rejects.toThrow(/reason/);
    await t.as(MOD, `select public.moderate_competition($1, 'hide', 'Rude name')`, [id]);
    expect(await visible(null)).toEqual([]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'competitions.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(['competitions.clear', 'competitions.hide']);
  });

  it('moderators keep the blocked words', async () => {
    await t.as(MOD, `select public.set_blocked_word('Rubbish', true)`);
    expect(await t.as(MOD, `select * from public.blocked_word_list() as w`)).toContainEqual({
      w: 'rubbish'
    });
    await expect(t.as(LEAD, `select public.set_blocked_word('x', true)`)).rejects.toThrow(
      /moderator/
    );
  });
});
