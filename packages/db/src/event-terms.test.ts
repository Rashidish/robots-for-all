// Event builder EV-f part 3d (migration 0117): our event terms, published by the owner after the
// lawyer; an organiser's extra terms while the event is a draft; every adult who registers a team
// accepts the current versions first, checked by the server. Nothing is asked before the first
// version is published.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let comp: string;
let klass: string;
let zee: string;
let amo: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const TERMS = 'Teams play fairly, follow the referees and keep each other safe at the venue.';

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER]) await t.as(u, `select public.touch_adult()`);
  const { id: school } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('school', 'Sunrise Primary', 'Gauteng', '700111222', null) as id`
    )
  );
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_competition(null, $1, null, 'Robot Sprint', 'A timed run for schools.',
         'robot_timed', null, array['4-6'], $2::timestamptz, $3::timestamptz, 1, 3, 'own',
         'entrants') as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  const learner = async (nickname: string) => {
    const { id } = await one(
      t.owner<{ id: string }>(
        `insert into public.learners (nickname, avatar, grade) values ($1, 'robot', 5) returning id`,
        [nickname]
      )
    );
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      klass,
      id
    ]);
    return id;
  };
  zee = await learner('Zee');
  amo = await learner('Amo');
});

const team = (name: string, members: string[]) =>
  t.as(TEACHER, `select public.save_competition_team(null, $1, $2, $3, $4::uuid[])`, [
    comp,
    klass,
    name,
    `{${members.join(',')}}`
  ]);
const terms = (user = TEACHER) =>
  one(
    t.as<{
      x: {
        version: number | null;
        body: string | null;
        extra: string | null;
        extra_version: number;
        accepted: boolean;
      };
    }>(user, `select public.event_terms_for($1) as x`, [comp])
  ).then((r) => r.x);

describe('event terms (EV-f part 3d, migration 0117)', () => {
  it('nothing is asked before the owner publishes a version', async () => {
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    expect(await terms()).toMatchObject({ version: null, accepted: true });
    await team('Bolts', [zee]);
  });

  it('the owner publishes after the lawyer; teachers accept the current versions first', async () => {
    await expect(
      t.as(LEAD, `select public.publish_event_terms($1, 'Signed off.')`, [TERMS])
    ).rejects.toThrow(/only the owner/);
    await expect(t.as(ROOT, `select public.publish_event_terms($1, '')`, [TERMS])).rejects.toThrow(
      /lawyer/
    );
    expect(
      await one(
        t.as<{ v: number }>(ROOT, `select public.publish_event_terms($1, $2) as v`, [
          TERMS,
          'Signed off by the lawyer, 7 December.'
        ])
      )
    ).toEqual({ v: 1 });

    // The organiser's extra terms, only while the event is a draft.
    await expect(
      t.as(TEACHER, `select public.set_competition_extra_terms($1, $2)`, [comp, 'x'.repeat(30)])
    ).rejects.toThrow(/organisers/);
    await t.as(LEAD, `select public.set_competition_extra_terms($1, $2)`, [
      comp,
      'Photos may be shared by the outside body on its website.'
    ]);
    await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
    await expect(
      t.as(LEAD, `select public.set_competition_extra_terms($1, null)`, [comp])
    ).rejects.toThrow(/before the competition opens/);

    const x = await terms();
    expect(x).toMatchObject({ version: 1, body: TERMS, extra_version: 1, accepted: false });
    await expect(team('Bolts', [zee])).rejects.toThrow(/terms and conditions first/);
    await expect(
      t.as(TEACHER, `select public.accept_event_terms($1, 1, 0)`, [comp])
    ).rejects.toThrow(/changed/);
    await t.as(TEACHER, `select public.accept_event_terms($1, 1, 1)`, [comp]);
    expect((await terms()).accepted).toBe(true);
    await team('Bolts', [zee]);

    // A new version means accepting again before the next new team.
    await t.as(ROOT, `select public.publish_event_terms($1, 'Signed off again.')`, [
      `${TERMS} Updated.`
    ]);
    expect((await terms()).accepted).toBe(false);
    await expect(team('Nuts', [amo])).rejects.toThrow(/terms and conditions first/);
    await t.as(TEACHER, `select public.accept_event_terms($1, 2, 1)`, [comp]);
    await team('Nuts', [amo]);

    const history = await t.as<{ version: number; accepted: number }>(
      ROOT,
      `select version, accepted from public.event_terms_history()`
    );
    expect(history).toEqual([
      { version: 2, accepted: 1 },
      { version: 1, accepted: 1 }
    ]);
    await expect(t.as(LEAD, `select * from public.event_terms_history()`)).rejects.toThrow(
      /only the owner/
    );
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.%terms%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.terms_published',
      'events.extra_terms',
      'events.terms_published'
    ]);
  });
});
