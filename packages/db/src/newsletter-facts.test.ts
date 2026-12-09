// Newsletter NL-c1 (migration 0138): the facts "Draft from this month" is written from: lessons
// approved in the month, public competitions open now or soon, and confirmed public results
// (places 1 to 3, as the leaderboard shows them). Owners and communications only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const COMMS = '00000000-0000-4000-8000-000000000002';
const A = '00000000-0000-4000-8000-000000000003';
const B = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [COMMS]: 'comms@example.org',
    [A]: 'a@example.org',
    [B]: 'b@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

const competition = (
  name: string,
  o: { visibility?: string; confirmed?: string; code?: string } = {}
) =>
  t
    .owner<{ id: string }>(
      `insert into public.competitions (official, organisation_id, name, format, world_id, brackets,
         opens_at, closes_at, entry, visibility, invite_code, status, results_confirmed_at)
       values ($1, $2, $3, 'sim_challenge', 'rhino-patrol', array['4-6'], now() - interval '2 days',
         now() + interval '5 days', 'open', $4, $5, 'open', ${o.confirmed ?? 'null'})
       returning id`,
      [o.visibility ? false : true, null, name, o.visibility ?? 'public', o.code ?? 'BCDFGHJK']
    )
    .then((r) => r[0]?.id ?? '');
const facts = (month: string) =>
  t.as<{ f: Record<string, unknown> }>(COMMS, `select public.newsletter_month_facts($1) as f`, [
    month
  ]);

describe('the facts for "Draft from this month" (NL-c1)', () => {
  it('is for the owner or communications only, with a real month', async () => {
    await expect(t.as(A, `select public.newsletter_month_facts('2026-12')`)).rejects.toThrow(
      /owner or communications/
    );
    await expect(facts('December')).rejects.toThrow(/YYYY-MM/);
  });

  it('lists lessons approved in the month, open competitions and confirmed results', async () => {
    await t.owner(
      `insert into public.content_reviews (at, content_type, content_id, decision, user_id)
       values (now(), 'lesson', 'p1-crank-01', 'approved', $1),
              (now(), 'lesson', 'p1-crank-01', 'approved', $1),
              (now(), 'lesson', 'p1-gear-01', 'changes_requested', $1),
              (now() - interval '2 months', 'lesson', 'p1-cam-01', 'approved', $1)`,
      [ROOT]
    );
    const id = await competition('Rhino Run', { confirmed: 'now()' });
    await competition('Next Season Cup', { code: 'MNPQRSTV' });
    for (const [who, score] of [
      [A, 40],
      [B, 30]
    ] as const)
      await t.owner(
        `insert into public.competition_entries (competition_id, user_id, world_id, saved_at,
           program_hash, program, status, time_ms, score, report)
         values ($1, $2, 'rhino-patrol', now(), 'abc', 'print(1)', 'done', 10000, $3, '{}')`,
        [id, who, score]
      );
    const month = new Date()
      .toLocaleString('sv-SE', { timeZone: 'Africa/Johannesburg' })
      .slice(0, 7);
    const [row] = await facts(month);
    const f = row?.f as {
      lessons: string[];
      competitions: { name: string }[];
      results: { competition: string; places: { place: number }[] }[];
    };
    expect(f.lessons).toEqual(['p1-crank-01']);
    expect(f.competitions.map((c) => c.name).sort()).toEqual(['Next Season Cup', 'Rhino Run']);
    expect(f.results).toHaveLength(1);
    expect(f.results[0]?.competition).toBe('Rhino Run');
    expect(f.results[0]?.places.map((p) => p.place)).toEqual([1, 2]);
  });
});
