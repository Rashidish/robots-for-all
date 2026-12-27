// The open designs recheck and maker notes (migration 0520; open designs OD-19, OD-20): rechecks
// only inside the caller's open finder run, flagged ones marked seen by a person; courtesy notes
// drafted into the Outbox once per adapted CC find, never for a permission-only one, never sent by
// the platform; permission requests once per link, never for a design already in the register.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const OWNER = '00000000-0000-4000-8000-000000000012';
const REVIEWER = '00000000-0000-4000-8000-000000000021';
let t: TestDb;

const switchFinder = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('open_designs_finder', $1)`, [
      'A lawyer confirmed the finder and its sources.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs_finder', $1)`, [on]);
};
const start = async () =>
  (await t.as<{ id: string }>(EDITOR, `select public.od_finder_start() as id`))[0]?.id ?? '';
const recheck = (run: string, lesson: string, outcome: string) =>
  t.as(
    EDITOR,
    `select public.od_recheck_save($1, $2, 'https://example.org/arm', 'CC BY 4.0', $3, 'found')`,
    [run, lesson, outcome]
  );

/** An adapted find (licence or permission), straight into the table. */
const adapted = async (url: string, licence: string | null, contact: string | null) =>
  (
    await t.owner<{ id: string }>(
      `insert into public.open_design_finds (title, maker, url, licence, permission,
         licence_evidence, checked_on, status, lesson_id, changes, maker_contact)
       values ('Cardboard arm', 'Ada Maker', $1, $2, $3, 'The design page links the licence.',
         current_date, 'adapted', 'p1-arm-' || substr(md5($1), 1, 2), 'Our board, our A4 template.',
         $4) returning id`,
      [url, licence, licence ? null : 'The maker said yes by email.', contact]
    )
  )[0]?.id ?? '';
const draftNote = (find: string, who = EDITOR) =>
  t.as<{ id: string | null }>(who, `select public.od_note_draft($1) as id`, [find]);
const ask = (url: string, email = 'maker@example.org') =>
  t.as<{ id: string }>(
    EDITOR,
    `select public.od_permission_draft('Paper robot', 'Ben Maker', $1, $2) as id`,
    [url, email]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [EDITOR]: 'editor@example.org',
    [OWNER]: 'owner@example.org',
    [REVIEWER]: 'reviewer@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'owner'),
       ($3, 'reviewer')`,
    [EDITOR, OWNER, REVIEWER]
  );
});

describe('the recheck (migration 0520, OD-20)', () => {
  it('is saved only in the caller’s open run, and flags what moved for a person', async () => {
    await switchFinder(true);
    const run = await start();
    await recheck(run, 'p1-arm-01', 'same');
    await recheck(run, 'p1-cam-01', 'licence_changed');
    const rows = await t.as<{ id: string; lesson_id: string; outcome: string }>(
      EDITOR,
      `select id, lesson_id, outcome from public.od_rechecks()`
    );
    // Flagged and not yet seen first.
    expect(rows.map((r) => r.lesson_id)).toEqual(['p1-cam-01', 'p1-arm-01']);
    const same = rows.find((r) => r.outcome === 'same');
    await expect(t.as(EDITOR, `select public.od_recheck_seen($1)`, [same?.id])).rejects.toThrow(
      /nothing was flagged/
    );
    await t.as(EDITOR, `select public.od_recheck_seen($1)`, [rows[0]?.id]);
    const [audit] = await t.owner<{ n: number }>(
      `select count(*)::int n from public.audit_log where action = 'opendesigns.recheck_seen'`
    );
    expect(audit?.n).toBe(1);
    await t.as(EDITOR, `select public.od_finder_finish($1, 0, 0, 0, 0, 0, 0, false)`, [run]);
    await expect(recheck(run, 'p1-arm-02', 'gone')).rejects.toThrow(/no open/);
    await expect(t.as(REVIEWER, `select * from public.od_rechecks()`)).rejects.toThrow(
      /content editor or owner/
    );
  });

  it('saves nothing while open_designs_finder is off (acceptance 6)', async () => {
    await switchFinder(true);
    const run = await start();
    await switchFinder(false);
    await expect(recheck(run, 'p1-arm-01', 'gone')).rejects.toThrow(/switched off/);
    expect(await t.owner(`select 1 from public.open_design_rechecks`)).toHaveLength(0);
  });
});

describe('maker notes into the Outbox (migration 0520, OD-19)', () => {
  it('drafts one courtesy note for an adapted CC find, never sent by the platform', async () => {
    const find = await adapted('https://example.org/arm', 'CC BY-SA 4.0', 'Ada <ADA@example.org>');
    const [first] = await draftNote(find);
    const [again] = await draftNote(find);
    expect(first?.id).toBeTruthy();
    expect(again?.id).toBe(first?.id);
    const [item] = await t.owner<{
      kind: string;
      recipient: string;
      status: string;
      body: string;
      flags: unknown[];
      about_id: string;
    }>(`select kind, recipient, status, body, flags, about_id from public.ob_items`);
    expect(item).toMatchObject({
      kind: 'designer_note',
      recipient: 'ada@example.org',
      status: 'draft',
      about_id: find
    });
    expect(item?.body).toMatch(/open-designs\/p1-arm-[0-9a-f]{2}\//);
    expect(item?.body).toMatch(/open-designs\/register\//);
    expect(item?.body).toMatch(/CC BY-SA 4\.0/);
    expect(item?.body).toMatch(/never sold/);
    expect(item?.body).toMatch(/taken\s+down/);
    expect(item?.flags).toEqual([]);
    const notes = await t.as<{ kind: string; find_id: string; replies: number }>(
      EDITOR,
      `select kind, find_id, replies::int from public.od_notes()`
    );
    expect(notes).toEqual([{ kind: 'designer_note', find_id: find, replies: 0 }]);
    // A discarded note can be drafted again.
    await t.as(OWNER, `select public.ob_discard($1)`, [first?.id]);
    const [third] = await draftNote(find);
    expect(third?.id).not.toBe(first?.id);
  });

  it('drafts nothing without an email, and never for a permission-only or unadapted find', async () => {
    const none = await adapted('https://example.org/a', 'CC BY 4.0', 'on social media only');
    expect((await draftNote(none))[0]?.id).toBeNull();
    const perm = await adapted('https://example.org/b', null, 'maker@example.org');
    await expect(draftNote(perm)).rejects.toThrow(/permission-only/);
    await t.owner(
      `update public.open_design_finds set status = 'accepted', lesson_id = null where id = $1`,
      [none]
    );
    await expect(draftNote(none)).rejects.toThrow(/published lesson/);
    await expect(draftNote(perm, REVIEWER)).rejects.toThrow(/content editor or owner/);
    expect(await t.owner(`select 1 from public.ob_items`)).toHaveLength(0);
  });

  it('asks for permission once per link, never for a design already in the register', async () => {
    const [r] = await ask('https://example.org/paper');
    expect(r?.id).toBeTruthy();
    await expect(ask('https://example.org/paper')).rejects.toThrow(/already in the Outbox/);
    await expect(ask('https://example.org/x', 'not an email')).rejects.toThrow(/public email/);
    await adapted('https://example.org/arm', 'CC BY 4.0', null);
    await expect(ask('https://www.example.org/arm/')).rejects.toThrow(/already in the register/);
    const [item] = await t.owner<{ kind: string; status: string; about_label: string }>(
      `select kind, status, about_label from public.ob_items`
    );
    expect(item).toMatchObject({
      kind: 'permission_request',
      status: 'draft',
      about_label: 'https://example.org/paper'
    });
  });
});
