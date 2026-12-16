// Remote build challenges, the AI's first score (submissions SUB-4d3, migration 0256): after
// hand-ins close the helper scores each team's latest hand-in under a random run id; people must
// score the top 3, those near the cut-off and those the AI was unsure of before results confirm.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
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
const SHA = 'f'.repeat(64);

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
    [ROOT]: 'root@example.org',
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

const switchOn = async () => {
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('ai_checks', $1)`, ['AI checks signed off']);
  await t.as(ROOT, `select public.set_legal_switch('ai_checks', true)`);
};
const consent = (l: string) =>
  t.as(PARENT, `select public.set_ai_checks_consent($1, true, '1.2')`, [l]);
const close = () =>
  t.owner(
    `update public.competitions set opens_at = now() - interval '3 days',
       closes_at = now() - interval '1 hour' where id = $1`,
    [comp]
  );
async function photo(who: string, id: string) {
  const [row] = await asLearner<{ ticket: string }>(
    who,
    `select public.begin_upload($1, 'photo', 9, 'image/webp', 1000, $2,
       jsonb_build_object('face_check', 'passed', 'description', 'Our build')) as ticket`,
    [id, SHA]
  );
  const key = `sub/${id}/${row?.ticket ?? ''}`;
  await t.service(`select public.finish_upload($1, $2)`, [row?.ticket, key]);
  return key;
}
interface Run {
  run_id: string;
  brief: string;
  notes: string[];
  photo_keys: string[];
}
const take = () => t.service<Run>(`select * from public.remote_build_ai_take(5)`);
const record = (run: string, points: [number, number, number, number], confidence = 0.9) =>
  t.service<{ ok: boolean }>(
    `select public.remote_build_ai_record($1, $2, $3, $4, $5, $6, 'claude-haiku-5-5',
       'build-1') as ok`,
    [run, ...points, confidence]
  );

describe('the AI first score of remote builds (SUB-4d3)', () => {
  it('scores a closed challenge’s latest hand-ins under random ids, with consent only', async () => {
    await handIn(zee, ID1, bolts, 1);
    const key = await photo(zee, ID1);
    await switchOn();
    await consent(zee);
    // Still open: nothing yet.
    expect(await take()).toEqual([]);
    await close();
    const [run, ...more] = await take();
    expect(more).toEqual([]);
    expect(run).toMatchObject({
      brief: 'Build a moving animal from cardboard.',
      notes: ['We used two gears.'],
      photo_keys: [key]
    });
    // Nothing that names the team or its members goes to the helper.
    expect(JSON.stringify(run)).not.toMatch(/Bolts|Zee|Sunrise/);
    const sent = await t.service<{ k: string }>(`select public.ai_check_run_keys($1) as k`, [
      run?.run_id
    ]);
    expect(sent.map((r) => r.k)).toEqual([key]);
    expect(await take()).toEqual([]); // taken for 15 minutes
    expect(await record(run?.run_id ?? '', [5, 9, 3, 4], 0.8)).toEqual([{ ok: true }]);
    expect(await record(run?.run_id ?? '', [1, 1, 1, 1])).toEqual([{ ok: false }]);
    await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, JUDGE]);
    expect(
      await t.as(
        JUDGE,
        `select works, design, explain, teamwork, total, needs_person
           from public.competition_ai_first_scores($1)`,
        [comp]
      )
    ).toEqual([{ works: 5, design: 5, explain: 3, teamwork: 4, total: 17, needs_person: 'top3' }]);
    await expect(
      t.as(STRANGER, `select * from public.competition_ai_first_scores($1)`, [comp])
    ).rejects.toThrow(/don't judge/);
  });

  it('takes nothing without every member’s consent, or with the switch off', async () => {
    await handIn(amo, ID1, nuts, 1);
    await photo(amo, ID1);
    await close();
    expect(await take()).toEqual([]); // switch off
    await switchOn();
    expect(await take()).toEqual([]); // no consent
    await consent(amo);
    expect(await take()).toHaveLength(1);
  });

  it('people score the top 3, the near cut-off and the unsure before results confirm', async () => {
    // Five teams of one, each handed in; AI scores written straight in for the ranking rules.
    const learners = [zee, amo, await enrol('Ben'), await enrol('Cy'), await enrol('Di')];
    await t.owner(`delete from public.competition_teams where competition_id = $1`, [comp]);
    const teams: string[] = [];
    for (const [i, l] of learners.entries()) {
      const { id } = await one(
        t.as<{ id: string }>(
          TEACHER,
          `select public.save_competition_team(null, $1, $2, $3, $4::uuid[]) as id`,
          [comp, klass, `Team ${'ABCDE'[i]}`, `{${l}}`]
        )
      );
      teams.push(id);
      const sid = String(i + 1).repeat(32);
      await handIn(l, sid, id, 1);
      const [w, d, e, tw, conf] = [
        [5, 5, 5, 5, 0.9],
        [5, 5, 5, 5, 0.9],
        [5, 5, 5, 5, 0.9],
        [5, 5, 5, 4, 0.9],
        [2, 1, 1, 1, 0.4]
      ][i] as number[];
      await t.owner(
        `insert into public.competition_ai_scores (submission_id, version, works, design, explain,
           teamwork, confidence, model, prompt_version)
         values ($1, 1, $2, $3, $4, $5, $6, 'claude-haiku-5-5', 'build-1')`,
        [sid, w, d, e, tw, conf]
      );
    }
    await close();
    const needs = await t.owner<{ team_id: string; why: string }>(
      `select team_id, why from public.remote_build_needs_person($1) order by why, team_id`,
      [comp]
    );
    expect(needs.map((n) => [teams.indexOf(n.team_id), n.why]).sort()).toEqual([
      [0, 'top3'],
      [1, 'top3'],
      [2, 'top3'],
      [3, 'near_cutoff'],
      [4, 'unsure']
    ]);
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/a person must score/);
    // The judge scores each team that needs a person; the AI's score stands for no one else.
    await t.as(LEAD, `select public.set_competition_judge($1, $2, true, false)`, [comp, JUDGE]);
    for (const [i, team] of teams.entries()) {
      await t.as(JUDGE, `select public.save_judge_scores($1::jsonb)`, [
        JSON.stringify([
          {
            id: crypto.randomUUID(),
            competition: comp,
            team,
            run: 1,
            judged_at: new Date().toISOString(),
            rubric: { works: 4, design: 4, explain: 4 - (i % 2), teamwork: 4 }
          }
        ])
      ]);
      if (i === 3) {
        // Team E (the unsure one) still waits for a person.
        expect(
          await t.owner(`select why from public.remote_build_needs_person($1)`, [comp])
        ).toEqual([{ why: 'unsure' }]);
      }
    }
    expect(await t.owner(`select * from public.remote_build_needs_person($1)`, [comp])).toEqual([]);
    // The people's scores decide: A, C and E (16 each) before B and D (15).
    const places = await t.owner<{ team_id: string; place: number }>(
      `select team_id, place from public.competition_standings($1) order by place`,
      [comp]
    );
    expect(
      places
        .map((p) => teams.indexOf(p.team_id))
        .slice(0, 3)
        .sort()
    ).toEqual([0, 2, 4]);
    expect(
      await t.as(LEAD, `select public.confirm_competition_results($1) > 0 as ok`, [comp])
    ).toEqual([{ ok: true }]);
  });

  it('counts the AI’s score for a team no person scored', async () => {
    await handIn(zee, ID1, bolts, 1);
    await handIn(amo, ID2, nuts, 1);
    for (const [sid, points] of [
      [ID1, [5, 5, 5, 5]],
      [ID2, [1, 1, 1, 1]]
    ] as const) {
      await t.owner(
        `insert into public.competition_ai_scores (submission_id, version, works, design, explain,
           teamwork, confidence, model, prompt_version)
         values ($1, 1, $2, $3, $4, $5, 0.9, 'claude-haiku-5-5', 'build-1')`,
        [sid, ...points]
      );
    }
    const places = await t.owner<{ team_id: string; place: number }>(
      `select team_id, place from public.competition_standings($1) order by place`,
      [comp]
    );
    expect(places).toEqual([
      { team_id: bolts, place: 1 },
      { team_id: nuts, place: 2 }
    ]);
  });
});
