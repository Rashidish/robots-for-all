// The hackathon block (migration 0300; event builder EV-58, EV-k3e): the organiser's brief and
// hand-in window, learners' strengths for team forming inside their own class, and hand-ins
// through the submission kit only inside the window.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000014';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let school: string;
let klass: string;
let zee: string;
let amo: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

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
const handIn = (who: string, id: string, team: string) =>
  asLearner<{ v: number }>(who, `select public.hand_in_competition($1, $2, now(), $3, 1) as v`, [
    id,
    team,
    JSON.stringify([{ type: 'notes', prompt: 'made', body: 'An app that finds water.' }])
  ]).then((r) => r[0]?.v);
interface Hack {
  on: boolean;
  can_edit: boolean;
  brief: string | null;
  hand_in_open: boolean;
  my_strength: string | null;
  my_team: { name: string; handed_in: number } | null;
  classes: { name: string; learners: { nickname: string; strength: string | null }[] }[];
}
const hack = async (who: string, learner = false) => {
  const sql = `select public.event_hackathon($1) as v`;
  const rows = learner
    ? await asLearner<{ v: Hack | null }>(who, sql, [comp])
    : await t.as<{ v: Hack | null }>(who, sql, [comp]);
  return rows[0]?.v ?? null;
};
const save = (opens: number, closes: number, brief = 'Help a clinic find its supplies.') =>
  t.as(LEAD, `select public.save_hackathon($1, $2, $3::timestamptz, $4::timestamptz)`, [
    comp,
    brief,
    inDays(opens),
    inDays(closes)
  ]);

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
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [LEAD, TEACHER, STRANGER, PARENT]) await t.as(u, `select public.touch_adult()`);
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
      `select public.save_competition(null, $1, null, 'Health Hack',
         'Ideas for clinics.', 'robot_showcase'::public.competition_format, null,
         array['4-6'], $2::timestamptz, $3::timestamptz, 1, 3, 'own',
         'entrants'::public.competition_visibility) as id`,
      [school, inDays(-2), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
});

describe('the hackathon block (EV-58)', () => {
  it('the organiser sets the brief and window; learners pick strengths; the teacher sees them', async () => {
    await expect(
      t.as(STRANGER, `select public.save_hackathon($1, 'Hi', null, null)`, [comp])
    ).rejects.toThrow(/organiser/);
    await expect(save(-5, 1)).rejects.toThrow(/inside the event/);
    await expect(save(2, 1)).rejects.toThrow(/close after/);
    await save(-1, 3);
    expect(await hack(STRANGER)).toBeNull();
    expect((await hack(LEAD))?.brief).toBe('Help a clinic find its supplies.');

    await asLearner(zee, `select public.set_hackathon_strength($1, 'code')`, [comp]);
    await expect(
      asLearner(amo, `select public.set_hackathon_strength($1, 'sing')`, [comp])
    ).rejects.toThrow(/pick build/);
    const mine = await hack(zee, true);
    expect(mine?.my_strength).toBe('code');
    expect(mine?.classes).toEqual([]);
    const staff = await hack(TEACHER);
    expect(staff?.classes[0]?.learners).toEqual([
      { id: amo, nickname: 'Amo', strength: null, team: null },
      { id: zee, nickname: 'Zee', strength: 'code', team: null }
    ]);
    const listed = await one(
      asLearner<{ ids: string[] }>(zee, `select public.events_with_hackathon() as ids`)
    );
    expect(listed.ids).toEqual([comp]);
    const audit = await t.owner(`select 1 from public.audit_log where action = 'events.hackathon'`);
    expect(audit).toHaveLength(1);
  });

  it('teams hand in only inside the window and while the block is on', async () => {
    const { id: team } = await one(
      t.as<{ id: string }>(
        TEACHER,
        `select public.save_competition_team(null, $1, $2, 'Bolts', $3::uuid[]) as id`,
        [comp, klass, `{${zee},${amo}}`]
      )
    );
    // No window yet: not a hackathon, and not a remote build.
    await expect(handIn(zee, 'a'.repeat(32), team)).rejects.toThrow(/remote build challenge or/);
    await save(1, 3);
    await expect(handIn(zee, 'a'.repeat(32), team)).rejects.toThrow(/not open for hand-ins/);
    const soon = await asLearner<{ team: string }>(
      zee,
      `select team from public.my_remote_builds()`
    );
    expect(soon).toEqual([{ team: 'Bolts' }]);

    await save(-1, 3);
    expect(await handIn(zee, 'a'.repeat(32), team)).toBe(1);
    expect(await handIn(amo, 'b'.repeat(32), team)).toBe(2);
    expect((await hack(zee, true))?.my_team).toMatchObject({ name: 'Bolts', handed_in: 2 });
    expect((await hack(LEAD))?.hand_in_open).toBe(true);

    await t.owner(
      `update public.module_switches set is_on = false where module = 'event_hackathon'`
    );
    await expect(handIn(zee, 'c'.repeat(32), team)).rejects.toThrow(/remote build challenge or/);
    expect((await hack(LEAD))?.brief).toBeNull();
    await expect(save(-1, 3)).rejects.toThrow(/switched off/);
  });

  it('the organiser makes demo slots; a teacher books one for their own team', async () => {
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
    const bolts = await team('Bolts', [zee]);
    const nuts = await team('Nuts', [amo]);
    const make = (who: string, first: string, count: number) =>
      t.as(who, `select public.make_demo_slots($1, $2::timestamptz, 10, 5, $3, 'Main hall')`, [
        comp,
        first,
        count
      ]);
    await expect(make(TEACHER, inDays(1), 3)).rejects.toThrow(/organiser/);
    await expect(make(LEAD, inDays(20), 3)).rejects.toThrow(/inside the event/);
    await make(LEAD, inDays(1), 3);
    await expect(make(LEAD, inDays(1), 1)).rejects.toThrow(/overlap/);
    interface Slots {
      slots: { id: string; team: string | null; mine: boolean; team_id: string | null }[];
      teams: { name: string; booked: boolean }[];
    }
    const slots = async (who: string, learner = false) => {
      const sql = `select public.event_demo_slots($1) as v`;
      const rows = learner
        ? await asLearner<{ v: Slots | null }>(who, sql, [comp])
        : await t.as<{ v: Slots | null }>(who, sql, [comp]);
      return rows[0]?.v ?? null;
    };
    expect(await slots(STRANGER)).toBeNull();
    const list = await slots(TEACHER);
    expect(list?.slots).toHaveLength(3);
    expect(list?.teams.map((x) => x.name)).toEqual(['Bolts', 'Nuts']);
    const [first, second] = list?.slots ?? [];
    if (!first || !second) throw new Error('no slots');

    const book = (who: string, slot: string, team: string | null) =>
      t.as(who, `select public.book_demo_slot($1, $2)`, [slot, team]);
    await expect(book(STRANGER, first.id, bolts)).rejects.toThrow(/own class/);
    await book(TEACHER, first.id, bolts);
    await expect(book(TEACHER, first.id, nuts)).rejects.toThrow(/taken/);
    await expect(book(TEACHER, second.id, bolts)).rejects.toThrow(/already has/);
    await book(TEACHER, second.id, nuts);
    const seen = await slots(zee, true);
    expect(seen?.slots.map((s) => [s.team, s.mine, s.team_id])).toEqual([
      ['Bolts', true, null],
      ['Nuts', false, null],
      [null, false, null]
    ]);
    await book(TEACHER, second.id, null);
    expect((await slots(TEACHER))?.slots[1]?.team).toBeNull();
    await t.as(LEAD, `select public.delete_demo_slot($1)`, [first.id]);
    expect((await slots(LEAD))?.slots).toHaveLength(2);
  });
});
