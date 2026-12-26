// Open designs OD-b2 (migration 0510; OD-19, OD-20): the courtesy note drafted into the Outbox once
// a CC design's lesson is published, the permission request before adapting a permission-only
// design, and the recheck's flags for a person. Nothing is ever sent without a person.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const OWNER = '00000000-0000-4000-8000-000000000012';
const REVIEWER = '00000000-0000-4000-8000-000000000021';
const PARENT = '00000000-0000-4000-8000-000000000041';
let t: TestDb;

const add = async (
  url: string,
  o: { licence?: string | null; permission?: string | null; contact?: string | null } = {}
) =>
  (
    await t.as<{ id: string }>(
      EDITOR,
      `select public.od_find_add('Cardboard arm', 'Ada Maker', $1, $2, $3,
         'The design page links the licence.', current_date, $4) as id`,
      [
        url,
        o.licence === undefined ? 'CC BY-NC-SA 4.0' : o.licence,
        o.permission ?? null,
        o.contact === undefined ? 'Ada, ada@example.org' : o.contact
      ]
    )
  )[0]?.id ?? '';
const adapt = async (id: string, lesson: string) => {
  await t.as(EDITOR, `select public.od_find_move($1, 'accepted', null, null, null, null)`, [id]);
  await t.as(
    EDITOR,
    `select public.od_find_move($1, 'adapted', null, null, $2, 'Rebuilt on a micro:bit.')`,
    [id, lesson]
  );
};
const notes = async (ids: string[], who = EDITOR) =>
  (await t.as<{ n: number }>(who, `select public.od_notes_draft($1) as n`, [ids]))[0]?.n;
const items = () =>
  t.owner<{
    kind: string;
    recipient: string;
    status: string;
    body: string;
    flags: unknown[];
    about_type: string;
  }>(
    `select kind, recipient, status, body, flags, about_type from public.ob_items order by created_at`
  );
const switchFinder = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('open_designs_finder', $1)`, [
      'A lawyer confirmed the finder and its sources.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs_finder', $1)`, [on]);
};
const flag = (run: string, problem: string, lesson = 'p1-arm-01') =>
  t.as(
    EDITOR,
    `select public.od_recheck_flag($1, $2, 'https://example.org/arm', $3, 'CC BY 4.0', null,
       'The page no longer links a licence.')`,
    [run, lesson, problem]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [EDITOR]: 'editor@example.org',
    [OWNER]: 'owner@example.org',
    [REVIEWER]: 'reviewer@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'owner'),
       ($3, 'reviewer')`,
    [EDITOR, OWNER, REVIEWER]
  );
});

describe('maker notes (OD-19)', () => {
  it('drafts the courtesy note once, only after the lesson is published', async () => {
    const id = await add('https://example.org/arm');
    await adapt(id, 'p1-arm-01');
    expect(await notes([])).toBe(0); // not published yet
    expect(await notes(['p1-arm-01'])).toBe(1);
    expect(await notes(['p1-arm-01'])).toBe(0); // once
    const [i] = await items();
    expect(i).toMatchObject({
      kind: 'designer_note',
      recipient: 'ada@example.org',
      status: 'draft',
      about_type: 'open_design',
      flags: []
    });
    expect(i?.body).toContain('https://robotsforall.org.za/open-designs/p1-arm-01/');
    expect(i?.body).toContain('https://robotsforall.org.za/open-designs/register/');
    expect(i?.body).toContain('CC BY-NC-SA 4.0');
    expect(i?.body).toMatch(/never sold/);
    expect(i?.body).toMatch(/take it down/);
    expect(i?.body).not.toMatch(/donat|money|support us/i);
    const [f] = await t.owner<{ note_item_id: string | null }>(
      `select note_item_id from public.open_design_finds where id = $1`,
      [id]
    );
    expect(f?.note_item_id).toBeTruthy();
  });

  it('drafts nothing without an e-mail address, for a permission-only design or for others', async () => {
    const quiet = await add('https://example.org/quiet', { contact: 'on their site only' });
    await adapt(quiet, 'p1-quiet-01');
    const perm = await add('https://example.org/perm', {
      licence: null,
      permission: 'Email from the maker, 2026-12-01'
    });
    await adapt(perm, 'p1-perm-01');
    expect(await notes(['p1-quiet-01', 'p1-perm-01'])).toBe(0);
    await expect(notes(['p1-quiet-01'], REVIEWER)).rejects.toThrow(/content editor or owner/);
    expect(await items()).toHaveLength(0);
  });

  it('drafts the permission request before adapting, once, for a design without a CC licence', async () => {
    const cc = await add('https://example.org/cc');
    await expect(t.as(EDITOR, `select public.od_permission_draft($1)`, [cc])).rejects.toThrow(
      /courtesy note/
    );
    const perm = await add('https://example.org/perm', {
      licence: null,
      permission: 'Asked by email, waiting for the answer'
    });
    await t.as(EDITOR, `select public.od_permission_draft($1)`, [perm]);
    await expect(t.as(EDITOR, `select public.od_permission_draft($1)`, [perm])).rejects.toThrow(
      /already/
    );
    const [i] = await items();
    expect(i).toMatchObject({ kind: 'permission_request', status: 'draft', flags: [] });
    expect(i?.body).toContain('https://example.org/perm');
    expect(i?.body).toMatch(/would not start until you say yes/);
    const none = await add('https://example.org/none', {
      licence: null,
      permission: 'Asked in person',
      contact: null
    });
    await expect(t.as(EDITOR, `select public.od_permission_draft($1)`, [none])).rejects.toThrow(
      /e-mail address/
    );
    const late = await add('https://example.org/late', {
      licence: null,
      permission: 'Email from the maker'
    });
    await adapt(late, 'p1-late-01');
    await expect(t.as(EDITOR, `select public.od_permission_draft($1)`, [late])).rejects.toThrow(
      /before adapting/
    );
  });

  it('never drafts to a parent on the platform (OB-4)', async () => {
    const [learner] = await t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ('Ant', 'robot', 5) returning id`
    );
    await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
      learner?.id,
      PARENT
    ]);
    const id = await add('https://example.org/parent', { contact: 'parent@example.org' });
    await adapt(id, 'p1-parent-01');
    expect(await notes(['p1-parent-01'])).toBe(0);
  });
});

describe('the recheck (OD-20)', () => {
  it('flags once per design and problem for a person, only in an open run', async () => {
    await switchFinder(true);
    const run =
      (await t.as<{ id: string }>(EDITOR, `select public.od_finder_start() as id`))[0]?.id ?? '';
    await flag(run, 'no_licence');
    await flag(run, 'no_licence');
    await flag(run, 'gone', 'p1-box-01');
    await t.as(EDITOR, `select public.od_recheck_done($1, 3)`, [run]);
    const open = await t.as<{ id: string; problem: string; seen_at: string | null }>(
      EDITOR,
      `select id, problem, seen_at from public.od_rechecks()`
    );
    expect(open).toHaveLength(2);
    await expect(
      t.as(EDITOR, `select public.od_recheck_seen($1, '')`, [open[0]?.id])
    ).rejects.toThrow(/say what you did/);
    await t.as(EDITOR, `select public.od_recheck_seen($1, 'Withdrawn while we ask the maker.')`, [
      open[0]?.id
    ]);
    await t.as(EDITOR, `select public.od_finder_finish($1, 0, 0, 0, 0, 0, 0, false)`, [run]);
    const [r] = await t.as<{ rechecked: number; recheck_flags: number }>(
      EDITOR,
      `select rechecked, recheck_flags from public.od_finder_runs()`
    );
    expect(r).toMatchObject({ rechecked: 3, recheck_flags: 3 });
    await expect(flag(run, 'gone')).rejects.toThrow(/no open/);
    await expect(t.as(REVIEWER, `select * from public.od_rechecks()`)).rejects.toThrow(
      /content editor or owner/
    );
  });

  it('flags nothing while open_designs_finder is off (acceptance 6)', async () => {
    await switchFinder(true);
    const run =
      (await t.as<{ id: string }>(EDITOR, `select public.od_finder_start() as id`))[0]?.id ?? '';
    await switchFinder(false);
    await expect(flag(run, 'gone')).rejects.toThrow(/switched off/);
    expect(await t.owner(`select 1 from public.open_design_rechecks`)).toHaveLength(0);
  });
});
