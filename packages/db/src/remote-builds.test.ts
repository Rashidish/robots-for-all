// Remote build challenges (submissions SUB-4d1, migration 0255): a team hands in its build through
// the submission kit; judges see the hand-in and score it with the showcase rubric.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const JUDGE = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let school: string;
let klass: string;
let zee: string;
let amo: string;
let comp: string;
let bolts: string;
let nuts: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const ID1 = 'a'.repeat(32);
const ID2 = 'b'.repeat(32);
const ID3 = 'c'.repeat(32);

async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  params: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const handIn = (who: string, id: string, team: string, files = 2) =>
  asLearner<{ v: number }>(who, `select public.hand_in_competition($1, $2, now(), $3, $4) as v`, [
    id,
    team,
    JSON.stringify([{ type: 'notes', prompt: 'made', body: 'We used two gears.' }]),
    files
  ]).then((r) => r[0]?.v);

async function enrol(name: string) {
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      klass
    ])
  );
  return (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, 5, 'robot', 'en', $3, 'female') as id`,
        [enrol_token, name, NOTICE]
      )
    )
  ).id;
}

beforeEach(async () => {
  t = await TestDb.create({
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
  for (const u of [LEAD, TEACHER, JUDGE, STRANGER, PARENT]) {
    await t.as(u, `select public.touch_adult()`);
  }
  ({ id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222', null) as id`
    )
  ));
  await t.owner(
    `update public.organisations set verified_at = now(), verified_route = 'official_email'
      where id = $1`,
    [school]
  );
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, JUDGE]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  zee = await enrol('Zee');
  amo = await enrol('Amo');
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Cardboard Build Cup',
         'Build a moving animal from cardboard.', 'build_remote'::public.competition_format, null,
         array['4-6'], $2::timestamptz, $3::timestamptz, 1, 3, 'own',
         'entrants'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
  const team = async (name: string, members: string[]) =>
    (
      await one(
        t.as<{ id: string }>(
          TEACHER,
          `select public.save_competition_team(null, $1, $2, $3, $4::uuid[]) as id`,
          [comp, klass, name, `{${members.join(',')}}`]
        )
      )
    ).id;
  bolts = await team('Bolts', [zee]);
  nuts = await team('Nuts', [amo]);
});

describe('remote build challenges (SUB-4d1)', () => {
  it('a team member hands in; each hand-in again is a new version; others are refused', async () => {
    expect(await handIn(zee, ID1, bolts)).toBe(1);
    expect(await handIn(zee, ID1, bolts)).toBe(1); // sent twice, saved once
    expect(await handIn(zee, ID2, bolts)).toBe(2);
    await expect(handIn(amo, ID3, bolts)).rejects.toThrow(/not in this team/);
    await expect(handIn(amo, ID3, nuts, 0)).rejects.toThrow(/at least one/);
    const row = await one(
      t.owner<{ context: string; context_ref: string; learner_ids: string[] }>(
        `select context::text, context_ref, learner_ids from public.submissions where id = $1`,
        [ID2]
      )
    );
    expect(row).toEqual({ context: 'competition', context_ref: bolts, learner_ids: [zee] });
    expect(
      await asLearner<{ version: number }>(
        zee,
        `select version from public.my_competition_hand_ins($1)`,
        [bolts]
      )
    ).toEqual([{ version: 2 }, { version: 1 }]);
    expect(
      await asLearner(amo, `select * from public.my_competition_hand_ins($1)`, [bolts])
    ).toEqual([]);
    // The hand-in page lists each learner's own teams only.
    expect(await asLearner(zee, `select team, handed_in from public.my_remote_builds()`)).toEqual([
      { team: 'Bolts', handed_in: 2 }
    ]);
    expect(await asLearner(amo, `select team, handed_in from public.my_remote_builds()`)).toEqual([
      { team: 'Nuts', handed_in: 0 }
    ]);
  });

  it('is refused while its kind is switched off, or once it has closed', async () => {
    await t.owner(
      `update public.competition_switches set is_on = false where key = 'remote_builds'`
    );
    expect(await asLearner(zee, `select * from public.my_remote_builds()`)).toEqual([]);
    await expect(handIn(zee, ID1, bolts)).rejects.toThrow(/switched off/);
    await t.owner(
      `update public.competition_switches set is_on = true where key = 'remote_builds'`
    );
    await t.owner(
      `update public.competitions set opens_at = now() - interval '3 days',
         closes_at = now() - interval '1 hour' where id = $1`,
      [comp]
    );
    await expect(handIn(zee, ID1, bolts)).rejects.toThrow(/not open/);
  });

  it('has no event day', async () => {
    await expect(
      t.owner(`update public.competitions set event_day = true where id = $1`, [comp])
    ).rejects.toThrow(/no event day/);
  });

  it('judges see the latest hand-in and score it with the rubric; others see nothing', async () => {
    await handIn(zee, ID1, bolts);
    await handIn(zee, ID2, bolts);
    await expect(
      t.as(JUDGE, `select * from public.competition_hand_ins($1)`, [comp])
    ).rejects.toThrow(/don't judge/);
    await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, JUDGE]);
    const list = await t.as<{ team: string; submission_id: string; version: number }>(
      JUDGE,
      `select team, submission_id, version from public.competition_hand_ins($1)`,
      [comp]
    );
    expect(list).toEqual([{ team: 'Bolts', submission_id: ID2, version: 2 }]);
    const [items] = await t.as<{ items: { type: string; body: string }[] }>(
      JUDGE,
      `select items from public.competition_hand_ins($1)`,
      [comp]
    );
    expect(items?.items).toMatchObject([{ type: 'notes', body: 'We used two gears.' }]);
    // Judges may see the hand-in's files; a stranger may not.
    const sees = (u: string) =>
      one(t.as<{ ok: boolean }>(u, `select public.sees_submission($1) as ok`, [ID2])).then(
        (r) => r.ok
      );
    expect(await sees(JUDGE)).toBe(true);
    expect(await sees(STRANGER)).toBe(false);

    const send = (team: string, rubric: unknown) =>
      t.as(JUDGE, `select public.save_judge_scores($1::jsonb)`, [
        JSON.stringify([
          {
            id: crypto.randomUUID(),
            competition: comp,
            team,
            run: 4,
            judged_at: new Date().toISOString(),
            rubric
          }
        ])
      ]);
    await expect(send(bolts, { works: 5, design: 4 })).rejects.toThrow(/all four criteria/);
    await expect(send(nuts, { works: 5, design: 4, explain: 3, teamwork: 5 })).rejects.toThrow(
      /hasn't handed in/
    );
    await send(bolts, { works: 5, design: 4, explain: 3, teamwork: 5 });
    const runs = await t.owner<{ run: number; score: number }>(
      `select run, score from public.judged_runs($1)`,
      [comp]
    );
    expect(runs).toEqual([{ run: 1, score: 17 }]);
  });

  it('needs the remote builds switch', async () => {
    const needs = await one(
      t.owner<{ n: string[] }>(
        `select public.competition_needs(false, 'build_remote', null, $1, null) as n`,
        [school]
      )
    );
    expect(needs.n).toContain('remote_builds');
  });
});
