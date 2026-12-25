// Projects from different schools (migration 0460; event builder EV-93, EV-SF-g2c): the team's
// teacher gives a one-time partner code, a teacher at another verified school adds one of their
// own learners with it; each sees only the team's name and members' nicknames and grades.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const LEAD_A = '00000000-0000-4000-8000-000000000011';
const TEACHER_A = '00000000-0000-4000-8000-000000000012';
const LEAD_B = '00000000-0000-4000-8000-000000000013';
const TEACHER_B = '00000000-0000-4000-8000-000000000014';
const STRANGER = '00000000-0000-4000-8000-000000000015';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let schoolB: string;
let classA: string;
let classB: string;
let fair: string;
let team: string;
let zee: string;
let amo: string;
let lu: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const val = async <T>(who: string, sql: string, params: unknown[] = []) =>
  (await one(t.as<{ v: T }>(who, sql, params))).v;

interface Partnered {
  team: string;
  name: string;
  made_here: boolean;
  code: string | null;
  full: boolean;
  members: { nickname: string; grade: number; partner: boolean; yours: boolean }[];
}
const mine = (who: string) => val<Partnered[]>(who, `select public.my_team_partners() as v`);

async function enrol(teacher: string, klass: string, name: string, grade: number) {
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(teacher, `select enrol_token from public.classes where id = $1`, [
      klass
    ])
  );
  return (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, $3, 'robot', 'en', $4, 'female') as id`,
        [enrol_token, name, grade, NOTICE]
      )
    )
  ).id;
}

beforeEach(async () => {
  t = await TestDb.create({
    [LEAD_A]: 'lead-a@example.org',
    [TEACHER_A]: 'teacher-a@example.org',
    [LEAD_B]: 'lead-b@example.org',
    [TEACHER_B]: 'teacher-b@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [LEAD_A, TEACHER_A, LEAD_B, TEACHER_B, STRANGER, PARENT]) {
    await t.as(u, `select public.touch_adult()`);
  }
  const school = async (lead: string, teacher: string, name: string, phone: string) => {
    const { id } = await one(
      t.as<{ id: string }>(
        lead,
        `select public.register_organisation('school', $1, 'Gauteng', $2, null) as id`,
        [name, phone]
      )
    );
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email'
        where id = $1`,
      [id]
    );
    await t.as(lead, `select public.add_staff($1, $2, 'teacher')`, [id, teacher]);
    return id;
  };
  const schoolA = await school(LEAD_A, TEACHER_A, 'Sunrise Primary', '700111222');
  schoolB = await school(LEAD_B, TEACHER_B, 'Hillside Primary', '700111333');
  ({ id: classA } = await one(
    t.as<{ id: string }>(
      TEACHER_A,
      `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`,
      [schoolA]
    )
  ));
  ({ id: classB } = await one(
    t.as<{ id: string }>(
      TEACHER_B,
      `select public.create_class($1, 'Grade 6C', '5-6', 'en') as id`,
      [schoolB]
    )
  ));
  zee = await enrol(TEACHER_A, classA, 'Zee', 5);
  amo = await enrol(TEACHER_B, classB, 'Amo', 6);
  lu = await enrol(TEACHER_B, classB, 'Lu', 6);
  ({ id: fair } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility, entry, team_min, team_max)
       values ($1, 'Science fair', 'robot_showcase', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public', 'open', 1, 2)
       returning id`,
      [schoolA]
    )
  ));
  team = await val<string>(
    TEACHER_A,
    `select public.save_competition_team(null, $1, $2, 'Solar car', array[$3]::uuid[]) as v`,
    [fair, classA, zee]
  );
});

const code = () => val<string>(TEACHER_A, `select public.make_team_partner_code($1) as v`, [team]);
const join = (who: string, c: string, klass: string, learner: string) =>
  t.as(who, `select public.join_team_partner($1, $2, $3)`, [c, klass, learner]);

describe('projects from different schools (EV-93)', () => {
  it('a teacher at another school adds one learner with the team’s code', async () => {
    await expect(
      t.as(TEACHER_B, `select public.make_team_partner_code($1)`, [team])
    ).rejects.toThrow(/don't teach/);
    const c = await code();
    expect(c).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$/);
    expect((await mine(TEACHER_A))[0]?.code).toBe(c);
    expect(
      await val(TEACHER_B, `select public.team_partner_event($1) as v`, [c.toLowerCase()])
    ).toEqual({ competition: fair, event: 'Science fair', team: 'Solar car' });
    expect(await val(STRANGER, `select public.team_partner_event($1) as v`, [c])).toBeNull();
    await expect(join(STRANGER, c, classB, amo)).rejects.toThrow(/don't teach/);
    await expect(join(TEACHER_A, c, classA, zee)).rejects.toThrow(/made the team/);
    await expect(join(TEACHER_B, 'NOPE1234', classB, amo)).rejects.toThrow(/no such partner/);
    await join(TEACHER_B, c.toLowerCase(), classB, amo);

    const a = await mine(TEACHER_A);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ name: 'Solar car', made_here: true, code: null, full: true });
    expect(a[0]?.members).toEqual([
      expect.objectContaining({ nickname: 'Zee', grade: 5, partner: false, yours: true }),
      expect.objectContaining({ nickname: 'Amo', grade: 6, partner: true, yours: false })
    ]);
    const b = await mine(TEACHER_B);
    expect(b[0]).toMatchObject({ made_here: false, code: null });
    expect(b[0]?.members.map((m) => [m.nickname, m.yours])).toEqual([
      ['Zee', false],
      ['Amo', true]
    ]);
    // Nothing about the other class or school.
    expect(JSON.stringify(b)).not.toMatch(/Grade 5A|Sunrise/);
    expect(await mine(STRANGER)).toEqual([]);

    // The code is used once; the team is full.
    await expect(join(TEACHER_B, c, classB, lu)).rejects.toThrow(/no such partner/);
    await expect(code()).rejects.toThrow(/full/);
    const [audit] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action like 'events.team_partner_%'`
    );
    expect(audit?.n).toBe(2);
  });

  it('checks the learner’s class, one team per learner and verified schools', async () => {
    const c = await code();
    await expect(join(TEACHER_B, c, classB, zee)).rejects.toThrow(/in your class/);
    await t.owner(
      `update public.organisations set verified_at = null, verified_route = null
                    where id = $1`,
      [schoolB]
    );
    await expect(join(TEACHER_B, c, classB, amo)).rejects.toThrow(/verified/);
    await t.owner(
      `update public.organisations set verified_at = now(), verified_route = 'official_email'
        where id = $1`,
      [schoolB]
    );
    await t.as(TEACHER_B, `select public.save_competition_team(null, $1, $2, 'Kites', $3)`, [
      fair,
      classB,
      [amo]
    ]);
    await expect(join(TEACHER_B, c, classB, amo)).rejects.toThrow(/only one team/);
    await join(TEACHER_B, c, classB, lu);
  });

  it('keeps partners when the team changes; either teacher removes one until entered', async () => {
    await join(TEACHER_B, await code(), classB, amo);
    await t.as(TEACHER_A, `select public.save_competition_team($1, $2, $3, 'Solar cars', $4)`, [
      team,
      fair,
      classA,
      [zee]
    ]);
    const [{ n } = { n: 0 }] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.competition_team_members where team_id = $1`,
      [team]
    );
    expect(n).toBe(2);
    await expect(
      t.as(STRANGER, `select public.leave_team_partner($1, $2)`, [team, amo])
    ).rejects.toThrow(/either class/);
    await t.as(TEACHER_B, `select public.leave_team_partner($1, $2)`, [team, amo]);
    expect(await mine(TEACHER_B)).toEqual([]);
    expect((await mine(TEACHER_A))[0]).toBeUndefined();

    await join(TEACHER_B, await code(), classB, amo);
    await t.owner(
      `insert into public.competition_entries (competition_id, learner_id, team_id, world_id,
         saved_at, program_hash, program, status, time_ms, score, report, random_seed, calls, inputs)
       values ($1, $2, $3, 'rhino-patrol', now(), 'abc', 'print(1)', 'done', 10000, 5, '{}'::jsonb,
         1, '[]'::jsonb, '[]'::jsonb)`,
      [fair, zee, team]
    );
    await expect(
      t.as(TEACHER_A, `select public.leave_team_partner($1, $2)`, [team, amo])
    ).rejects.toThrow(/has entered/);
    await expect(code()).rejects.toThrow(/has entered/);
  });
});
