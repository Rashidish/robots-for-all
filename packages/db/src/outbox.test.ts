// The Outbox OB-a1 (migration 0490): platform-drafted emails that only a person sends (acceptance
// 1 to 3): never sent without a person pressing Send and confirming, every send in the audit log
// with its sender, no tracking pixels or redirecting links; adults only, the claims check on AI
// drafts, open designs kept out of proposals, send roles per kind and the owner's settings.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const FUND = '00000000-0000-4000-8000-000000000021';
const EDITOR = '00000000-0000-4000-8000-000000000031';
const PARENT = '00000000-0000-4000-8000-000000000041';
let t: TestDb;

interface Item {
  id: string;
  status: string;
  label: string | null;
  drafted_by: string;
  flags: { kind: string; text: string }[];
  can_send: boolean;
  about_type: string;
  about_label: string;
  sent_by: string | null;
}
interface Due {
  id: string;
  to: string;
  subject: string;
  text: string;
  from: string;
  from_name: string;
  reply_to: string | null;
}

const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const add = async (
  body: string,
  o: { kind?: string; to?: string; by?: 'platform' | 'ai' | 'person'; sources?: unknown[] } = {}
) => {
  const [row] = await t.service<{ r: string }>(
    `select public.ob_item_add($1, $2, 'Ms Designer', 'About your design', $3, 'none', null, '',
       $4, null, null, $5::jsonb) r`,
    [
      o.kind ?? 'designer_note',
      o.to ?? 'maker@studio.example.org',
      body,
      o.by ?? 'platform',
      JSON.stringify(o.sources ?? [])
    ]
  );
  return row?.r ?? '';
};
const item = (who: string, id: string) => one<Item>(who, `select public.ob_item($1) r`, [id]);
const send = (who: string, id: string, confirm = 'maker@studio.example.org') =>
  t.as(who, `select public.ob_send($1, $2)`, [id, confirm]);
const due = async () =>
  ((await t.service<{ r: Due[] }>(`select public.ob_mail_due() r`))[0]?.r ?? []) as Due[];
const setUp = async (reply: string | null = null) => {
  await t.as(OWNER, `select public.ob_sending_set(true, $1)`, [reply]);
  for (const k of ['designer_note', 'permission_request', 'proposal', 'event_followup'])
    await t.as(OWNER, `select public.ob_kind_set($1, $2, 'Robots For All', 20, '{}')`, [
      k,
      'designs@robotsforall.org.za'
    ]);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [FUND]: 'fund@example.org',
    [EDITOR]: 'editor@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('a person sends (OB-2, acceptance 1 and 2)', () => {
  it('is never sent until a person presses Send and confirms, even with sending on', async () => {
    const id = await add('Thank you for sharing your design. We adapted it as a lesson.');
    expect((await item(OWNER, id)).status).toBe('draft');
    expect(await due()).toEqual([]);
    await setUp();
    // Sending on, the address set: still nothing goes on its own.
    expect(await due()).toEqual([]);
    await expect(send(OWNER, id, '')).rejects.toThrow(/to confirm/);
    await expect(send(OWNER, id, 'someone@else.example.org')).rejects.toThrow(/to confirm/);
    await send(OWNER, id, ' Maker@Studio.example.org ');
    const [mail] = await due();
    expect(mail).toMatchObject({
      id,
      to: 'maker@studio.example.org',
      from: 'designs@robotsforall.org.za',
      from_name: 'Robots For All',
      reply_to: null
    });
    // The service can't queue anything itself.
    const other = await add('Another note.');
    await expect(t.service(`select public.ob_send($1, $2)`, [other, 'x'])).rejects.toThrow();
    await t.service(`select public.ob_mail_sent($1, 'q-1')`, [id]);
    expect((await item(OWNER, id)).status).toBe('sent');
    expect(await due()).toEqual([]);
    await expect(send(OWNER, id)).rejects.toThrow(/no longer a draft/);
  });

  it('names the sender in the audit log', async () => {
    await setUp();
    const id = await add('A short note.');
    await send(OWNER, id);
    await t.service(`select public.ob_mail_sent($1, 'q-2')`, [id]);
    const log = await t.owner<{
      action: string;
      user_id: string | null;
      after: { sent_by?: string };
    }>(`select action, user_id, after from public.audit_log where target = $1 order by id`, [
      `ob_item:${id}`
    ]);
    expect(log.map((l) => l.action)).toEqual(['outbox.drafted', 'outbox.send', 'outbox.sent']);
    expect(log[1]?.user_id).toBe(OWNER);
    expect(log[2]?.after.sent_by).toBe(OWNER);
    expect((await item(OWNER, id)).sent_by).toBe('owner@example.org');
  });

  it('is refused while sending is off, the kind has no address or its limit is reached', async () => {
    const id = await add('A note.');
    await expect(send(OWNER, id)).rejects.toThrow(/switched off/);
    await t.as(OWNER, `select public.ob_sending_set(true, null)`);
    await expect(send(OWNER, id)).rejects.toThrow(/address this kind is sent from/);
    await t.as(OWNER, `select public.ob_kind_set('designer_note', $1, 'Designs', 1, '{}')`, [
      'designs@robotsforall.org.za'
    ]);
    await send(OWNER, id);
    const next = await add('A second note.');
    await expect(send(OWNER, next)).rejects.toThrow(/daily limit/);
    // Switched off again: what was queued waits.
    await t.as(OWNER, `select public.ob_sending_set(false, null)`);
    expect(await due()).toEqual([]);
  });

  it('gives each email its own reply address once the reply domain is set', async () => {
    await setUp('robotsforall.co.za');
    const id = await add('A note.');
    await send(OWNER, id);
    expect((await due())[0]?.reply_to).toMatch(/^outbox\+[0-9a-f]{32}@robotsforall\.co\.za$/);
    // EMAIL-ROUTE (migration 0534): robotsforall.co.za or a subdomain; a subdomain of the main
    // domain still works, but never the main domain itself (its mail is at the mailbox host).
    for (const fine of ['replies.robotsforall.co.za', 'mail.robotsforall.org.za'])
      await t.as(OWNER, `select public.ob_sending_set(true, $1)`, [fine]);
    for (const wrong of [
      'example.org',
      'robotsforall.org.za',
      'evilrobotsforall.co.za',
      'robotsforall.co.za.example.org'
    ])
      await expect(
        t.as(OWNER, `select public.ob_sending_set(true, $1)`, [wrong])
      ).rejects.toThrow();
  });

  it('edits and discards only drafts; a discarded one is deleted after 30 days', async () => {
    await setUp();
    const id = await add('A note.');
    await t.as(
      OWNER,
      `select public.ob_item_save($1, $2, 'Mr Maker', 'New subject', 'New text.')`,
      [id, 'other@studio.example.org']
    );
    await expect(send(OWNER, id)).rejects.toThrow(/to confirm/);
    await t.as(OWNER, `select public.ob_discard($1)`, [id]);
    expect((await item(OWNER, id)).status).toBe('discarded');
    await expect(send(OWNER, id, 'other@studio.example.org')).rejects.toThrow(/no longer a draft/);
    await t.owner(
      `update public.ob_items set discarded_at = now() - interval '31 days' where id = $1`,
      [id]
    );
    await due();
    expect(await t.owner(`select 1 from public.ob_items where id = $1`, [id])).toHaveLength(0);
  });
});

describe('no tracking (OB-3, acceptance 3)', () => {
  it('refuses images, HTML, tracking parameters, redirects and shorteners', async () => {
    await setUp();
    const bodies = [
      'See <img src="https://robotsforall.org.za/p.gif" width="1">',
      'Read it at https://robotsforall.org.za/brief/?utm_source=outbox',
      'Read it at https://robotsforall.org.za/out?url=https://example.org/',
      'Read it at https://bit.ly/abc123',
      'Read it at https://click.mailer.example.com/x/abc'
    ];
    for (const body of bodies) {
      const id = await add(body);
      const it = await item(OWNER, id);
      expect(it.flags.map((f) => f.kind)).toContain('tracking');
      await expect(send(OWNER, id)).rejects.toThrow(/flagged/);
    }
    const fine = await add('Read it at https://robotsforall.org.za/brief/2026-12/');
    expect((await item(OWNER, fine)).flags).toEqual([]);
    await send(OWNER, fine);
    // Even a tracked body slipped into the queue is never handed to the Worker.
    await t.owner(`update public.ob_items set body = $2 where id = $1`, [fine, bodies[3]]);
    expect(await due()).toEqual([]);
  });
});

describe('adults only (OB-4)', () => {
  it('never writes to a parent or guardian on the platform', async () => {
    const [learner] = await t.owner<{ id: string }>(
      `insert into public.learners (nickname, avatar, grade) values ('Ant', 'robot', 5) returning id`
    );
    await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
      learner?.id,
      PARENT
    ]);
    await expect(add('A note.', { to: 'Parent@example.org' })).rejects.toThrow(/never to a parent/);
    const id = await add('A note.');
    await expect(
      t.as(OWNER, `select public.ob_item_save($1, 'parent@example.org', '', 'S', 'B')`, [id])
    ).rejects.toThrow(/never to a parent/);
  });
});

describe('the checks (OB-6)', () => {
  it('runs the claims check on AI drafts before they can be sent', async () => {
    await setUp();
    const ai = await add('We have reached 4321 learners this year.', { by: 'ai' });
    const a = await item(OWNER, ai);
    expect(a.label).toBe('AI draft');
    expect(a.flags.map((f) => f.kind)).toContain('number');
    await expect(send(OWNER, ai)).rejects.toThrow(/flagged/);
    const sourced = await add('We have reached 4321 learners this year.', {
      by: 'ai',
      sources: [{ fact: '4321 learners', source: 'Impact report, November 2026' }]
    });
    expect((await item(OWNER, sourced)).flags).toEqual([]);
    await send(OWNER, sourced);
  });

  it('keeps open designs out of proposals and event follow-ups', async () => {
    const p = await add('Our open designs library is growing.', { kind: 'proposal' });
    expect((await item(OWNER, p)).flags.map((f) => f.kind)).toContain('open_designs');
    const note = await add('Your design is now in our open designs library.');
    expect((await item(OWNER, note)).flags).toEqual([]);
  });
});

describe('roles (OB-7)', () => {
  it('lets the owner choose who sends each kind; others only read', async () => {
    await setUp();
    const f = await add('Thank you for coming.', { kind: 'event_followup' });
    const p = await add('A proposal.', { kind: 'proposal' });
    expect((await item(COMMS, f)).can_send).toBe(false);
    await expect(send(COMMS, f)).rejects.toThrow(/your role/);
    await expect(t.as(EDITOR, `select public.ob_list(null, null)`)).rejects.toThrow(/Outbox needs/);
    await expect(
      t.as(COMMS, `select public.ob_kind_set('event_followup', null, null, 20, '{communications}')`)
    ).rejects.toThrow(/only the owner/);
    await expect(t.as(COMMS, `select public.ob_sending_set(false, null)`)).rejects.toThrow(
      /only the owner/
    );
    await t.as(
      OWNER,
      `select public.ob_kind_set('event_followup', $1, 'Robots For All', 20, '{communications}')`,
      ['events@robotsforall.org.za']
    );
    await send(COMMS, f);
    await expect(send(COMMS, p)).rejects.toThrow(/your role/);
    const list = await one<{ id: string; status: string }[]>(
      FUND,
      `select public.ob_list(null, null) r`
    );
    expect(list.map((i) => i.id)).toEqual([p, f]);
    expect(await one(FUND, `select public.ob_list('proposal', 'draft') r`)).toHaveLength(1);
  });

  it('lists drafts first, oldest first', async () => {
    const a = await add('First.');
    const b = await add('Second.');
    await t.owner(
      `update public.ob_items set created_at = now() - interval '1 day' where id = $1`,
      [b]
    );
    const list = await one<{ id: string }[]>(OWNER, `select public.ob_list(null, 'draft') r`);
    expect(list.map((i) => i.id)).toEqual([b, a]);
  });
});

describe('from a growth engine draft (GE-4)', () => {
  it('takes an approved proposal with its AI origin, once per recipient', async () => {
    const org = await one<string>(
      FUND,
      `select public.fr_add_card('Acme Trust', null, 'Found', $1) r`,
      ['https://news.example.org/acme']
    );
    await t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
      org,
      JSON.stringify({ name: 'Acme Trust', kind: 'foundation_trust' })
    ]);
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [org]);
    const draft = await one<string>(
      FUND,
      `select public.ge_draft_save(null, 'letter', 'Dear Acme Trust', 'We would like to talk.', $1,
         '[]'::jsonb, true) r`,
      [org]
    );
    const from = (to: string) =>
      one<string>(FUND, `select public.ob_from_draft($1, $2, 'Grants team') r`, [draft, to]);
    await expect(from('grants@acme.example.org')).rejects.toThrow(/approves a draft/);
    await t.as(FUND, `select public.ge_draft_approve($1)`, [draft]);
    const id = await from('grants@acme.example.org');
    const it = await item(OWNER, id);
    expect(it).toMatchObject({
      status: 'draft',
      drafted_by: 'ai',
      label: 'AI draft',
      about_type: 'organisation',
      about_label: 'Acme Trust',
      flags: []
    });
    await expect(from('Grants@acme.example.org')).rejects.toThrow();
    await expect(
      t.as(EDITOR, `select public.ob_from_draft($1, 'x@acme.example.org', '')`, [draft])
    ).rejects.toThrow(/owner, fundraising or communications/);
  });
});

describe('replies and unmatched mail (OB-5, OB-5b)', () => {
  const reply = async (token: string, body = 'Yes, let us talk.') =>
    (
      await t.service<{ r: string }>(
        `select public.ob_reply_receive($1, 'grants@acme.example.org', 'Re: hello', $2) r`,
        [token, body]
      )
    )[0]?.r;
  const tokenOf = async (id: string) =>
    (
      await t.owner<{ reply_token: string }>(
        `select reply_token from public.ob_items where id = $1`,
        [id]
      )
    )[0]?.reply_token ?? '';

  it('files a reply against the email it answers, in its thread', async () => {
    await setUp('robotsforall.co.za');
    const id = await add('A note.');
    // A draft's token files nothing: it was never sent.
    expect(await reply(await tokenOf(id))).toBe('unmatched');
    await send(OWNER, id);
    await t.service(`select public.ob_mail_sent($1, null)`, [id]);
    expect(await reply(await tokenOf(id))).toBe('filed');
    const it = await one<{ thread: { from: string; body: string }[] }>(
      COMMS,
      `select public.ob_item($1) r`,
      [id]
    );
    expect(it.thread).toEqual([
      expect.objectContaining({ from: 'grants@acme.example.org', body: 'Yes, let us talk.' })
    ]);
    const [row] = await one<{ replies: number }[]>(OWNER, `select public.ob_list(null, 'sent') r`);
    expect(row?.replies).toBe(1);
    await expect(
      t.as(OWNER, `select public.ob_reply_receive($1, 'a@b.example.org', 's', 'b')`, ['x'])
    ).rejects.toThrow();
  });

  it('keeps mail that answers nothing as Unmatched, to attach or archive', async () => {
    await setUp('robotsforall.co.za');
    const id = await add('A note.');
    await send(OWNER, id);
    expect(await reply('', 'Who are you?')).toBe('unmatched');
    expect(await reply('0'.repeat(32), 'Spam')).toBe('unmatched');
    const list = await one<{ id: string; body: string }[]>(FUND, `select public.ob_unmatched() r`);
    expect(list.map((m) => m.body)).toEqual(['Who are you?', 'Spam']);
    const [first, second] = list;
    // Reading isn't sending: fundraising has no send role yet.
    await expect(t.as(FUND, `select public.ob_message_archive($1)`, [second?.id])).rejects.toThrow(
      /your role/
    );
    const draft = await add('Not sent yet.');
    await expect(
      t.as(OWNER, `select public.ob_message_attach($1, $2)`, [first?.id, draft])
    ).rejects.toThrow(/was sent/);
    await t.as(OWNER, `select public.ob_message_attach($1, $2)`, [first?.id, id]);
    await t.as(OWNER, `select public.ob_message_archive($1)`, [second?.id]);
    expect(await one(OWNER, `select public.ob_unmatched() r`)).toEqual([]);
    expect(
      (await one<{ thread: unknown[] }>(OWNER, `select public.ob_item($1) r`, [id])).thread
    ).toHaveLength(1);
    // Archived unmatched mail is deleted after 90 days.
    await t.owner(
      `update public.ob_messages set archived_at = now() - interval '91 days' where id = $1`,
      [second?.id]
    );
    await reply('', 'Another');
    expect(
      await t.owner(`select 1 from public.ob_messages where id = $1`, [second?.id])
    ).toHaveLength(0);
  });

  it('keeps at most the day’s cap of unmatched mail', async () => {
    await t.owner(
      `insert into public.ob_messages (from_address, subject, body)
       select 'x@spam.example.org', 's', 'b' from generate_series(1, 100)`
    );
    expect(await reply('', 'One more')).toBe('not kept');
  });
});
