// The Build TB-i1 (migration 0329): a special edition (special > 0) is four pages and needs only
// its cover picture; its format must match its kind, and a monthly issue's must too. TB-i2b
// (migration 0330): its results are drafted from a competition's public leaderboard and must
// match it exactly when the issue is approved.
import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE, SPECIAL_SAMPLE } from '../../thebuild/src/sample';
import { draftSpecial, type SpecialFacts } from '../../thebuild/src/special-form';
import type { Special } from '../../thebuild/src/special';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const PARENT = '00000000-0000-4000-8000-000000000004';
let t: TestDb;
let issue: string;

const ed = (title: string) => JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }] });
// A tiny valid JPEG-shaped data URL; size is what matters here.
const picture = (kb = 1) =>
  `data:image/jpeg;base64,${'A'.repeat(Math.ceil((kb * 1024 * 4) / 3 / 4) * 4)}`;
const saveLearners = (who: string, learners: unknown = SPECIAL_SAMPLE) =>
  t.as(who, `select public.newsletter_learners_save($1, 'en', $2::jsonb)`, [
    issue,
    JSON.stringify(learners)
  ]);
const savePicture = (slot: string, face = false, kb = 1) =>
  t.as(COMMS, `select public.newsletter_picture_save($1, $2, $3, $4, 'A cardboard robot')`, [
    issue,
    slot,
    picture(kb),
    face
  ]);
const approve = () => t.as(OWNER, `select public.newsletter_issue_publish($1)`, [issue]);
const problems = () =>
  t
    .as<{ r: { problems: string[] } }>(COMMS, `select public.newsletter_learners_read($1) as r`, [
      issue
    ])
    .then((x) => x[0]?.r.problems);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  issue = (
    await t.as<{ id: string }>(
      COMMS,
      `select public.newsletter_issue_save(null, '2027-02', 1, 'en', $1::jsonb, '{}'::jsonb) as id`,
      [ed('For adults')]
    )
  )[0]?.id as string;
});

// A public competition with confirmed results: two adults' finished runs in bracket 4-6.
const competition = async (confirmed = true) => {
  const id = (
    await t.owner<{ id: string }>(
      `insert into public.competitions (official, organisation_id, name, format, world_id,
         brackets, opens_at, closes_at, entry, visibility, invite_code, status,
         results_confirmed_at)
       values (true, null, 'Rhino Patrol Final', 'sim_challenge', 'dark-tunnel', array['4-6'],
         now() - interval '9 days', now() - interval '1 day', 'open', 'public', 'BCDFGHJK',
         'open', ${confirmed ? 'now()' : 'null'}) returning id`
    )
  )[0]?.id as string;
  for (const [who, ms, score] of [
    [PARENT, 6200, 30],
    [OWNER, 6740, 30]
  ] as const)
    await t.owner(
      `insert into public.competition_entries (competition_id, user_id, world_id, saved_at,
         program_hash, program, status, time_ms, score, report)
       values ($1, $2, 'dark-tunnel', now(), 'abc', 'print(1)', 'done', $3, $4, '{}')`,
      [id, who, ms, score]
    );
  return id;
};
const facts = (id: string) =>
  t
    .as<{ f: SpecialFacts }>(COMMS, `select public.newsletter_special_facts($1) as f`, [id])
    .then((r) => r[0]?.f as SpecialFacts);

describe('the special edition (TB-i1)', () => {
  it('is approved with only its cover picture once its results match the leaderboard', async () => {
    await saveLearners(COMMS);
    expect(await problems()).toEqual([
      'the cover picture',
      "the special edition's results need their competition (Draft from the competition)"
    ]);
    const drafted = draftSpecial(SPECIAL_SAMPLE, await facts(await competition()));
    await saveLearners(COMMS, drafted);
    await savePicture('cover');
    expect(await problems()).toEqual([]);
    await approve();
  });

  it('refuses the monthly format in a special issue', async () => {
    await saveLearners(COMMS, SAMPLE);
    await savePicture('cover');
    expect(await problems()).toEqual(['a special edition in the monthly format']);
    await expect(approve()).rejects.toThrow(/special edition in the monthly format/);
  });

  it('refuses the special format in a monthly issue', async () => {
    const monthly = (
      await t.as<{ id: string }>(
        COMMS,
        `select public.newsletter_issue_save(null, '2027-03', 0, 'en', $1::jsonb, '{}'::jsonb) as id`,
        [ed('For adults')]
      )
    )[0]?.id as string;
    issue = monthly;
    await saveLearners(COMMS);
    for (const slot of ['cover', 'robot', 'story']) await savePicture(slot);
    expect(await problems()).toEqual(['a monthly issue in the special edition format']);
  });
});

describe('the special edition results (TB-i2b)', () => {
  it('gives communications the confirmed public competitions and their leaderboard', async () => {
    const id = await competition();
    await expect(t.as(PARENT, `select public.newsletter_special_facts($1)`, [id])).rejects.toThrow(
      /owner or communications/
    );
    const [list] = await t.as<{ l: { id: string; name: string; world: string }[] }>(
      COMMS,
      `select public.newsletter_special_competitions() as l`
    );
    expect(list?.l.map((c) => [c.id, c.name, c.world])).toEqual([
      [id, 'Rhino Patrol Final', 'dark-tunnel']
    ]);
    const f = await facts(id);
    expect(f.brackets).toEqual(['4-6']);
    expect(f.rows.map((r) => [r.place, r.kind, r.name, r.time_ms])).toEqual([
      [1, 'adult', null, 6200],
      [2, 'adult', null, 6740]
    ]);
    const d = draftSpecial(SPECIAL_SAMPLE, f);
    expect(d.run.results.map((r) => [r.rank, r.team, r.time, r.points])).toEqual([
      [1, 'An adult', '0:06.2', '30'],
      [2, 'An adult', '0:06.7', '30']
    ]);
    expect(d.back.record).toBe('An adult · 0:06.2');
  });

  it('refuses a competition whose results are not confirmed', async () => {
    const id = await competition(false);
    await expect(facts(id)).rejects.toThrow(/confirmed results/);
  });

  it('blocks approval when a row differs from the leaderboard or one is missing', async () => {
    const drafted = draftSpecial(SPECIAL_SAMPLE, await facts(await competition()));
    await savePicture('cover');
    const changed: Special = structuredClone(drafted);
    const first = changed.run.results[0];
    if (first) first.time = '0:05.9';
    await saveLearners(COMMS, changed);
    const wrong = "the special edition's results don't match the public leaderboard";
    expect(await problems()).toEqual([wrong]);
    await expect(approve()).rejects.toThrow(/match the public leaderboard/);
    const short: Special = structuredClone(drafted);
    short.run.results = short.run.results.slice(0, 1);
    await saveLearners(COMMS, short);
    expect(await problems()).toEqual([wrong]);
    await saveLearners(COMMS, drafted);
    expect(await problems()).toEqual([]);
  });
});

describe('the winning run (TB-i2c)', () => {
  it("gives the bracket winner's recorded calls, or none when two entrants tie", async () => {
    const id = await competition();
    const bracket = (await facts(id)).rows[0]?.bracket ?? '';
    const run = () =>
      t
        .as<{ r: { world: string; calls: number[][]; time_ms: number } | null }>(
          COMMS,
          `select public.newsletter_special_run($1, $2) as r`,
          [id, bracket]
        )
        .then((x) => x[0]?.r ?? null);
    await expect(
      t.as(PARENT, `select public.newsletter_special_run($1, $2)`, [id, bracket])
    ).rejects.toThrow(/owner or communications/);
    // No calls kept: no trail.
    expect(await run()).toBeNull();
    const calls = [
      [0, 0, 100],
      [0, 1, 100],
      [150, 2, 0]
    ];
    await t.owner(
      `update public.competition_entries set calls = $2::jsonb
        where competition_id = $1 and time_ms = 6200`,
      [id, JSON.stringify(calls)]
    );
    expect(await run()).toEqual({ world: 'dark-tunnel', calls, time_ms: 6200 });
    // Another entrant with exactly the winning score and time: whose run it is isn't known.
    await t.owner(
      `update public.competition_entries set time_ms = 6200 where competition_id = $1`,
      [id]
    );
    expect(await run()).toBeNull();
  });
});
