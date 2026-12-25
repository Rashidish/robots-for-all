// The Outbox OB-a1 (migration 0482): a person sends every email, with a confirmation (acceptance
// 1); every send is in the audit log with the sender (acceptance 2); no tracking pixels or tracked
// or redirecting links (acceptance 3); adults only and the address deleted with its item (OB-4);
// the claims check on AI drafts and no open designs in proposals (OB-6); send roles (OB-7).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const FUND = '00000000-0000-4000-8000-000000000021';
const COMMS = '00000000-0000-4000-8000-000000000003';
const EDITOR = '00000000-0000-4000-8000-000000000031';
const PARENT = '00000000-0000-4000-8000-000000000041';
let t: TestDb;

const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
interface Item {
  status: string;
  label: string | null;
  recipient_email: string | null;
  flags: { kind: string; text: string }[];
  sent_by: string | null;
}
const item = (who: string, id: string) => one<Item>(who, `select public.ob_item($1) r`, [id]);
const platform = (body: string, o: { kind?: string; email?: string; ai?: boolean } = {}) =>
  t
    .owner<{ r: string }>(
      `select public.ob_platform_draft($1, $2, 'A maker', 'About your design', $3, $4,
        '{"design": "paper-robot"}'::jsonb, '[]'::jsonb) r`,
      [o.kind ?? 'designer_note', o.email ?? 'maker@example.org', body, o.ai ?? false]
    )
    .then((r) => r[0]?.r ?? '');
const send = (who: string, id: string, confirmed = true) =>
  t.as(who, `select public.ob_send($1, $2)`, [id, confirmed]);
const setUp = async (on = true) => {
  await t.as(OWNER, `select public.ob_settings_set($1, 20)`, [on]);
  for (const kind of ['designer_note', 'permission_request', 'proposal', 'event_followup'])
    await t.as(
      OWNER,
      `select public.ob_kind_set($1, 'designs@robotsforall.org.za', null, '{owner}')`,
      [kind]
    );
};
const due = () =>
  t.service<{ id: string; from_address: string }>(`select * from public.ob_mail_due()`);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org',
    [EDITOR]: 'editor@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('a person sends (acceptance 1, OB-2)', () => {
  it('keeps every platform draft a draft until a person presses Send and confirms', async () => {
    await setUp();
    const id = await platform('Thank you for sharing your design.');
    expect((await item(OWNER, id)).status).toBe('draft');
    expect(await due()).toEqual([]);
    await expect(send(OWNER, id, false)).rejects.toThrow(/confirm the send first/);
    expect(await due()).toEqual([]);
    // No job or service can send: the service role has no way in, nor does a signed-out caller.
    await expect(t.service(`select public.ob_send($1, true)`, [id])).rejects.toThrow(
      /permission denied/
    );
    await expect(t.anon(`select public.ob_send($1, true)`, [id])).rejects.toThrow(
      /permission denied/
    );
    await send(OWNER, id);
    expect((await item(OWNER, id)).status).toBe('queued');
    const rows = await due();
    expect(rows.map((r) => r.id)).toEqual([id]);
    expect(rows[0]?.from_address).toBe('designs@robotsforall.org.za');
    await t.service(`select public.ob_mail_sent($1)`, [id]);
    expect((await item(OWNER, id)).status).toBe('sent');
    expect(await due()).toEqual([]);
    await expect(send(OWNER, id)).rejects.toThrow(/already sent/);
  });

  it('refuses to send while sending is off, without a sender address or over the daily limit', async () => {
    const id = await platform('Hello.');
    await expect(send(OWNER, id)).rejects.toThrow(/sending is off/);
    await t.as(OWNER, `select public.ob_settings_set(true, 1)`);
    await expect(send(OWNER, id)).rejects.toThrow(/chooses the address/);
    await t.as(
      OWNER,
      `select public.ob_kind_set('designer_note', 'designs@robotsforall.org.za', null, '{owner}')`
    );
    await expect(
      t.as(OWNER, `select public.ob_kind_set('proposal', 'me@gmail.com', null, '{owner}')`)
    ).rejects.toThrow(/check/);
    await send(OWNER, id);
    const second = await platform('Hello again.');
    await expect(send(OWNER, second)).rejects.toThrow(/daily sending limit/);
    // Switching sending off holds what was queued: nothing goes until it is on again.
    await t.as(OWNER, `select public.ob_settings_set(false, 1)`);
    expect(await due()).toEqual([]);
    await t.as(OWNER, `select public.ob_unqueue($1)`, [id]);
    expect((await item(OWNER, id)).status).toBe('draft');
  });
});

describe('the audit log (acceptance 2, OB-3)', () => {
  it('records every send with the person who sent it', async () => {
    await setUp();
    const id = await platform('Thank you.');
    await send(OWNER, id);
    const log = await t.owner<{ user_id: string; after: { from: string } }>(
      `select user_id, after from public.audit_log where action = 'outbox.sent' and target = $1`,
      [`ob_item:${id}`]
    );
    expect(log).toHaveLength(1);
    expect(log[0]?.user_id).toBe(OWNER);
    expect(log[0]?.after.from).toBe('designs@robotsforall.org.za');
    expect((await item(OWNER, id)).sent_by).toBe('owner@example.org');
  });
});

describe('no tracking (acceptance 3, OB-3)', () => {
  it('refuses images, HTML links, tracking parameters and redirecting links', async () => {
    await setUp();
    for (const body of [
      'Hi <img src="https://x.example.org/p.gif" width="1">',
      'See <a href="https://robotsforall.org.za/">us</a>',
      'See https://robotsforall.org.za/lessons/?utm_source=mail',
      'See https://example.org/page?fbclid=abc',
      'See https://bit.ly/abc123',
      'See https://track.example.org/click?u=https%3A%2F%2Frobotsforall.org.za'
    ]) {
      const id = await platform(body);
      await expect(send(OWNER, id)).rejects.toThrow(/plain text|tracking|redirecting/);
    }
    const ok = await platform('Our lessons: https://robotsforall.org.za/lessons/?grade=4');
    await send(OWNER, ok);
    expect((await item(OWNER, ok)).status).toBe('queued');
  });
});

describe('adults only (OB-4)', () => {
  it('never writes to a learner\u2019s parent, and the address goes with its item', async () => {
    await setUp();
    const [row] = await t.owner<{ id: string }>(
      `insert into public.learners (nickname, grade) values ('Zap', 4) returning id`
    );
    const learner = row?.id;
    await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
      learner,
      PARENT
    ]);
    await expect(platform('Hello.', { email: 'Parent@Example.org' })).rejects.toThrow(
      /never a learner's parent/
    );
    const id = await platform('Hello.');
    await expect(
      t.as(OWNER, `select public.ob_edit($1, 'parent@example.org', null, 'Hi', 'Hello.')`, [id])
    ).rejects.toThrow(/never a learner's parent/);
    await t.as(OWNER, `select public.ob_discard($1)`, [id]);
    const it = await item(OWNER, id);
    expect(it.status).toBe('discarded');
    expect(it.recipient_email).toBeNull();
    await expect(send(OWNER, id)).rejects.toThrow(/already discarded/);
  });

  it('deletes the email with the register entry it is about', async () => {
    const org = await one<string>(
      FUND,
      `select public.fr_add_card('Acme Trust', null, 'Found', 'https://acme.example.org') r`
    );
    const id = await one<string>(
      OWNER,
      `select public.ob_create('proposal', 'grants@acme.example.org', null, 'Our proposal',
        'Hello.', jsonb_build_object('org', $1::text)) r`,
      [org]
    );
    await t.owner(`delete from public.fr_organisations where id = $1`, [org]);
    expect(await t.owner(`select 1 from public.ob_items where id = $1`, [id])).toEqual([]);
  });
});

describe('claims check and open designs (OB-6)', () => {
  it('labels AI drafts and refuses to send one the claims check flags', async () => {
    await setUp();
    const id = await platform('We reached 98765 learners.', { ai: true });
    const flagged = await item(OWNER, id);
    expect(flagged.label).toBe('AI draft');
    expect(flagged.flags.map((f) => f.kind)).toEqual(['number']);
    await expect(send(OWNER, id)).rejects.toThrow(/claims check flagged/);
    await t.as(OWNER, `select public.ob_edit($1, 'maker@example.org', null, 'Hi', 'We grew.')`, [
      id
    ]);
    expect((await item(OWNER, id)).flags).toEqual([]);
    await send(OWNER, id);
    expect((await item(OWNER, id)).label).toBe('AI draft');
  });

  it('never mentions open designs in a proposal or event follow-up', async () => {
    await setUp();
    const id = await platform('We adapt open designs from makers.', {
      kind: 'proposal',
      email: 'grants@example.org'
    });
    expect((await item(OWNER, id)).flags.map((f) => f.kind)).toEqual(['open_designs']);
    await expect(send(OWNER, id)).rejects.toThrow(/claims check flagged/);
    const note = await platform('Your open design is in our library.');
    expect((await item(OWNER, note)).flags).toEqual([]);
  });

  it('takes only approved growth drafts, keeping their AI origin', async () => {
    await setUp();
    const draft = await one<string>(
      FUND,
      `select public.ge_draft_save(null, 'proposal', 'Proposal to Acme', 'Hello Acme.', null,
        '[]'::jsonb, true) r`
    );
    await expect(
      t.as(FUND, `select public.ob_from_draft($1, 'grants@acme.example.org', null, null)`, [draft])
    ).rejects.toThrow(/approves a draft/);
    await t.as(FUND, `select public.ge_draft_approve($1)`, [draft]);
    const id = await one<string>(
      FUND,
      `select public.ob_from_draft($1, 'grants@acme.example.org', 'Grants team', null) r`,
      [draft]
    );
    const it = await item(FUND, id);
    expect(it.label).toBe('AI draft');
    expect(it.status).toBe('draft');
    // Fundraising sees its proposals but only the owner sends by default (OB-7).
    await expect(send(FUND, id)).rejects.toThrow(/send role/);
    await send(OWNER, id);
  });
});

describe('roles (OB-7)', () => {
  it('lets the owner choose who sends each kind', async () => {
    await setUp();
    const id = await platform('Hello.', { kind: 'event_followup', email: 'host@example.org' });
    await expect(t.as(EDITOR, `select public.ob_list(null, null)`)).rejects.toThrow(/Outbox needs/);
    await expect(send(COMMS, id)).rejects.toThrow(/send role/);
    await expect(
      t.as(COMMS, `select public.ob_kind_set('event_followup', null, null, '{communications}')`)
    ).rejects.toThrow(/only the owner/);
    await t.as(
      OWNER,
      `select public.ob_kind_set('event_followup', 'events@robotsforall.org.za', 'Events',
        '{owner,communications}')`
    );
    await send(COMMS, id);
    const list = await one<{ id: string }[]>(
      COMMS,
      `select public.ob_list('event_followup', 'queued') r`
    );
    expect(list.map((i) => i.id)).toEqual([id]);
    // Communications sees event follow-ups but not designer notes.
    await platform('A note.');
    expect(await one<unknown[]>(COMMS, `select public.ob_list('designer_note', null) r`)).toEqual(
      []
    );
  });

  it('lists the oldest first, filtered by kind and status', async () => {
    await setUp();
    const a = await platform('First.');
    const b = await platform('Second.', { kind: 'permission_request' });
    const c = await platform('Third.');
    const all = await one<{ id: string }[]>(OWNER, `select public.ob_list(null, 'draft') r`);
    expect(all.map((i) => i.id)).toEqual([a, b, c]);
    const notes = await one<{ id: string }[]>(
      OWNER,
      `select public.ob_list('designer_note', null) r`
    );
    expect(notes.map((i) => i.id)).toEqual([a, c]);
  });
});
