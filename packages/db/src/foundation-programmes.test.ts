// Foundations FO-b1 (migration 0162; docs/specs/foundations.md FO-6 to FO-9): programmes of
// lessons in order with pacing and notes, assigned to centres and classes, the admin only, every
// change in the foundation's audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const EDITOR = '00000000-0000-4000-8000-000000000032';
const FACILITATOR = '00000000-0000-4000-8000-000000000033';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const TEACHER = '00000000-0000-4000-8000-000000000035';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
};
const register = (opts?: { mfa?: boolean }) =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
         null, 'NPO-987-654', true) as id`,
      [],
      opts
    )
  ).then((r) => r.id);
const verify = (org: string) =>
  t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
const invite = (org: string, role: string, opts?: { mfa?: boolean }) =>
  one(
    t.as<{ token: string }>(
      LEAD,
      `select public.create_staff_invitation($1, $2::public.staff_role) as token`,
      [org, role],
      opts
    )
  ).then((r) => r.token);
const accept = (user: string, token: string, opts?: { mfa?: boolean }) =>
  t.as(user, `select public.accept_staff_invitation($1)`, [token], opts);
const centre = (org: string, name = 'Soweto Centre') =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_foundation_centre($1, null, $2, 'Gauteng', 'township') as id`,
      [org, name]
    )
  ).then((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [EDITOR]: 'editor@example.org',
    [FACILITATOR]: 'facilitator@example.org',
    [VERIFIER]: 'verifier@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, EDITOR, FACILITATOR, TEACHER])
    await t.as(u, `select public.touch_adult()`);
});

const classIn = (centreId: string, name: string) =>
  one(
    t.as<{ id: string }>(LEAD, `select public.create_centre_class($1, $2, '5-6', 'en') as id`, [
      centreId,
      name
    ])
  ).then((r) => r.id);
const programme = (org: string, length = 4, name = 'Robotics Year 1') =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_foundation_programme($1, null, $2, '5-6', 'terms', $3) as id`,
      [org, name, length]
    )
  ).then((r) => r.id);
const lessons = (p: string, items: unknown, opts?: { mfa?: boolean }) =>
  t.as(
    LEAD,
    `select public.set_programme_lessons($1, $2::jsonb)`,
    [p, JSON.stringify(items)],
    opts
  );
const ready = async () => {
  await switchOn();
  const org = await register();
  await verify(org);
  return org;
};

describe('foundation programmes (FO-b1, migration 0162)', () => {
  it('the admin builds a programme: lessons in order, terms and notes', async () => {
    const org = await ready();
    const p = await programme(org);
    await lessons(p, [
      { lesson_id: 'p1-crank-01', slot: 1, note: 'Bring cereal boxes.' },
      { lesson_id: 'p1-gear-01', slot: 2, note: '  ' },
      { lesson_id: 'p2-mcu-01', slot: null }
    ]);
    expect(
      await t.as(
        LEAD,
        `select position, lesson_id, slot, note from public.foundation_programme_lessons
          where programme_id = $1 order by position`,
        [p]
      )
    ).toEqual([
      { position: 1, lesson_id: 'p1-crank-01', slot: 1, note: 'Bring cereal boxes.' },
      { position: 2, lesson_id: 'p1-gear-01', slot: 2, note: null },
      { position: 3, lesson_id: 'p2-mcu-01', slot: null, note: null }
    ]);
    // A slot after the programme ends, a lesson twice, or a bad id is refused.
    await expect(lessons(p, [{ lesson_id: 'p1-crank-01', slot: 5 }])).rejects.toThrow(
      /after the programme ends/
    );
    await expect(
      lessons(p, [{ lesson_id: 'p1-crank-01' }, { lesson_id: 'p1-crank-01' }])
    ).rejects.toThrow(/duplicate key/);
    await expect(lessons(p, [{ lesson_id: '../etc' }])).rejects.toThrow(/check constraint/);
    // Shortening the programme clears slots past its end.
    await t.as(
      LEAD,
      `select public.save_foundation_programme($1, $2, 'Robotics Year 1', '5-6', 'terms', 1)`,
      [org, p]
    );
    expect(
      await t.as(
        LEAD,
        `select slot from public.foundation_programme_lessons where programme_id = $1 order by position`,
        [p]
      )
    ).toEqual([{ slot: 1 }, { slot: null }, { slot: null }]);
    // Terms run 1–4; weeks up to 52.
    await expect(programme(org, 5, 'Too long')).rejects.toThrow(/check constraint/);
  });

  it('only the admin with an authenticator app; staff can read; others see nothing', async () => {
    const org = await ready();
    const p = await programme(org);
    await expect(lessons(p, [], { mfa: false })).rejects.toThrow(/authenticator app/);
    await accept(FACILITATOR, await invite(org, 'facilitator'), { mfa: false });
    await expect(
      t.as(FACILITATOR, `select public.set_programme_lessons($1, '[]'::jsonb)`, [p], { mfa: false })
    ).rejects.toThrow(/only the foundation's admin/);
    expect(
      await t.as(FACILITATOR, `select name from public.foundation_programmes`, [], { mfa: false })
    ).toEqual([{ name: 'Robotics Year 1' }]);
    expect(await t.as(TEACHER, `select name from public.foundation_programmes`)).toEqual([]);
  });

  it('is assigned to a centre or a class, one programme each, and a class follows its own first', async () => {
    const org = await ready();
    const c1 = await centre(org);
    const k1 = await classIn(c1, 'Saturday robots');
    const k2 = await classIn(c1, 'Weekday robots');
    const p1 = await programme(org);
    const p2 = await programme(org, 2, 'Robotics Year 2');
    await t.as(LEAD, `select public.assign_programme($1, $2, null)`, [p1, c1]);
    await t.as(LEAD, `select public.assign_programme($1, null, $2)`, [p2, k2]);
    const follows = async (k: string) =>
      (await one(t.owner<{ p: string | null }>(`select public.class_programme($1) as p`, [k]))).p;
    expect(await follows(k1)).toBe(p1);
    expect(await follows(k2)).toBe(p2);
    // Re-assigning the centre replaces its programme.
    await t.as(LEAD, `select public.assign_programme($1, $2, null)`, [p2, c1]);
    expect(await follows(k1)).toBe(p2);
    await expect(
      t.as(LEAD, `select public.assign_programme($1, $2, $3)`, [p1, c1, k1])
    ).rejects.toThrow(/a centre or a class/);
    // Another organisation's class can't be assigned.
    await t.as(
      TEACHER,
      `select public.register_organisation('club', 'Chess and Robots', 'Gauteng', null, null, false)`
    );
    const other = await one(
      t.owner<{ id: string }>(`select id from public.organisations where kind = 'club'`)
    );
    await expect(
      t.as(LEAD, `select public.assign_programme($1, $2, null)`, [p1, other.id])
    ).rejects.toThrow(/not in this foundation/);
    // Removing a programme removes its assignments; classes stay.
    await t.as(LEAD, `select public.remove_foundation_programme($1)`, [p2]);
    expect(await follows(k1)).toBeNull();
    expect(await follows(k2)).toBeNull();
    expect(
      (await t.as(LEAD, `select id from public.classes where organisation_id = $1`, [org])).length
    ).toBe(2);
  });

  it('writes every change to the foundation audit log', async () => {
    const org = await ready();
    const c1 = await centre(org);
    const p = await programme(org);
    await lessons(p, [{ lesson_id: 'p1-crank-01' }]);
    await t.as(LEAD, `select public.assign_programme($1, $2, null)`, [p, c1]);
    const assignment = await one(
      t.as<{ id: string }>(LEAD, `select id from public.foundation_programme_assignments`)
    );
    await t.as(LEAD, `select public.unassign_programme($1)`, [assignment.id]);
    await t.as(LEAD, `select public.remove_foundation_programme($1)`, [p]);
    const actions = (
      await t.as<{ action: string }>(LEAD, `select action from public.foundation_audit($1)`, [org])
    ).map((r) => r.action);
    for (const action of [
      'foundation.programme_saved',
      'foundation.programme_lessons',
      'foundation.programme_assigned',
      'foundation.programme_unassigned',
      'foundation.programme_removed'
    ])
      expect(actions).toContain(action);
  });
});
