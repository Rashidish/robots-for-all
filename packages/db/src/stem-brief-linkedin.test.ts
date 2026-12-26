// Newsletter NL-i2a (migration 0499; NL-49 (2), growth engine GE-7): publishing an issue with a
// STEM Brief drafts one LinkedIn post (the cover line, one insight, the open address), text only
// and not AI, for a person to approve and copy. Once per issue; never in the way of publishing.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const ed = (title: string, blocks: object[] = [{ type: 'text', text: 'Hi' }]) =>
  JSON.stringify({ title, blocks });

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

async function issue(month: string, special: number, brief: string | null): Promise<string> {
  const [row] = await t.as<{ id: string }>(
    COMMS,
    `select public.newsletter_issue_save(null, $1, $2, 'en', $3::jsonb, $4::jsonb) as id`,
    [month, special, ed('News'), ed('For you')]
  );
  const id = row?.id ?? '';
  if (brief)
    await t.as(COMMS, `select public.newsletter_partners_save($1, 'en', $2::jsonb)`, [id, brief]);
  return id;
}

type Post = { title: string; body: string; kind: string; ai: boolean; status: string };
const posts = (id: string) =>
  t.owner<Post>(
    `select title, body, kind, ai, status from public.ge_drafts where newsletter_issue = $1`,
    [id]
  );

describe('the STEM Brief LinkedIn post (NL-49)', () => {
  it('is drafted once when an issue with a STEM Brief is published', async () => {
    const id = await issue(
      '2026-12',
      0,
      ed('STEM Brief: December 2026', [
        { type: 'headline', text: 'Research and data' },
        { type: 'text', text: 'Short.' },
        {
          type: 'text',
          text: 'Most schools teach coding and robotics without a single robot. Cardboard changes that.'
        }
      ])
    );
    expect(await posts(id)).toEqual([]);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    const [post, ...more] = await posts(id);
    expect(more).toEqual([]);
    expect(post).toMatchObject({
      kind: 'social',
      ai: false,
      status: 'draft',
      title: 'LinkedIn: STEM Brief: December 2026'
    });
    expect(post?.body).toBe(
      [
        'STEM is poorly delivered. This can be addressed.',
        'Most schools teach coding and robotics without a single robot. Cardboard changes that.',
        'Read the STEM Brief: https://robotsforall.org.za/stem-brief/2026-12/'
      ].join('\n\n')
    );
    // No tracking: the open address, nothing added to it.
    expect(post?.body).not.toMatch(/utm_|\?ref=|bit\.ly/);

    // Withdrawn and published again: still one post.
    await t.as(OWNER, `select public.newsletter_issue_withdraw($1, 'A typo in the STEM Brief')`, [
      id
    ]);
    await t.as(COMMS, `select public.newsletter_partners_save($1, 'en', $2::jsonb)`, [
      id,
      ed('STEM Brief: December 2026', [{ type: 'text', text: 'Fixed the typo in this one line.' }])
    ]);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    expect(await posts(id)).toHaveLength(1);
  });

  it('links a special issue, and none comes for an issue without a STEM Brief', async () => {
    const special = await issue(
      '2026-12',
      2,
      ed('STEM Brief special', [
        { type: 'items', items: [{ title: 'A call', text: 'A fund for school robotics clubs.' }] }
      ])
    );
    const plain = await issue('2027-01', 0, null);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [special]);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [plain]);
    const [post] = await posts(special);
    expect(post?.body).toContain('A fund for school robotics clubs.');
    expect(post?.body).toContain('https://robotsforall.org.za/stem-brief/2026-12/?issue=2');
    expect(await posts(plain)).toEqual([]);
  });

  it('never stops the issue being published', async () => {
    const id = await issue('2026-12', 0, ed('STEM Brief: December 2026'));
    // The post can't be made (a rule refuses every social draft): publishing goes on.
    await t.owner(`alter table public.ge_drafts add constraint no_social check (kind <> 'social')`);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    const [row] = await t.owner<{ status: string }>(
      `select status from public.newsletter_issues where id = $1`,
      [id]
    );
    expect(row?.status).toBe('published');
    expect(await posts(id)).toEqual([]);
  });
});
