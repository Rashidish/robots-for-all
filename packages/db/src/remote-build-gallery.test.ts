// Remote build challenges, the gallery (submissions SUB-4d4, migration 0257): builds shown to
// anyone only after a person reviews each entry, behind its legal switch, the organiser's choice
// and every member's parent's consent.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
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
let bolts: string;
let nuts: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const ID1 = 'a'.repeat(32);
const ID2 = 'b'.repeat(32);
const ID3 = 'c'.repeat(32);
const SHA = 'f'.repeat(64);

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
const handIn = (who: string, id: string, team: string, files = 2) =>
  asLearner<{ v: number }>(who, `select public.hand_in_competition($1, $2, now(), $3, $4) as v`, [
    id,
    team,
    JSON.stringify([{ type: 'notes', prompt: 'made', body: 'We used two gears.' }]),
    files
  ]).then((r) => r[0]?.v);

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
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.owner(
    `insert into public.volunteer_training (user_id, role, version)
     select u.id, r, 1 from auth.users u
      cross join unnest(array['judge', 'referee', 'inspector', 'scorekeeper']) r`
  );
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
  await t.as(LEAD, `select public.add_staff($1, $2, 'teacher')`, [school, JUDGE]);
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
      `select public.save_competition(null, $1, null, 'Cardboard Build Cup',
         'Build a moving animal from cardboard.', 'build_remote'::public.competition_format, null,
         array['4-6'], $2::timestamptz, $3::timestamptz, 1, 3, 'own',
         'public'::public.competition_visibility) as id`,
      [school, inDays(-1), inDays(10)]
    )
  ));
  await t.as(LEAD, `select public.set_competition_status($1, 'open')`, [comp]);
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
  bolts = await team('Bolts', [zee]);
  nuts = await team('Nuts', [amo]);
});

const switchOn = async () => {
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('remote_build_gallery', $1)`, [
    'Signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('remote_build_gallery', true)`);
};
const consent = (l: string, on = true) =>
  t.as(PARENT, `select public.set_build_gallery_consent($1, $2, '1.0')`, [l, on]);
const close = () =>
  t.owner(
    `update public.competitions set opens_at = now() - interval '3 days',
       closes_at = now() - interval '1 hour' where id = $1`,
    [comp]
  );
async function photo(who: string, id: string, face = 'passed') {
  const [row] = await asLearner<{ ticket: string }>(
    who,
    `select public.begin_upload($1, 'photo', 9, 'image/webp', 1000, $2,
       jsonb_build_object('face_check', $3::text, 'description', 'Our build')) as ticket`,
    [id, SHA, face]
  );
  const key = `sub/${id}/${row?.ticket ?? ''}`;
  await t.service(`select public.finish_upload($1, $2)`, [row?.ticket, key]);
  const item = await one(
    t.owner<{ id: string }>(`select id from public.submission_items where object_key = $1`, [key])
  );
  return { key, item: item.id };
}
interface Entry {
  entry: string;
  photos: string[];
  notes: string[];
}
const gallery = () => t.anon<Entry>(`select * from public.competition_gallery_public($1)`, [comp]);
const review = (show: boolean, photos: string[], notes = true, checked = true, who = LEAD) =>
  t.as(who, `select public.review_gallery_entry($1, $2, $3, $4::uuid[], $5, $6)`, [
    comp,
    bolts,
    show,
    `{${photos.join(',')}}`,
    notes,
    checked
  ]);
const file = (entry: string, item: string) =>
  t.service<{ k: string | null }>(`select public.gallery_public_file($1, $2) as k`, [entry, item]);

describe('the remote build gallery (SUB-4d4)', () => {
  it('shows an entry only after a person reviews it, with every rule on', async () => {
    await handIn(zee, ID1, bolts, 1);
    const { key, item } = await photo(zee, ID1);
    // Before hand-ins close, nobody reviews.
    await expect(review(true, [item])).rejects.toThrow(/after hand-ins close/);
    await close();
    // Only the organisers review and switch the gallery on.
    await expect(review(true, [item], true, true, STRANGER)).rejects.toThrow(/organisers/);
    await expect(
      t.as(STRANGER, `select public.set_competition_gallery($1, true)`, [comp])
    ).rejects.toThrow(/organisers/);
    // A person must say they checked, and every member needs a parent's consent.
    await expect(review(true, [item], true, false)).rejects.toThrow(/check the photos/);
    await expect(review(true, [item])).rejects.toThrow(/consent/);
    await consent(zee);
    await review(true, [item]);
    const [queued] = await t.as<{ reviewed: boolean; shown: boolean; consent: boolean }>(
      LEAD,
      `select reviewed, shown, consent from public.competition_gallery_queue($1)`,
      [comp]
    );
    expect(queued).toEqual({ reviewed: true, shown: true, consent: true });
    // Reviewed, but the legal switch and the organiser's choice are still off.
    expect(await gallery()).toEqual([]);
    await switchOn();
    expect(await gallery()).toEqual([]);
    await t.as(LEAD, `select public.set_competition_gallery($1, true)`, [comp]);
    expect(await t.as(LEAD, `select * from public.competition_gallery_state($1)`, [comp])).toEqual([
      { gallery_on: true, public_challenge: true, legal_on: true, closed: true }
    ]);
    const [entry, ...more] = await gallery();
    expect(more).toEqual([]);
    expect(entry).toEqual({ entry: ID1, photos: [item], notes: ['We used two gears.'] });
    // Nothing names the team, its members or the school.
    expect(JSON.stringify(entry)).not.toMatch(/Bolts|Zee|Sunrise/);
    expect(await file(ID1, item)).toEqual([{ k: key }]);
    // A parent withdrawing consent takes it down at once.
    await consent(zee, false);
    expect(await gallery()).toEqual([]);
    expect(await file(ID1, item)).toEqual([{ k: null }]);
    await consent(zee);
    expect(await gallery()).toHaveLength(1);
    // Taken down by the organiser; a review again puts it back.
    await t.as(LEAD, `select public.remove_gallery_entry($1, $2)`, [comp, bolts]);
    expect(await gallery()).toEqual([]);
    await review(true, [item], false);
    expect(await gallery()).toEqual([{ entry: ID1, photos: [item], notes: [] }]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'competition.gallery%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'competition.gallery_review',
      'competition.gallery_switch',
      'competition.gallery_remove',
      'competition.gallery_review'
    ]);
  });

  it('never shows a declined entry, an unchecked photo or a photo from another hand-in', async () => {
    await handIn(zee, ID1, bolts, 1);
    const { item } = await photo(zee, ID1);
    await handIn(amo, ID2, nuts, 1);
    const other = await photo(amo, ID2);
    await close();
    await consent(zee);
    await switchOn();
    await t.as(LEAD, `select public.set_competition_gallery($1, true)`, [comp]);
    await expect(review(true, [other.item])).rejects.toThrow(/latest hand-in/);
    await expect(review(true, [])).rejects.toThrow(/one to four/);
    await review(false, [item]);
    expect(await gallery()).toEqual([]);
    expect(await file(ID1, item)).toEqual([{ k: null }]);
    // Photos taken as they were, with the face check off, never qualify.
    await t.owner(`update public.submission_items set face_check = 'off' where id = $1`, [item]);
    await expect(review(true, [item])).rejects.toThrow(/latest hand-in/);
  });

  it('needs a challenge everyone can see, and remote builds only', async () => {
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    await expect(
      t.as(LEAD, `select public.set_competition_gallery($1, true)`, [comp])
    ).rejects.toThrow(/everyone can see/);
    await t.as(LEAD, `select public.set_competition_gallery($1, false)`, [comp]);
  });

  it('lets a parent see and change their children’s gallery consent', async () => {
    expect(
      await t.as(PARENT, `select learner_id, gallery_on from public.my_children_build_gallery()`)
    ).toEqual(
      expect.arrayContaining([
        { learner_id: zee, gallery_on: false },
        { learner_id: amo, gallery_on: false }
      ])
    );
    await consent(amo);
    expect(
      await t.as(
        PARENT,
        `select gallery_on from public.my_children_build_gallery() where learner_id = $1`,
        [amo]
      )
    ).toEqual([{ gallery_on: true }]);
    await expect(
      t.as(STRANGER, `select public.set_build_gallery_consent($1, true, '1.0')`, [zee])
    ).rejects.toThrow(/parent or guardian/);
  });
});
