// Competitions CPT-5 (migration 0051; spec §4.4, CP-11 to CP-13): confirming results, awards for
// every entrant (places in each bracket), appeals, and competition certificates checkable on
// /verify/ without a name.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const MANAGER = '00000000-0000-4000-8000-000000000003';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let school: string;
let klass: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [MANAGER]: 'manager@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  for (const u of [LEAD, TEACHER, STRANGER, PARENT]) await t.as(u, `select public.touch_adult()`);
  ({ id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  ));
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
});

async function learnerIn(nickname: string, consent = true) {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
      [nickname]
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    klass,
    id
  ]);
  await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
    id,
    PARENT
  ]);
  if (consent)
    await t.owner(
      `insert into public.consents (learner_id, user_id, control, class_id, notice_version)
       values ($1, $2, 'record', null, '1'), ($1, $2, 'class', $3, '1')`,
      [id, PARENT, klass]
    );
  return id;
}

describe('results, certificates and appeals (CP-11 to CP-13)', () => {
  let comp: string;
  let bolts: string;
  let nuts: string;
  let zee: string;
  let amo: string;
  let ben: string;
  beforeEach(async () => {
    ({ id: comp } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_competition(null, $1, null, 'Robot Race', 'A line race.',
           'robot_timed'::public.competition_format, null, array['4-6'], $2::timestamptz,
           $3::timestamptz, 1, 3, 'own', 'entrants'::public.competition_visibility) as id`,
        [school, inDays(-2), inDays(10)]
      )
    ));
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    zee = await learnerIn('Zee');
    amo = await learnerIn('Amo');
    ben = await learnerIn('Ben', false);
    const team = (name: string, members: string[]) =>
      one(
        t.as<{ id: string }>(
          TEACHER,
          `select public.save_competition_team(null, $1, $2, $3, $4::uuid[]) as id`,
          [comp, klass, name, `{${members.join(',')}}`]
        )
      ).then((r) => r.id);
    bolts = await team('Bolts', [zee, ben]);
    nuts = await team('Nuts', [amo]);
    let n = 0;
    const score = (team: string, time: number) => ({
      id: `00000000-0000-4000-9000-${String(++n).padStart(12, '0')}`,
      competition: comp,
      team,
      run: 1,
      judged_at: new Date().toISOString(),
      time_ms: time
    });
    await t.as(LEAD, `select public.save_judge_scores($1::jsonb)`, [
      JSON.stringify([score(bolts, 9000), score(nuts, 12000)])
    ]);
  });
  const close = () =>
    t.owner(`update public.competitions set closes_at = now() - interval '1 hour' where id = $1`, [
      comp
    ]);

  it('the organiser confirms after the close; every entrant gets an award, places by bracket', async () => {
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/after the competition closes/);
    await close();
    await expect(
      t.as(TEACHER, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/only the organiser/);
    expect(
      await t.as(
        LEAD,
        `select closed, flagged, appeals_waiting from public.competition_results_state($1)`,
        [comp]
      )
    ).toEqual([{ closed: true, flagged: 0, appeals_waiting: 0 }]);
    expect(
      await t.as(TEACHER, `select * from public.competition_results_state($1)`, [comp])
    ).toEqual([]);
    const { n } = await one(
      t.as<{ n: number }>(LEAD, `select public.confirm_competition_results($1) as n`, [comp])
    );
    expect(n).toBe(3);
    const awards = await t.owner<{ learner_id: string; place: number; team_nicknames: string[] }>(
      `select learner_id, place, team_nicknames from public.competition_awards order by place`
    );
    expect(
      awards
        .filter((a) => a.place === 1)
        .map((a) => a.learner_id)
        .sort()
    ).toEqual([zee, ben].sort());
    expect(awards.find((a) => a.learner_id === amo)?.place).toBe(2);
    expect(awards[0]?.team_nicknames).toEqual(['Ben', 'Zee']);
    const [row] = await t.as<{ provisional: boolean }>(
      LEAD,
      `select provisional from public.competition_leaderboard($1)`,
      [comp]
    );
    expect(row?.provisional).toBe(false);
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/already confirmed/);
  });

  it('appeals: teachers of entrants, one waiting at a time, block confirming until decided', async () => {
    await close();
    const lodge = (user: string, team: string) =>
      t.as(user, `select public.lodge_competition_appeal($1, $2, null, $3)`, [
        comp,
        team,
        'The robot was pushed by another team.'
      ]);
    await expect(lodge(STRANGER, bolts)).rejects.toThrow(/your own class/);
    const [mine] = await t.as<{ name: string; entrants: { name: string }[] }>(
      TEACHER,
      `select name, entrants from public.my_class_competitions()`
    );
    expect(mine?.entrants.map((e) => e.name)).toEqual(['Bolts', 'Nuts']);
    await lodge(TEACHER, bolts);
    await expect(lodge(TEACHER, bolts)).rejects.toThrow(/already waiting/);
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/appeal is waiting/);
    const [appeal] = await t.as<{ id: string; entrant: string; mine: boolean }>(
      LEAD,
      `select id, entrant, mine from public.competition_appeals_list($1)`,
      [comp]
    );
    expect(appeal).toMatchObject({ entrant: 'Bolts', mine: false });
    await expect(
      t.as(TEACHER, `select public.decide_competition_appeal($1, 'upheld', 'Rerun allowed.')`, [
        appeal?.id
      ])
    ).rejects.toThrow(/only the organiser/);
    await t.as(LEAD, `select public.decide_competition_appeal($1, 'dismissed', 'No push seen.')`, [
      appeal?.id
    ]);
    const [seen] = await t.as<{ outcome: string; decision: string }>(
      TEACHER,
      `select outcome, decision from public.competition_appeals_list($1)`,
      [comp]
    );
    expect(seen).toEqual({ outcome: 'dismissed', decision: 'No push seen.' });
    await t.as(LEAD, `select public.confirm_competition_results($1)`, [comp]);
    // After the 3 days, no more appeals.
    await t.owner(
      `update public.competitions set opens_at = now() - interval '9 days',
         closes_at = now() - interval '4 days' where id = $1`,
      [comp]
    );
    await expect(lodge(TEACHER, nuts)).rejects.toThrow(/3 days/);
    const audit = await t.service<{ action: string }>(
      `select action from public.audit_log where action like 'competitions.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'competitions.appeal_lodged',
        'competitions.appeal_dismissed',
        'competitions.results_confirmed'
      ])
    );
  });

  it('certificates: consent needed, a code anyone can check with no name, revoked on reopen', async () => {
    await close();
    await t.as(LEAD, `select public.confirm_competition_results($1)`, [comp]);
    const certs = await t.service<{ award_id: string; learner_id: string; place: number }>(
      `select award_id, learner_id, place from public.competition_certificates_for($1, null, $2, $3)`,
      [TEACHER, comp, klass]
    );
    // Ben has no consents: no certificate.
    expect(certs.map((c) => c.learner_id).sort()).toEqual([zee, amo].sort());
    await expect(
      t.service(`select * from public.competition_certificates_for($1, null, $2, $3)`, [
        STRANGER,
        comp,
        klass
      ])
    ).rejects.toThrow(/teachers and coaches/);
    const award = certs.find((c) => c.learner_id === zee)?.award_id;
    expect(
      await t.service(`select award_id from public.competition_certificates_for($1, $2)`, [
        PARENT,
        award
      ])
    ).toHaveLength(1);
    expect(
      await t.service(`select award_id from public.competition_certificates_for($1, $2)`, [
        STRANGER,
        award
      ])
    ).toHaveLength(0);
    const { code } = await one(
      t.service<{ code: string }>(
        `select public.issue_competition_code($1, 'Sunrise Primary') as code`,
        [award]
      )
    );
    const [v] = await t.anon<{ competition: string; place: number; valid: boolean }>(
      `select * from public.verify_certificate($1)`,
      [code]
    );
    expect(v).toMatchObject({ competition: 'Robot Race', place: 1, valid: true });
    expect(JSON.stringify(v)).not.toMatch(/Zee|Ben/);
    const kids = await t.as<{ competition: string }>(
      PARENT,
      `select competition from public.my_children_competition_awards()`
    );
    expect(kids).toHaveLength(3);
    await t.as(LEAD, `select public.reopen_competition_results($1, 'Wrong time typed.')`, [comp]);
    const [after] = await t.anon<{ valid: boolean }>(
      `select valid from public.verify_certificate($1)`,
      [code]
    );
    expect(after?.valid).toBe(false);
    expect(
      await t.service(`select * from public.competition_certificates_for($1, $2)`, [PARENT, award])
    ).toHaveLength(0);
  });

  it('official results are confirmed by a competition manager', async () => {
    await t.owner(
      `update public.competitions set official = true, visibility = 'public' where id = $1`,
      [comp]
    );
    await close();
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/competition manager/);
    // One judge each is enough (owner decision 2026-12-04): the manager confirms.
    await t.as(MANAGER, `select public.confirm_competition_results($1)`, [comp]);
    const [state] = await t.as<{ confirmed_at: string | null }>(
      MANAGER,
      `select confirmed_at from public.competition_results_state($1)`,
      [comp]
    );
    expect(state?.confirmed_at).not.toBeNull();
  });
});
