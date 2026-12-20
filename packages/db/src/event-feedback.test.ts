// The feedback survey block (migration 0298; event builder EV-58, EV-k3c): questions by the
// organiser only; answers only from people who were at the event (an adult's checked-in pass, a
// learner on a checked-in team); never a text question for a child; one answer set per person,
// kept under a one-way key; the organiser sees counts, averages and adults' texts, never who.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const SAM = '00000000-0000-4000-8000-000000000021';
const PAT = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Survey {
  on: boolean;
  open: boolean;
  answerer: string | null;
  questions: { id: string; kind: string; prompt: string }[];
  mine: Record<string, unknown> | null;
  responses: number | null;
  results: Record<
    string,
    { count: number; average: number | null; counts: number[] | null; texts: string[] | null }
  > | null;
}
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
const show = async (who: string, learner = false) => {
  const sql = `select public.event_feedback($1) as v`;
  const rows = learner
    ? await asLearner<{ v: Survey | null }>(who, sql, [comp])
    : await t.as<{ v: Survey | null }>(who, sql, [comp]);
  return rows[0]?.v ?? null;
};
const question = async (p: Record<string, unknown>, who = LEAD) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.save_feedback_question($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify(p)
      ])
    )
  ).id;
const answer = (who: string, a: Record<string, unknown>, learner = false) =>
  learner
    ? asLearner(who, `select public.answer_feedback($1, $2::jsonb)`, [comp, JSON.stringify(a)])
    : t.as(who, `select public.answer_feedback($1, $2::jsonb)`, [comp, JSON.stringify(a)]);
const checkedInTicket = async (who: string) => {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.event_passes (competition_id, kind, user_id) values ($1, 'ticket', $2)
       returning id`,
      [comp, who]
    )
  );
  await t.owner(
    `insert into public.event_pass_scans (pass_id, competition_id, day, at, direction, method)
     values ($1, $2, current_date, now(), 'in', 'scan')`,
    [id, comp]
  );
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [SAM]: 'sam@example.org',
    [PAT]: 'pat@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, SAM, PAT, STRANGER]) await t.as(u, `select public.touch_adult()`);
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
  await checkedInTicket(SAM);
  await checkedInTicket(PAT);
});

describe('the feedback survey (EV-58)', () => {
  it('questions from the organiser; answers from people who were there, anonymous', async () => {
    await expect(question({ kind: 'stars', prompt: 'How was the day?' }, SAM)).rejects.toThrow(
      /organiser/
    );
    await expect(
      question({ kind: 'choice', prompt: 'Which part?', choices: ['Runs'] })
    ).rejects.toThrow(/2 to 5/);
    const day = await question({ kind: 'stars', prompt: 'How was the day?' });
    const best = await question({
      kind: 'choice',
      prompt: 'What did you like most?',
      choices: ['The runs', 'The stands', 'The food']
    });
    const words = await question({ kind: 'text', prompt: 'Anything we can do better?' });

    await expect(answer(SAM, { [day]: 5 })).rejects.toThrow(/isn't open/);
    await t.as(LEAD, `select public.set_feedback_open($1, true)`, [comp]);
    await expect(answer(STRANGER, { [day]: 5 })).rejects.toThrow(/at the event/);
    expect(await show(STRANGER)).toBeNull();
    await expect(answer(SAM, { [day]: 6 })).rejects.toThrow(/1 to 5/);
    await expect(answer(SAM, { [best]: 3 })).rejects.toThrow(/pick one/);
    await answer(SAM, { [day]: 4, [best]: 0, [words]: 'More water, please.' });
    await answer(SAM, { [day]: 5, [best]: 1, [words]: 'More water, please.' }); // changed, not added
    await answer(PAT, { [day]: 3, [best]: 1 });
    expect((await show(SAM))?.mine).toEqual({
      [day]: 5,
      [best]: 1,
      [words]: 'More water, please.'
    });
    expect((await show(SAM))?.results).toBeNull();

    const lead = await show(LEAD);
    expect(lead?.responses).toBe(2);
    expect(lead?.results?.[day]).toMatchObject({ count: 2, average: 4, counts: [0, 0, 1, 0, 1] });
    expect(lead?.results?.[best]?.counts).toEqual([0, 2, 0]);
    expect(lead?.results?.[words]?.texts).toEqual(['More water, please.']);
    // No one's id is kept with the answers.
    const keys = await t.owner<{ respondent: string }>(
      `select respondent from public.event_feedback_responses`
    );
    expect(keys.map((k) => k.respondent).some((k) => k.includes(SAM.slice(0, 8)))).toBe(false);

    // Answered questions keep their kind and choices.
    await expect(
      t.as(LEAD, `select public.save_feedback_question($1, $2, $3::jsonb)`, [
        comp,
        best,
        JSON.stringify({ kind: 'choice', prompt: 'What did you like most?', choices: ['A', 'B'] })
      ])
    ).rejects.toThrow(/only its words/);
    const audit = await t.owner(`select 1 from public.audit_log where action = 'events.feedback'`);
    expect(audit).toHaveLength(1);
    const listed = await one(
      t.as<{ ids: string[] }>(PAT, `select public.events_with_feedback() as ids`)
    );
    expect(listed.ids).toEqual([comp]);
  });

  it('a learner on a checked-in team answers, never a text question', async () => {
    const day = await question({ kind: 'stars', prompt: 'How was the day?' });
    const words = await question({ kind: 'text', prompt: 'Anything we can do better?' });
    await t.as(LEAD, `select public.set_feedback_open($1, true)`, [comp]);
    const { id: klass } = await one(
      t.owner<{ id: string }>(
        `insert into public.classes (organisation_id, name, grade_band, class_code, enrol_token)
         values ($1, 'Grade 6A', '5-6', 'BCDFGH', repeat('a', 32)) returning id`,
        [org]
      )
    );
    const { id: kid } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ('Zee', 'robot', 6) returning id`
      )
    );
    const { id: team } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_teams (competition_id, class_id, name)
         values ($1, $2, 'Rhino Rangers') returning id`,
        [comp, klass]
      )
    );
    await t.owner(
      `insert into public.competition_team_members (team_id, competition_id, learner_id)
       values ($1, $2, $3)`,
      [team, comp, kid]
    );
    // Not checked in yet: not at the event.
    expect(await show(kid, true)).toBeNull();
    await t.owner(`update public.competition_teams set checked_in = 'here' where id = $1`, [team]);
    const mine = await show(kid, true);
    expect(mine?.answerer).toBe('child');
    expect(mine?.questions.map((q) => q.kind)).toEqual(['stars']);
    await expect(answer(kid, { [words]: 'Hi' }, true)).rejects.toThrow(/children/);
    await answer(kid, { [day]: 5 }, true);
    expect((await show(LEAD))?.results?.[day]?.count).toBe(1);
  });

  it('the module switch turns the survey off', async () => {
    const day = await question({ kind: 'stars', prompt: 'How was the day?' });
    await t.as(LEAD, `select public.set_feedback_open($1, true)`, [comp]);
    await t.owner(
      `update public.module_switches set is_on = false where module = 'event_feedback'`
    );
    expect((await show(SAM))?.open).toBe(false);
    await expect(answer(SAM, { [day]: 5 })).rejects.toThrow(/isn't open/);
    await expect(question({ kind: 'stars', prompt: 'Another?' })).rejects.toThrow(/switched off/);
  });
});
