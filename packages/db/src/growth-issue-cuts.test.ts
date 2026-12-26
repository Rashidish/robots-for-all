// Growth engine GE-b1 (migration 0480): a monthly issue drafted from the month's facts, three
// social posts cut from an approved issue, and pictures for a post only from the approved library
// (published issues, never a face without a release). AI inputs for an issue carry no place or
// name, and a post's inputs are the approved issue it is cut from.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const FUND = '00000000-0000-4000-8000-000000000021';
let t: TestDb;

interface Draft {
  id: string;
  kind: string;
  title: string;
  body: string;
  status: string;
  month: string | null;
  parent_id: string | null;
  sources: { fact: string; source: string }[];
  flags: unknown[];
  pictures: { slot: string; alt: string }[];
  posts: { id: string; status: string }[] | null;
}
const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const draft = (who: string, id: string) => one<Draft>(who, `select public.ge_draft($1) r`, [id]);
const thisMonth = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit'
  })
    .format(new Date())
    .slice(0, 7);

async function issueWithPictures(status: string) {
  const [row] = await t.owner<{ id: string }>(
    `insert into public.newsletter_issues (month, special, status, adult, child, published_at)
     values ($3, 0, $1, '{}'::jsonb, '{}'::jsonb, $2) returning id`,
    [
      status,
      status === 'published' ? '2027-01-05T08:00:00Z' : null,
      status === 'published' ? '2027-01' : '2027-02'
    ]
  );
  const id = row?.id ?? '';
  await t.owner(
    `insert into public.newsletter_pictures (issue_id, slot, data_url, face, alt)
     values ($1, 'cover', 'data:image/jpeg;base64,AAAA', false, 'A cardboard robot'),
            ($1, 'maker', 'data:image/jpeg;base64,AAAA', true, 'A learner holding a robot')`,
    [id]
  );
  return id;
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [FUND]: 'fund@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.owner(
    `insert into public.content_reviews (at, content_type, content_id, decision, user_id)
     values (now(), 'lesson', 'p1-crank-01', 'approved', $1)`,
    [ROOT]
  );
  await t.owner(
    `insert into public.competitions (official, organisation_id, name, format, world_id, brackets,
       opens_at, closes_at, entry, visibility, invite_code, status)
     values (true, null, 'Rhino Run', 'sim_challenge', 'rhino-patrol', array['4-6'],
       now() - interval '2 days', now() + interval '25 days', 'open', 'public', 'BCDFGHJK', 'open')`
  );
});

describe('the monthly issue draft (GE-7)', () => {
  it('is written from the month’s facts with their sources, and passes the claims check', async () => {
    const id = await one<string>(COMMS, `select public.ge_newsletter_draft(null) r`);
    const d = await draft(COMMS, id);
    expect(d.kind).toBe('newsletter');
    expect(d.month).toBe(thisMonth());
    expect(d.body).toContain('p1-crank-01');
    expect(d.body).toContain('Rhino Run (an official competition), open until');
    expect(d.sources.map((s) => s.source)).toContain('Newsletter facts: competitions open');
    // The closing date's day is a number over 12: sourced, so nothing is flagged.
    expect(d.flags).toEqual([]);
    expect(d.status).toBe('draft');
    await expect(t.as(FUND, `select public.ge_newsletter_draft(null)`)).rejects.toThrow(/role/);
    await expect(t.as(COMMS, `select public.ge_newsletter_draft('March')`)).rejects.toThrow(
      /YYYY-MM/
    );
  });
});

describe('social cuts from an approved issue (GE-7)', () => {
  it('cuts three posts at most, only from an approved issue, each a draft of its own', async () => {
    const issue = await one<string>(
      COMMS,
      `select public.ge_draft_save(null, 'newsletter', 'The STEM Brief', $1, null, '[]'::jsonb, false) r`,
      [
        [
          'The STEM Brief',
          'Clubs across the country built cardboard cranes this month and tested how far each one could lift a cup of sand.',
          'Teachers tried the new answer sheets and told us which questions their learners found hardest to answer on paper.',
          'Short.',
          'Parents joined the Try at home activity with household things, and many sent their questions back with the buttons.',
          'A fourth long paragraph that would have been a fourth post, but an issue has three posts at most and no more.'
        ].join('\n\n')
      ]
    );
    await expect(t.as(COMMS, `select public.ge_social_cuts($1)`, [issue])).rejects.toThrow(
      /approved newsletter issue/
    );
    await t.as(COMMS, `select public.ge_draft_approve($1)`, [issue]);
    const ids = await one<string[]>(COMMS, `select public.ge_social_cuts($1) r`, [issue]);
    expect(ids).toHaveLength(3);
    const posts = await Promise.all(ids.map((i) => draft(COMMS, i)));
    expect(posts.map((p) => p.kind)).toEqual(['social', 'social', 'social']);
    expect(posts.every((p) => p.parent_id === issue && p.status === 'draft')).toBe(true);
    expect(posts[0]?.body).toContain('cardboard cranes');
    // A short paragraph is kept with the next one.
    expect(posts[2]?.body).toMatch(/^Short\. Parents joined/);
    expect(posts.every((p) => !/https?:|utm_/.test(p.body))).toBe(true);
    expect((await draft(COMMS, issue)).posts).toHaveLength(3);
    await expect(t.as(COMMS, `select public.ge_social_cuts($1)`, [issue])).rejects.toThrow(
      /three posts at most/
    );
    await expect(
      t.as(
        COMMS,
        `select public.ge_draft_save(null, 'social', 'One more', 'One more', null, '[]'::jsonb, false, $1)`,
        [issue]
      )
    ).rejects.toThrow(/three posts at most/);
    // No final text for a post until a person approves it.
    await expect(t.as(COMMS, `select public.ge_draft_final($1)`, [ids[0]])).rejects.toThrow(
      /approves a draft before/
    );
  });
});

describe('pictures only from the approved library (GE-7)', () => {
  it('lists published pictures without a face, and refuses a face or an unpublished issue', async () => {
    const pub = await issueWithPictures('published');
    const unpub = await issueWithPictures('draft');
    const library = await one<{ slot: string }[]>(COMMS, `select public.ge_picture_library() r`);
    expect(library.map((p) => p.slot)).toEqual(['cover']);
    const post = await one<string>(
      COMMS,
      `select public.ge_draft_save(null, 'social', 'A post', 'Cardboard cranes.', null, '[]'::jsonb, false) r`
    );
    await expect(
      t.as(COMMS, `select public.ge_draft_pictures($1, $2::jsonb)`, [
        post,
        JSON.stringify([{ issue_id: pub, slot: 'maker' }])
      ])
    ).rejects.toThrow(/face, and no release is recorded/);
    await expect(
      t.as(COMMS, `select public.ge_draft_pictures($1, $2::jsonb)`, [
        post,
        JSON.stringify([{ issue_id: unpub, slot: 'cover' }])
      ])
    ).rejects.toThrow(/approved library/);
    await t.as(COMMS, `select public.ge_draft_approve($1)`, [post]);
    await t.as(COMMS, `select public.ge_draft_pictures($1, $2::jsonb)`, [
      post,
      JSON.stringify([{ issue_id: pub, slot: 'cover' }])
    ]);
    const d = await draft(COMMS, post);
    expect(d.status).toBe('draft');
    expect(d.pictures).toEqual([
      { issue_id: pub, slot: 'cover', month: '2027-01', alt: 'A cardboard robot' }
    ]);
    // The issue is withdrawn after the picture was chosen: the post can't be approved.
    await t.owner(`update public.newsletter_issues set status = 'approved' where id = $1`, [pub]);
    await expect(t.as(COMMS, `select public.ge_draft_approve($1)`, [post])).rejects.toThrow(
      /approved library/
    );
    await expect(t.as(FUND, `select public.ge_picture_library()`)).rejects.toThrow(/role/);
  });
});

describe('AI inputs for an issue and a post (GE-3)', () => {
  it('gives an issue the month without places, and a post its approved issue', async () => {
    await t.as(OWNER, `select public.helper_settings_update('{"enabled": true}'::jsonb)`);
    await t.as(OWNER, `select public.ge_switch_set('newsletter_ai', true)`);
    await t.as(OWNER, `select public.ge_switch_set('social_ai', true)`);
    const nl = await one<{ inputs: Record<string, Record<string, unknown>> }>(
      COMMS,
      `select public.ge_draft_take('newsletter', null) r`
    );
    expect(nl.inputs['month']?.['lessons']).toContain('p1-crank-01');
    expect(nl.inputs['month']?.['competitions']).toContain('Rhino Run');
    expect(nl.inputs['issue']).toBeUndefined();

    const issue = await one<string>(
      COMMS,
      `select public.ge_draft_save(null, 'newsletter', 'The STEM Brief', $1, null, '[]'::jsonb, false) r`,
      [
        [
          'Title',
          'Clubs built cranes. '.repeat(8),
          'Teachers tried the answer sheets. '.repeat(5),
          'Parents tried the activity at home. '.repeat(5)
        ].join('\n\n')
      ]
    );
    await expect(t.as(COMMS, `select public.ge_draft_take('social', $1)`, [issue])).rejects.toThrow(
      /approved newsletter issue/
    );
    await t.as(COMMS, `select public.ge_draft_approve($1)`, [issue]);
    const s = await one<{
      parent: string;
      inputs: Record<string, Record<string, unknown> | null>;
    }>(COMMS, `select public.ge_draft_take('social', $1) r`, [issue]);
    expect(s.parent).toBe(issue);
    expect(s.inputs['issue']?.['body']).toContain('Clubs built cranes.');
    expect(s.inputs['month']).toBeUndefined();
    // The AI post is saved under its issue.
    const post = await one<string>(
      COMMS,
      `select public.ge_draft_save(null, 'social', 'Cranes', 'Clubs built cranes.', null, '[]'::jsonb, true, $1) r`,
      [issue]
    );
    expect((await draft(COMMS, post)).parent_id).toBe(issue);
    await t.as(COMMS, `select public.ge_social_cuts($1)`, [issue]);
    expect(
      (await one<{ reason: string }>(COMMS, `select public.ge_draft_take('social', $1) r`, [issue]))
        .reason
    ).toBe('three_posts');
  });
});
