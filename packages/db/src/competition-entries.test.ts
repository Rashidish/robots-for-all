// Competitions CPT-2 (migration 0048; spec CP-4 to CP-6): simulator entries, tickets for the
// competition service, the window on the server's clock, attempts, the best entry, maze numbers.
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

async function learnerIn(cls: string, nickname: string) {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
      [nickname]
    )
  );
  await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
    cls,
    id
  ]);
  return id;
}

interface Ticket {
  ticket: string;
  format: string;
  world_id: string;
  maze_number: number;
  maze_size: number;
}
const start = (learner: string, id: string, savedAt = new Date().toISOString()) =>
  one(
    asLearner<Ticket>(
      learner,
      `select * from public.start_competition_entry('${id}', '${savedAt}'::timestamptz)`
    )
  );
const record = (ticket: string, status: string, timeMs: number, score: number | null = null) =>
  one(
    t.service<{ entry: string; attempts: number; best: string }>(
      `select * from public.record_competition_entry($1, 'rhino-patrol', 'abc123', 'print(1)', $2,
         $3, $4, 0, 1.5, '{"sim":"rfa-sim/1"}'::jsonb)`,
      [ticket, status, timeMs, score]
    )
  );

describe('entering (CP-4, CP-5)', () => {
  let comp: string;
  let zee: string;
  beforeEach(async () => {
    comp = await save(LEAD, { name: 'Patrol Cup' });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    zee = await learnerIn(klass, 'Zee');
  });

  it('a learner at the school sees it to enter; a learner elsewhere does not', async () => {
    const list = await asLearner<{ name: string; attempts: number; maze_number: number | null }>(
      zee,
      `select name, attempts, maze_number from public.competitions_to_enter()`
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Patrol Cup', attempts: 0 });
    expect(list[0]?.maze_number).toBeGreaterThan(0);
    const away = await learnerIn(otherClass, 'Away');
    expect(await asLearner(away, `select * from public.competitions_to_enter()`)).toEqual([]);
    await expect(start(away, comp)).rejects.toThrow(/can't enter/);
  });

  it('only the competition service records a score, with a ticket used once', async () => {
    const k = await start(zee, comp);
    expect(k).toMatchObject({ format: 'sim_challenge', world_id: 'rhino-patrol' });
    await expect(
      asLearner(
        zee,
        `select * from public.record_competition_entry('${k.ticket}', 'rhino-patrol', 'abc', 'x',
           'done', 1000, 99, 0, 1, '{}'::jsonb)`
      )
    ).rejects.toThrow(/permission denied/);
    await expect(asLearner(zee, `select count(*) from public.competition_entries`)).rejects.toThrow(
      /permission denied/
    );
    const r = await record(k.ticket, 'done', 12000, 40);
    expect(r.attempts).toBe(1);
    expect(r.best).toBe(r.entry);
    await expect(record(k.ticket, 'done', 1000, 99)).rejects.toThrow(/ticket/);
  });

  it('keeps the random seed, the robot calls and the inputs for a rerun (CPT-2b)', async () => {
    const k = await start(zee, comp);
    const { entry } = await one(
      t.service<{ entry: string }>(
        `select * from public.record_competition_entry($1, 'rhino-patrol', 'abc123', 'print(1)',
           'done', 1000, 10, 0, 1.5, '{}'::jsonb, 3141592653, '[[0,0,100],[50,2,0]]'::jsonb,
           '[[1200,"buttonA",1],[1300,"buttonA",0]]'::jsonb)`,
        [k.ticket]
      )
    );
    const [row] = await t.owner<{ random_seed: number; calls: unknown; inputs: unknown }>(
      `select random_seed, calls, inputs from public.competition_entries where id = $1`,
      [entry]
    );
    expect(row).toEqual({
      random_seed: 3141592653,
      calls: [
        [0, 0, 100],
        [50, 2, 0]
      ],
      inputs: [
        [1200, 'buttonA', 1],
        [1300, 'buttonA', 0]
      ]
    });
    const k2 = await start(zee, comp);
    await expect(
      t.service(
        `select * from public.record_competition_entry($1, 'rhino-patrol', 'abc123', 'print(1)',
           'done', 1000, 10, 0, 1.5, '{}'::jsonb, 4294967296, null)`,
        [k2.ticket]
      )
    ).rejects.toThrow(/random_seed/);
  });

  it('the best entry counts: finished first, then points, then time', async () => {
    const a = await record((await start(zee, comp)).ticket, 'failed', 5000, 80);
    const b = await record((await start(zee, comp)).ticket, 'done', 20000, 40);
    expect(b.best).toBe(b.entry);
    const c = await record((await start(zee, comp)).ticket, 'done', 15000, 40);
    expect(c.best).toBe(c.entry);
    const mine = await asLearner<{ id: string; best: boolean; time_ms: number }>(
      zee,
      `select id, best, time_ms from public.my_competition_entries('${comp}')`
    );
    expect(mine.map((m) => m.time_ms)).toEqual([15000, 20000, 5000]);
    expect(mine.filter((m) => m.best).map((m) => m.id)).toEqual([c.entry]);
    expect(a.attempts).toBe(1);
    expect(c.attempts).toBe(3);
  });

  it('attempts are limited', async () => {
    await t.owner(`update public.competitions set max_attempts = 2 where id = $1`, [comp]);
    await record((await start(zee, comp)).ticket, 'done', 1000);
    const second = await start(zee, comp);
    const third = await start(zee, comp); // both tickets given before either was used
    await record(second.ticket, 'done', 1000);
    await expect(record(third.ticket, 'done', 1000)).rejects.toThrow(/no attempts left/);
    await expect(start(zee, comp)).rejects.toThrow(/no attempts left/);
  });

  it('the window is on the server clock; an offline entry saved inside it counts later', async () => {
    await expect(start(zee, comp, inDays(-2))).rejects.toThrow(/outside the competition/);
    await expect(start(zee, comp, inDays(1))).rejects.toThrow(/in the future/);
    // Closed yesterday; saved offline two days ago, inside the window: it still counts.
    await t.owner(
      `update public.competitions set opens_at = now() - interval '5 days',
         closes_at = now() - interval '1 day' where id = $1`,
      [comp]
    );
    const k = await start(zee, comp, inDays(-2));
    const r = await record(k.ticket, 'done', 9000);
    expect(r.attempts).toBe(1);
    const counts = await one(
      t.as<{ entrants: number; entries: number; offline: number }>(
        LEAD,
        `select * from public.competition_entry_counts($1)`,
        [comp]
      )
    );
    expect(counts).toEqual({ entrants: 1, entries: 1, offline: 1 });
    // More than 7 days after the close, nothing more is taken.
    await t.owner(
      `update public.competitions set opens_at = now() - interval '20 days',
         closes_at = now() - interval '8 days' where id = $1`,
      [comp]
    );
    await expect(start(zee, comp, inDays(-10))).rejects.toThrow(/closed more than 7 days/);
  });

  it('a draft, hidden or real-robot competition takes no entries', async () => {
    await t.as(LEAD, `select public.set_competition_status($1, 'draft')`, [comp]);
    await expect(start(zee, comp)).rejects.toThrow(/can't enter/);
    const robot = await save(LEAD, { name: 'Robot Day', format: 'robot_timed', world: null });
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [robot]);
    await expect(start(zee, robot)).rejects.toThrow(/can't enter/);
  });

  it('adults enter only in an adults or teachers bracket', async () => {
    await expect(
      t.as(TEACHER, `select * from public.start_competition_entry($1, now())`, [comp])
    ).rejects.toThrow(/can't enter/);
    await t.owner(`update public.competitions set brackets = array['teachers'] where id = $1`, [
      comp
    ]);
    const k = await one(
      t.as<Ticket>(TEACHER, `select * from public.start_competition_entry($1, now())`, [comp])
    );
    const r = await record(k.ticket, 'done', 3000);
    expect(r.attempts).toBe(1);
    // A learner's entries and the adult's are counted apart.
    expect(
      (
        await asLearner<{ attempts: number }>(
          zee,
          `select attempts from public.competitions_to_enter()`
        )
      )[0]?.attempts
    ).toBe(0);
  });
});

describe('maze numbers (CP-6)', () => {
  it('stay secret until the competition opens, except to its organisers', async () => {
    const comp = await save(LEAD, { name: 'Maze Day', format: 'maze_day', world: 'simple-maze' });
    await t.owner(
      `update public.competitions set opens_at = now() + interval '2 days',
         closes_at = now() + interval '3 days' where id = $1`,
      [comp]
    );
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    const zee = await learnerIn(klass, 'Zee');
    const [row] = await asLearner<{ maze_number: number | null }>(
      zee,
      `select maze_number from public.competitions_to_enter()`
    );
    expect(row).toEqual({ maze_number: null });
    const mine = await one(
      t.as<{ maze_number: number }>(LEAD, `select maze_number from public.my_competitions()`)
    );
    expect(mine.maze_number).toBeGreaterThan(0);
    await expect(start(zee, comp)).rejects.toThrow(/in the future|outside/);
  });

  it('attempts are set on a draft only', async () => {
    const comp = await save(LEAD);
    await t.as(LEAD, `select public.set_competition_attempts($1, 3)`, [comp]);
    await expect(
      t.as(LEAD, `select public.set_competition_attempts($1, 30)`, [comp])
    ).rejects.toThrow(/between 1 and 20/);
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    await expect(
      t.as(LEAD, `select public.set_competition_attempts($1, 4)`, [comp])
    ).rejects.toThrow(/only a draft/);
    await expect(
      t.as(TEACHER, `select public.set_competition_attempts($1, 4)`, [comp])
    ).rejects.toThrow(/don't organise/);
  });

  it('entries per entrant follow the limit for the organiser (MOD-g4at)', async () => {
    const limit = (level: string, value: number, kind: string | null, o: string | null) =>
      t.as(
        ROOT,
        `select public.set_module_limit('competitions.entries_per_entrant', $1, $2, $3, null,
           null, $4, 'Testing entries per entrant')`,
        [level, kind, o, value]
      );
    const attempts = async (id: string) =>
      (
        await one(
          t.owner<{ n: number }>(
            `select max_attempts as n from public.competitions where id = $1`,
            [id]
          )
        )
      ).n;
    // Nothing set: today's 1 to 20, a new competition at 5.
    const before = await save(LEAD);
    expect(await attempts(before)).toBe(5);
    await t.as(LEAD, `select public.set_competition_attempts($1, 20)`, [before]);
    await expect(limit('platform', 21, null, null)).rejects.toThrow(/between 1 and 20/);

    // Tightened for one school: its organiser can't go above it, a new competition starts at it.
    await limit('organisation', 3, null, school);
    const comp = await save(LEAD);
    expect(await attempts(comp)).toBe(3);
    await expect(
      t.as(LEAD, `select public.set_competition_attempts($1, 4)`, [comp])
    ).rejects.toThrow(/at most 3 entries here/);
    await t.as(LEAD, `select public.set_competition_attempts($1, 2)`, [comp]);
    expect(await attempts(comp)).toBe(2);
    // A competition already set keeps its number; the other school isn't reached.
    expect(await attempts(before)).toBe(20);
    const other = await save(OTHER_LEAD, { org: otherSchool });
    expect(await attempts(other)).toBe(5);
    await t.as(OTHER_LEAD, `select public.set_competition_attempts($1, 12)`, [other]);

    // For a kind: every school, and the organisation's own value can't widen it.
    await limit('kind', 8, 'school', null);
    await expect(
      t.as(OTHER_LEAD, `select public.set_competition_attempts($1, 9)`, [other])
    ).rejects.toThrow(/at most 8 entries here/);
    await expect(limit('organisation', 10, null, otherSchool)).rejects.toThrow(/level above/);
  });

  it('events open at once follow the limit for the organiser (MOD-g4ax, migration 0519)', async () => {
    const limit = (level: string, value: number, kind: string | null, o: string | null) =>
      t.as(
        ROOT,
        `select public.set_module_limit('competitions.events_at_once', $1, $2, $3, null, null,
           $4, 'Testing events at once')`,
        [level, kind, o, value]
      );
    const open = (user: string, id: string) =>
      t.as(user, `select public.set_competition_status($1, 'open')`, [id]);
    // Nothing set: as many as today.
    const [a, b, c] = [await save(LEAD), await save(LEAD), await save(LEAD)];
    await open(LEAD, a);
    await open(LEAD, b);
    await expect(limit('platform', 1001, null, null)).rejects.toThrow(/between 1 and 1000/);

    // Two for this school: the third waits, in plain words; the two open stay open.
    await limit('organisation', 2, null, school);
    await expect(open(LEAD, c)).rejects.toThrow(/already has 2 events open at once/);
    // An open event can still be changed (it is already counted), and drafts don't count.
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [a]);
    // Tightened below what is open: nothing closes, nothing new opens.
    await limit('organisation', 1, null, school);
    const still = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.competitions where organisation_id = $1 and status = 'open'`,
      [school]
    );
    expect(still[0]?.n).toBe(2);
    await expect(open(LEAD, c)).rejects.toThrow(/already has 2 events open/);
    // Cancelling one frees a place once the count is under the value.
    await t.as(LEAD, `select public.set_competition_status($1, 'cancelled')`, [a]);
    await t.as(LEAD, `select public.set_competition_status($1, 'cancelled')`, [b]);
    await open(LEAD, c);

    // Another school isn't reached; a kind reaches every school, and can't be widened below it.
    const other = await save(OTHER_LEAD, { org: otherSchool });
    await open(OTHER_LEAD, other);
    await limit('kind', 1, 'school', null);
    const second = await save(OTHER_LEAD, { org: otherSchool });
    await expect(open(OTHER_LEAD, second)).rejects.toThrow(/already has 1 events open/);
    await expect(limit('organisation', 5, null, otherSchool)).rejects.toThrow(/level above/);
  });
});
