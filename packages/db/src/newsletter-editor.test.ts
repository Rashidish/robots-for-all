// Newsletter NL-b1 (migration 0125): the owner or communications write an issue; someone else
// approves it, now or later, and it shows on News; withdraw and delete; all audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const PARENT = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

const ed = (title: string, blocks: unknown[] = [{ type: 'text', text: 'Hi' }]) =>
  JSON.stringify({ title, blocks });
const save = (who: string, id: string | null, lang = 'en', child = ed('For you')) =>
  t
    .as<{ id: string }>(
      who,
      `select public.newsletter_issue_save($1, '2026-12', 0, $2, $3::jsonb, $4::jsonb) as id`,
      [id, lang, ed('For adults'), child]
    )
    .then((r) => r[0]?.id ?? '');
const news = () => t.as<{ title: string }>(PARENT, `select title from public.news_issues('en')`);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

describe('writing and publishing issues (NL-4, NL-7)', () => {
  it('needs a second person to approve, then shows on News', async () => {
    const id = await save(COMMS, null);
    await expect(t.as(COMMS, `select public.newsletter_issue_publish($1)`, [id])).rejects.toThrow(
      /someone else/
    );
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    expect(await news()).toEqual([{ title: 'For adults' }]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'newsletter.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(['newsletter.save', 'newsletter.publish']);
  });

  it('saving again takes it off News and makes the saver the writer', async () => {
    const id = await save(COMMS, null);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    await save(OWNER, id, 'zu');
    expect(await news()).toEqual([]);
    await expect(t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id])).rejects.toThrow(
      /someone else/
    );
    await t.as(COMMS, `select public.newsletter_issue_publish($1)`, [id]);
    const [row] = await t.owner<{ langs: string[] }>(
      `select array(select jsonb_object_keys(adult) order by 1) as langs from public.newsletter_issues`
    );
    expect(row?.langs).toEqual(['en', 'zu']);
  });

  it('schedules for later, needs both editions in English, and keeps the child edition safe', async () => {
    const zuOnly = await save(COMMS, null, 'zu');
    await expect(
      t.as(OWNER, `select public.newsletter_issue_publish($1)`, [zuOnly])
    ).rejects.toThrow(/both editions in English/);
    await t.as(COMMS, `select public.newsletter_issue_delete($1)`, [zuOnly]);
    const id = await save(COMMS, null);
    await t.as(OWNER, `select public.newsletter_issue_publish($1, now() + interval '2 days')`, [
      id
    ]);
    expect(await news()).toEqual([]);
    await expect(
      save(COMMS, null, 'en', ed('x', [{ type: 'sponsor', text: 'Thanks to' }]))
    ).rejects.toThrow(/newsletter_child_ok/);
  });

  it('withdraws with a reason; only drafts are deleted; others can do nothing', async () => {
    const id = await save(COMMS, null);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    await expect(t.as(OWNER, `select public.newsletter_issue_delete($1)`, [id])).rejects.toThrow(
      /only a draft/
    );
    await expect(
      t.as(OWNER, `select public.newsletter_issue_withdraw($1, ' ')`, [id])
    ).rejects.toThrow(/say why/);
    await t.as(OWNER, `select public.newsletter_issue_withdraw($1, 'Wrong date')`, [id]);
    expect(await news()).toEqual([]);
    await expect(t.as(PARENT, `select * from public.newsletter_issues_read()`)).rejects.toThrow(
      /owner or communications/
    );
    await expect(save(PARENT, null)).rejects.toThrow(/owner or communications/);
    const mine = await t.as<{ mine: boolean }>(
      COMMS,
      `select mine from public.newsletter_issues_read()`
    );
    expect(mine).toEqual([{ mine: true }]);
  });
});
