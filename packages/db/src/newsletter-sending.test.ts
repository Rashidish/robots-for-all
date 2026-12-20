// Newsletter NL-b2 (migration 0137): an approved issue goes by email to active subscribers who
// confirmed before it came out, in batches within the email channel's monthly cap, only while the
// legal switch and the email channel are on; bounces; test sends to yourself.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const ed = (title: string) => JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }] });
const due = (limit = 50) =>
  t.service<{ issue: string; subscriber: string; email: string; edition: { title: string } }>(
    `select issue, subscriber, email, edition from public.newsletter_send_due($1)`,
    [limit]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('newsletter_subscriptions', $1)`, [
    'Opt-in wording 0.1 signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('newsletter_subscriptions', true)`);
};
const emailOn = (cap = 1000) =>
  t.owner(
    `update public.channel_settings set enabled = true, month_messages = $1
            where channel = 'email'`,
    [cap]
  );
/** An active subscriber who confirmed at the given time. */
const subscriber = (email: string, language = 'en', confirmed = "now() - interval '1 day'") =>
  t.owner(
    `insert into public.newsletter_subscribers (email, sections, language, status, wording_version,
       confirmed_at) values ($1, '{teachers}', $2, 'active', '0.1', ${confirmed})`,
    [email, language]
  );
const issue = async () => {
  const [row] = await t.as<{ id: string }>(
    COMMS,
    `select public.newsletter_issue_save(null, '2026-12', 0, 'en', $1::jsonb, $2::jsonb) as id`,
    [ed('December news'), ed('For you')]
  );
  const id = row?.id ?? '';
  await t.as(
    COMMS,
    `select public.newsletter_issue_save($1, '2026-12', 0, 'zu', $2::jsonb, $3::jsonb)`,
    [id, ed('Izindaba'), ed('Okwakho')]
  );
  return id;
};

describe('sending the newsletter by email (NL-b2)', () => {
  it('sends nothing until the switch and the email channel are on and the issue is out', async () => {
    await subscriber('a@example.org');
    // Alerts only (TB-k2, migration 0333): never sent the monthly issue.
    await t.owner(
      `insert into public.newsletter_subscribers (email, sections, monthly, alerts, language, status,
         wording_version, confirmed_at)
       values ('alerts@example.org', '{}', false, true, 'en', 'active', '0.1', now() - interval '1 day')`
    );
    const id = await issue();
    expect(await due()).toEqual([]);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    expect(await due()).toEqual([]);
    await switchOn();
    expect(await due()).toEqual([]);
    await emailOn();
    expect((await due()).map((r) => r.email)).toEqual(['a@example.org']);
    await t.as(
      OWNER,
      `select public.newsletter_issue_withdraw($1, 'A wrong date in the headline, to fix')`,
      [id]
    );
    expect(await due()).toEqual([]);
  });

  it('goes once to each subscriber who confirmed before it came out, in their language', async () => {
    await switchOn();
    await emailOn();
    await subscriber('a@example.org', 'zu');
    await subscriber('b@example.org', 'xh');
    await subscriber('later@example.org', 'en', "now() + interval '1 hour'");
    await t.owner(
      `insert into public.newsletter_subscribers (email, sections, wording_version)
       values ('pending@example.org', '{teachers}', '0.1')`
    );
    const id = await issue();
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    const rows = await due();
    expect(rows.map((r) => [r.email, r.edition.title])).toEqual([
      ['a@example.org', 'Izindaba'],
      ['b@example.org', 'December news']
    ]);
    for (const r of rows)
      await t.service(`select public.newsletter_sent($1, $2, true)`, [r.issue, r.subscriber]);
    expect(await due()).toEqual([]);
    expect(
      await t.as(OWNER, `select sent, refused, waiting from public.newsletter_send_counts()`)
    ).toEqual([{ sent: 2, refused: 0, waiting: 0 }]);
    await expect(
      t
        .service(`select * from public.newsletter_send_due(10)`)
        .then(() => t.anon(`select * from public.newsletter_send_due(10)`))
    ).rejects.toThrow();
  });

  it('keeps within the monthly cap and batch size', async () => {
    await switchOn();
    await emailOn(2);
    for (const e of ['a', 'b', 'c']) await subscriber(`${e}@example.org`);
    const id = await issue();
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    expect(await due(1)).toHaveLength(1);
    const two = await due();
    expect(two).toHaveLength(2);
    for (const r of two)
      await t.service(`select public.newsletter_sent($1, $2, true)`, [r.issue, r.subscriber]);
    expect(await due()).toEqual([]);
  });

  it('removes and suppresses an address at its third bounce', async () => {
    await switchOn();
    await emailOn();
    await subscriber('gone@example.org');
    await t.owner(`update public.newsletter_subscribers set bounces = 2`);
    const id = await issue();
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    const [r] = await due();
    await t.service(`select public.newsletter_sent($1, $2, false)`, [r?.issue, r?.subscriber]);
    expect(await t.owner(`select 1 from public.newsletter_subscribers`)).toEqual([]);
    expect(await t.owner(`select reason from public.newsletter_suppressed`)).toEqual([
      { reason: 'bounced' }
    ]);
  });

  it('sends a test to the writer’s own email, at most 5 an hour', async () => {
    const id = await issue();
    await expect(
      t.as(COMMS, `select public.newsletter_issue_test($1, 'xh')`, [id])
    ).rejects.toThrow(/no words/);
    await t.as(COMMS, `select public.newsletter_issue_test($1, 'zu')`, [id]);
    const [test] = await t.service<{ id: string; email: string; edition: { title: string } }>(
      `select id, email, edition from public.newsletter_tests_due()`
    );
    expect(test).toMatchObject({ email: 'comms@example.org', edition: { title: 'Izindaba' } });
    await t.service(`select public.newsletter_test_sent($1)`, [test?.id]);
    expect(await t.service(`select * from public.newsletter_tests_due()`)).toEqual([]);
    for (let i = 0; i < 4; i++)
      await t.as(COMMS, `select public.newsletter_issue_test($1, 'en')`, [id]);
    await expect(
      t.as(COMMS, `select public.newsletter_issue_test($1, 'en')`, [id])
    ).rejects.toThrow(/5 test emails/);
  });
});
