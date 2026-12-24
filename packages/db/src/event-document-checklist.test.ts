// The document checklist (migration 0419; event builder EV-89, EV-SF-c1): the organiser picks the
// documents each project brings, the organiser and judges tick each present, missing or not
// needed at project approval, and only they see the ticks.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const JUDGE = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Doc {
  id: string;
  kind: string | null;
  name: string | null;
  where_needed: boolean;
}
interface Exhibition {
  docs_on: boolean;
  documents: Doc[];
  stands: { id: string; name: string; docs: Record<string, string> | null }[];
}
const show = async (who: string | null) => {
  const sql = `select public.exhibition($1) as v`;
  const rows = who
    ? await t.as<{ v: Exhibition | null }>(who, sql, [comp])
    : await t.anon<{ v: Exhibition | null }>(sql, [comp]);
  return rows[0]?.v ?? null;
};
const save = (items: unknown, who = LEAD) =>
  t.as(who, `select public.save_document_checklist($1, $2::jsonb)`, [comp, JSON.stringify(items)]);
const tick = (stand: string, doc: string, state: string | null, who = JUDGE) =>
  t.as(who, `select public.tick_stand_document($1, $2, $3)`, [stand, doc, state]);
const DEFAULTS = [
  { kind: 'journal' },
  { kind: 'research_plan' },
  { kind: 'report' },
  { kind: 'abstract' },
  { kind: 'plagiarism' },
  { kind: 'permission', where_needed: true },
  { kind: 'ethics', where_needed: true }
];

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [JUDGE]: 'judge@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, JUDGE, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Science Expo', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  await t.owner(`insert into public.competition_judges (competition_id, user_id) values ($1, $2)`, [
    comp,
    JUDGE
  ]);
});

const stand = async (name: string) =>
  (
    await one(
      t.as<{ id: string }>(LEAD, `select public.save_event_stand($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify({ name })
      ])
    )
  ).id;

describe('the document checklist (EV-89)', () => {
  it('only the organiser sets it, checked by the database', async () => {
    await expect(save(DEFAULTS, JUDGE)).rejects.toThrow(/organiser/);
    await expect(save(DEFAULTS, STRANGER)).rejects.toThrow(/organiser/);
    await expect(save([{ kind: 'diary' }])).rejects.toThrow(/no such document kind/);
    await expect(save([{ kind: 'report', name: 'Report' }])).rejects.toThrow(/listed kind/);
    await expect(save([{ name: 'x' }])).rejects.toThrow(/2 to 60/);
    await expect(save([{ kind: 'report' }, { kind: 'report' }])).rejects.toThrow(/once/);
    await expect(
      save(Array.from({ length: 13 }, (_, i) => ({ name: `Doc ${i}` })))
    ).rejects.toThrow(/at most 12/);
    await save([...DEFAULTS, { name: 'Logbook photos' }]);
    const ex = await show(null);
    expect(ex?.docs_on).toBe(true);
    expect(ex?.documents.map((d) => d.kind ?? d.name)).toEqual([
      'journal',
      'research_plan',
      'report',
      'abstract',
      'plagiarism',
      'permission',
      'ethics',
      'Logbook photos'
    ]);
    expect(ex?.documents.find((d) => d.kind === 'ethics')?.where_needed).toBe(true);
    const [audit] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'events.document_checklist'`
    );
    expect(audit?.n).toBe(1);
  });

  it('judges and the organiser tick at project approval; only they see the ticks', async () => {
    await save(DEFAULTS);
    const car = await stand('Solar car');
    const docs = (await show(LEAD))?.documents ?? [];
    const id = (kind: string) => docs.find((d) => d.kind === kind)?.id ?? '';
    await tick(car, id('journal'), 'present');
    await tick(car, id('abstract'), 'missing', LEAD);
    await tick(car, id('ethics'), 'not_needed');
    await expect(tick(car, id('report'), 'not_needed')).rejects.toThrow(/always needed/);
    await expect(tick(car, id('report'), 'lost')).rejects.toThrow(/present, missing/);
    await expect(tick(car, id('report'), 'present', STRANGER)).rejects.toThrow(
      /organiser and judges/
    );
    expect((await show(JUDGE))?.stands[0]?.docs).toEqual({
      [id('journal')]: 'present',
      [id('abstract')]: 'missing',
      [id('ethics')]: 'not_needed'
    });
    expect((await show(STRANGER))?.stands[0]?.docs).toBeNull();
    expect((await show(null))?.stands[0]?.docs).toBeNull();
    await tick(car, id('abstract'), null);
    expect(Object.keys((await show(LEAD))?.stands[0]?.docs ?? {})).toHaveLength(2);

    // Keeping a document keeps its ticks; dropping one drops them; always needed clears "not needed".
    await save([{ kind: 'journal' }, { kind: 'ethics' }]);
    expect((await show(LEAD))?.stands[0]?.docs).toEqual({ [id('journal')]: 'present' });
  });

  it('is off with its module off', async () => {
    await save(DEFAULTS);
    const car = await stand('Solar car');
    const doc = (await show(LEAD))?.documents[0]?.id ?? '';
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_document_checklist' and kind = 'club'`
    );
    await expect(save(DEFAULTS)).rejects.toThrow(/switched off/);
    await expect(tick(car, doc, 'present')).rejects.toThrow(/switched off/);
    const off = await show(LEAD);
    expect(off?.docs_on).toBe(false);
    expect(off?.documents).toEqual([]);
    expect(off?.stands[0]?.docs).toBeNull();
  });
});
