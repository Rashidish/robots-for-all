// A project's documents handed in before the event (migration 0425; event builder EV-89,
// EV-SF-c2): a team member hands in pages, the abstract or the declaration through the submission
// kit; permission letters and ethics clearance are shown on the day only; the organiser and judges
// see the latest hand-in of each document beside the ticks, nobody else does.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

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
let car: string;
let docs: Record<string, string>;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = (n: number) => n.toString(16).padStart(32, '0');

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
const handIn = (
  who: string,
  sub: string,
  doc: string,
  o: { abstract?: string; declared?: boolean; files?: number } = {},
  stand = car
) =>
  asLearner<{ v: number }>(
    who,
    `select public.hand_in_stand_document($1, $2, $3, now(), $4, $5, $6) as v`,
    [sub, stand, doc, o.abstract ?? null, o.declared ?? null, o.files ?? null]
  ).then((r) => r[0]?.v);

interface Handed {
  version: number;
  pages: string[];
  expected: number;
  abstract: string | null;
  words: number | null;
  declared: boolean | null;
}
const exhibition = async (who: string) =>
  (
    await one(
      t.as<{ v: { stands: { id: string; handed: Record<string, Handed> | null }[] } | null }>(
        who,
        `select public.exhibition($1) as v`,
        [comp]
      )
    )
  ).v;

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
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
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
  ({ id: klass } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5A', '5-6', 'en') as id`, [
      school
    ])
  ));
  zee = await enrol('Zee');
  amo = await enrol('Amo');
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Science Expo', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [school]
    )
  ));
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    comp,
    JUDGE
  ]);
  const team = async (name: string, member: string) => {
    const { id: tid } = await one(
      t.owner<{ id: string }>(
        `insert into public.competition_teams (competition_id, class_id, name)
         values ($1, $2, $3) returning id`,
        [comp, klass, name]
      )
    );
    await t.owner(
      `insert into public.competition_team_members (team_id, competition_id, learner_id)
       values ($1, $2, $3)`,
      [tid, comp, member]
    );
    return tid;
  };
  const bolts = await team('Bolts', zee);
  await team('Nuts', amo);
  await t.as(LEAD, `select public.save_document_checklist($1, $2::jsonb)`, [
    comp,
    JSON.stringify([
      { kind: 'journal' },
      { kind: 'abstract' },
      { kind: 'plagiarism' },
      { kind: 'permission', where_needed: true },
      { name: 'Logbook' }
    ])
  ]);
  ({ id: car } = await one(
    t.as<{ id: string }>(LEAD, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
      comp,
      JSON.stringify({ name: 'Solar car', team: bolts })
    ])
  ));
  const ex = await one(
    t.as<{ v: { documents: { id: string; kind: string | null; name: string | null }[] } }>(
      LEAD,
      `select public.exhibition($1) as v`,
      [comp]
    )
  );
  docs = Object.fromEntries(ex.v.documents.map((d) => [d.kind ?? d.name ?? '', d.id]));
});

describe('documents handed in before the event (EV-SF-c2)', () => {
  it('a team member hands in each kind its own way; each hand-in again is a new version', async () => {
    expect(await handIn(zee, id(1), docs['journal'] ?? '', { files: 3 })).toBe(1);
    expect(await handIn(zee, id(1), docs['journal'] ?? '', { files: 3 })).toBe(1); // sent twice
    expect(await handIn(zee, id(2), docs['journal'] ?? '', { files: 2 })).toBe(2);
    expect(await handIn(zee, id(3), docs['Logbook'] ?? '', { files: 1 })).toBe(1);
    expect(
      await handIn(zee, id(4), docs['abstract'] ?? '', { abstract: 'We built a solar car.' })
    ).toBe(1);
    expect(await handIn(zee, id(5), docs['plagiarism'] ?? '', { declared: true })).toBe(1);

    await expect(handIn(zee, id(6), docs['journal'] ?? '', { files: 0 })).rejects.toThrow(
      /1 to 12 photos/
    );
    await expect(handIn(zee, id(6), docs['journal'] ?? '', { files: 13 })).rejects.toThrow(
      /1 to 12 photos/
    );
    await expect(
      handIn(zee, id(6), docs['abstract'] ?? '', { abstract: 'word '.repeat(251) })
    ).rejects.toThrow(/at most 250 words/);
    await expect(
      handIn(zee, id(6), docs['abstract'] ?? '', { abstract: 'ok', files: 1 })
    ).rejects.toThrow(/Type the abstract/);
    await expect(handIn(zee, id(6), docs['plagiarism'] ?? '', { declared: false })).rejects.toThrow(
      /Tick the declaration/
    );
    // Permission letters carry adults' names and signatures: shown on the day only.
    await expect(handIn(zee, id(6), docs['permission'] ?? '', { files: 1 })).rejects.toThrow(
      /on the day/
    );
    // Not in the project's team, or not on this event's list.
    await expect(handIn(amo, id(6), docs['journal'] ?? '', { files: 1 })).rejects.toThrow(
      /not in this project/
    );
    await expect(handIn(zee, id(6), car, { files: 1 })).rejects.toThrow(/not on the event/);

    const [row] = await t.owner<{ context: string; context_ref: string; learner_ids: string[] }>(
      `select context::text, context_ref, learner_ids from public.submissions where id = $1`,
      [id(2)]
    );
    expect(row).toEqual({ context: 'event_document', context_ref: car, learner_ids: [zee] });
  });

  it('the organiser and judges see the latest of each; the learner sees versions only', async () => {
    await handIn(zee, id(1), docs['journal'] ?? '', { files: 3 });
    await handIn(zee, id(2), docs['journal'] ?? '', { files: 2 });
    await handIn(zee, id(4), docs['abstract'] ?? '', { abstract: '  We built a solar car.  ' });
    await handIn(zee, id(5), docs['plagiarism'] ?? '', { declared: true });
    // A page that came in through the files service, and one waiting for its face check.
    await t.owner(
      `insert into public.submission_items (submission_id, type, position, object_key,
         content_type, bytes, sha256, face_check, description)
       values ($1, 'photo', 8, $2, 'image/webp', 100, $3, 'passed', 'Page 1'),
              ($1, 'photo', 9, $4, 'image/webp', 100, $3, 'off', 'Page 2')`,
      [
        id(2),
        `sub/${id(2)}/${'1'.repeat(8)}-1111-4111-8111-${'1'.repeat(12)}`,
        'f'.repeat(64),
        `sub/${id(2)}/${'2'.repeat(8)}-2222-4222-8222-${'2'.repeat(12)}`
      ]
    );
    for (const who of [LEAD, JUDGE]) {
      const handed = (await exhibition(who))?.stands[0]?.handed ?? {};
      expect(handed[docs['journal'] ?? '']).toMatchObject({
        version: 2,
        expected: 2,
        pages: [`sub/${id(2)}/${'1'.repeat(8)}-1111-4111-8111-${'1'.repeat(12)}`]
      });
      expect(handed[docs['abstract'] ?? '']).toMatchObject({
        abstract: 'We built a solar car.',
        words: 5
      });
      expect(handed[docs['plagiarism'] ?? '']).toMatchObject({ declared: true });
    }
    expect((await exhibition(STRANGER))?.stands[0]?.handed).toBeNull();

    // The organiser may open the pages (sees_submission), a stranger may not.
    const sees = async (who: string) =>
      (await one(t.as<{ v: boolean }>(who, `select public.sees_submission($1) as v`, [id(2)]))).v;
    expect(await sees(LEAD)).toBe(true);
    expect(await sees(JUDGE)).toBe(true);
    expect(await sees(STRANGER)).toBe(false);

    const mine = await one(
      asLearner<{
        v: { projects: { name: string; handed: Record<string, { version: number }> }[] };
      }>(zee, `select public.my_project_documents($1) as v`, [comp])
    );
    expect(mine.v.projects).toHaveLength(1);
    expect(mine.v.projects[0]?.handed[docs['journal'] ?? '']?.version).toBe(2);
    expect(JSON.stringify(mine.v)).not.toContain('sub/');
    expect(
      (
        await one(
          asLearner<{ v: unknown }>(amo, `select public.my_project_documents($1) as v`, [comp])
        )
      ).v
    ).toBeNull();
    expect(
      (await one(asLearner<{ v: string[] }>(zee, `select public.events_with_my_documents() as v`)))
        .v
    ).toEqual([comp]);
  });

  it('stops once results are published or locked, the event closes or the block is off', async () => {
    const journal = docs['journal'] ?? '';
    await t.owner(`update public.competitions set stand_results_at = now() where id = $1`, [comp]);
    await expect(handIn(zee, id(1), journal, { files: 1 })).rejects.toThrow(/not taking documents/);
    await t.owner(
      `update public.competitions set stand_results_at = null, closes_at = now() - interval '1 minute'
        where id = $1`,
      [comp]
    );
    await expect(handIn(zee, id(1), journal, { files: 1 })).rejects.toThrow(/not taking documents/);
    await t.owner(
      `update public.competitions set closes_at = now() + interval '9 days' where id = $1`,
      [comp]
    );
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_document_checklist' and kind = 'school'`
    );
    await expect(handIn(zee, id(1), journal, { files: 1 })).rejects.toThrow(/takes no documents/);
    expect(
      (
        await one(
          asLearner<{ v: unknown }>(zee, `select public.my_project_documents($1) as v`, [comp])
        )
      ).v
    ).toBeNull();
  });
});
