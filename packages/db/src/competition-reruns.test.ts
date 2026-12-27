// Competitions CPT-2b part 2 (migration 0071; spec CP-5a, CP-5b): rerun results kept with each
// entry, where reruns run (an owner's switch), what needs a person's check, decisions, and
// confirming results only once every rerun is settled.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const STRANGER = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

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
    [LEAD]: 'lead@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const { id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222',
         null) as id`
    )
  );
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Maze Cup', 'A maze race for Grade 5.',
         'sim_challenge'::public.competition_format, 'rhino-patrol', array['4-6'],
         $2::timestamptz, $3::timestamptz, 1, 3, 'own',
         'entrants'::public.competition_visibility) as id`,
      [school, inDays(-2), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
});

async function learner(nickname: string) {
  return (
    await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5)
         returning id`,
        [nickname]
      )
    )
  ).id;
}

/** An entry as the competition service writes it (0070), with a seed unless `old`. */
async function entry(who: string, score: number, o: { old?: boolean; minutesAgo?: number } = {}) {
  return (
    await one(
      t.owner<{ id: string }>(
        `insert into public.competition_entries (competition_id, learner_id, world_id, saved_at,
           received_at, program_hash, program, status, time_ms, score, report, random_seed, calls,
           inputs)
         values ($1, $2, 'rhino-patrol', now(), now() - make_interval(mins => $4), 'abc',
           'print(1)', 'done', 10000, $3, '{}'::jsonb, $5, $6::jsonb, '[]'::jsonb)
         returning id`,
        [
          comp,
          who,
          score,
          o.minutesAgo ?? 0,
          o.old ? null : 7,
          o.old ? null : '[[0,0,100],[50,2,0]]'
        ]
      )
    )
  ).id;
}
const state = () =>
  one(
    t.as<{ reruns_waiting: number; reruns_to_check: number }>(
      LEAD,
      `select * from public.competition_results_state($1)`,
      [comp]
    )
  );
const close = () =>
  t.owner(`update public.competitions set closes_at = now() - interval '1 hour' where id = $1`, [
    comp
  ]);

describe('reruns (CP-5a, CP-5b)', () => {
  it('starts on the organiser’s device; only an owner switches it, audited', async () => {
    expect((await one(t.service<{ w: string }>(`select public.rerun_where() as w`))).w).toBe(
      'organiser'
    );
    await expect(t.as(LEAD, `select public.set_rerun_where('service')`)).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.set_rerun_where('service')`);
    expect((await one(t.service<{ w: string }>(`select public.rerun_where() as w`))).w).toBe(
      'service'
    );
    await expect(t.as(ROOT, `select public.set_rerun_where('cloud')`)).rejects.toThrow();
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'competitions.rerun_where'`
    );
    expect(audit).toHaveLength(1);
  });

  it('gives the organiser what a rerun needs, and keeps the result once', async () => {
    const zee = await learner('Zee');
    const a = await entry(zee, 90);
    await entry(zee, 80, { old: true }); // before 0070: never rerun
    await expect(t.as(STRANGER, `select * from public.reruns_waiting($1)`, [comp])).rejects.toThrow(
      /organiser/
    );
    const waiting = await t.as<{ id: string; random_seed: number; calls: unknown; share: string }>(
      LEAD,
      `select * from public.reruns_waiting($1)`,
      [comp]
    );
    expect(waiting.map((w) => w.id)).toEqual([a]);
    expect(waiting[0]).toMatchObject({
      random_seed: 7,
      calls: [
        [0, 0, 100],
        [50, 2, 0]
      ]
    });
    expect(Number(waiting[0]?.share)).toBe(0.05);
    expect((await state()).reruns_waiting).toBe(1);

    await t.as(LEAD, `select public.record_organiser_rerun($1, 'match', '{"calls":2}')`, [a]);
    await expect(
      t.as(LEAD, `select public.record_organiser_rerun($1, 'mismatch', null)`, [a])
    ).rejects.toThrow(/has its rerun/);
    // The service never overwrites a result either.
    await t.service(`select public.record_service_rerun($1, 'mismatch', null)`, [a]);
    const [row] = await t.owner<{ rerun_result: string; rerun_by: string }>(
      `select rerun_result, rerun_by from public.competition_entries where id = $1`,
      [a]
    );
    expect(row).toEqual({ rerun_result: 'match', rerun_by: 'organiser' });
    expect(await state()).toMatchObject({ reruns_waiting: 0, reruns_to_check: 0 });
  });

  it('with the service on, leaves fresh entries to it and offers back ones over its limits', async () => {
    await t.as(ROOT, `select public.set_rerun_where('service')`);
    const zee = await learner('Zee');
    const fresh = await entry(zee, 90);
    const old = await entry(zee, 70, { minutesAgo: 30 });
    const limit = await entry(zee, 60);
    await t.service(`select public.record_service_rerun($1, 'not_rerun', '{"why":"limit"}')`, [
      limit
    ]);
    const ids = (
      await t.as<{ id: string }>(LEAD, `select id from public.reruns_waiting($1)`, [comp])
    ).map((r) => r.id);
    expect(ids.sort()).toEqual([old, limit].sort());
    expect(ids).not.toContain(fresh);
    await t.as(LEAD, `select public.record_organiser_rerun($1, 'match', null)`, [limit]);
  });

  it('past the reruns an hour, the plan sends the entry to the organiser (MOD-g4av)', async () => {
    const plan = async () =>
      (
        await one(
          t.service<{ where_runs: string }>(
            `select where_runs from public.service_rerun_plan($1)`,
            [comp]
          )
        )
      ).where_runs;
    expect(await plan()).toBe('organiser');
    await t.as(ROOT, `select public.set_rerun_where('service')`);
    expect(await plan()).toBe('service');
    const zee = await learner('Zee');
    await t.service(`select public.record_service_rerun($1, 'match', null)`, [
      await entry(zee, 90)
    ]);
    await t.service(`select public.record_service_rerun($1, 'match', null)`, [
      await entry(zee, 80)
    ]);
    const limit = (value: number) =>
      t.as(
        ROOT,
        `select public.set_module_limit('competitions.reruns_per_hour', 'platform', null, null,
           null, null, $1, 'Testing reruns an hour')`,
        [value]
      );
    await limit(3);
    expect(await plan()).toBe('service');
    await limit(2);
    expect(await plan()).toBe('organiser');
    // Reruns older than an hour no longer count.
    await t.owner(
      `update public.competition_entries set rerun_at = now() - interval '61 minutes'
        where rerun_by = 'service'`
    );
    expect(await plan()).toBe('service');
    await limit(0);
    expect(await plan()).toBe('organiser');
    await expect(limit(-1)).rejects.toThrow();
  });

  it('a mismatch needs a check; the learner sees only that it is being checked', async () => {
    const zee = await learner('Zee');
    const amo = await learner('Amo');
    const a = await entry(zee, 90);
    await entry(amo, 50);
    await t.service(`select public.record_service_rerun($1, 'mismatch', '{"at":1,"why":"time"}')`, [
      a
    ]);
    expect((await state()).reruns_to_check).toBe(1);
    const checks = await t.as<{ id: string; why: string; entrant: string }>(
      LEAD,
      `select id, why, entrant from public.competition_rerun_checks($1)`,
      [comp]
    );
    expect(checks).toEqual([{ id: a, why: 'mismatch', entrant: 'Zee' }]);
    expect(
      await asLearner<{ name: string }>(zee, `select name from public.my_runs_being_checked()`)
    ).toEqual([{ name: 'Maze Cup' }]);
    expect(await asLearner(amo, `select * from public.my_runs_being_checked()`)).toEqual([]);
  });

  it('not rerun needs a check only near the top', async () => {
    const ids: string[] = [];
    for (const [i, score] of [100, 90, 80, 50, 77, 10].entries()) {
      ids.push(await entry(await learner(`L${i}`), score));
    }
    for (const id of ids) {
      await t.service(`select public.record_service_rerun($1, 'not_rerun', '{"why":"error"}')`, [
        id
      ]);
    }
    const why = await t.as<{ id: string }>(
      LEAD,
      `select id from public.competition_rerun_checks($1)`,
      [comp]
    );
    // Places 1–3, and 77 is within 5% of third place's 80; 50 and 10 are not.
    expect(why.map((r) => r.id).sort()).toEqual([ids[0], ids[1], ids[2], ids[4]].sort());
  });

  it('confirming waits for reruns and checks; a removed run leaves the results', async () => {
    const zee = await learner('Zee');
    const amo = await learner('Amo');
    const a = await entry(zee, 90);
    const b = await entry(amo, 50);
    await close();
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/waiting for their rerun/);
    await t.as(LEAD, `select public.record_organiser_rerun($1, 'mismatch', '{"at":0}')`, [a]);
    await t.as(LEAD, `select public.record_organiser_rerun($1, 'match', null)`, [b]);
    await expect(
      t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])
    ).rejects.toThrow(/rerun check/);
    await expect(t.as(LEAD, `select public.decide_rerun($1, true)`, [b])).rejects.toThrow(
      /doesn't need a check/
    );
    await expect(t.as(STRANGER, `select public.decide_rerun($1, false)`, [a])).rejects.toThrow(
      /organiser/
    );
    await t.as(LEAD, `select public.decide_rerun($1, false, 'the calls were not the program''s')`, [
      a
    ]);
    const removed = await t.owner<{ id: string; reason: string; removed_by: string }>(
      `select id, reason, removed_by from public.competition_entries_removed`
    );
    expect(removed).toEqual([
      { id: a, reason: "the calls were not the program's", removed_by: LEAD }
    ]);
    expect(await t.as(LEAD, `select public.confirm_competition_results($1)`, [comp])).toHaveLength(
      1
    );
    const awards = await t.owner<{ learner_id: string; place: number }>(
      `select learner_id, place from public.competition_awards where competition_id = $1`,
      [comp]
    );
    expect(awards).toEqual([{ learner_id: amo, place: 1 }]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'competitions.rerun_decided'`
    );
    expect(audit).toHaveLength(1);
  });

  it('a run that stands counts as before', async () => {
    const zee = await learner('Zee');
    const a = await entry(zee, 90);
    await t.service(`select public.record_service_rerun($1, 'mismatch', null)`, [a]);
    await t.as(LEAD, `select public.decide_rerun($1, true)`, [a]);
    expect((await state()).reruns_to_check).toBe(0);
    expect(await asLearner(zee, `select * from public.my_runs_being_checked()`)).toEqual([]);
  });
});
