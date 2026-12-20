// AI Lab AI-f2b (migration 0278): Understand AI topics are reviewed like Cyber topics, with their
// own checklist and no build test; owners and reviewers can withdraw them.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const REVIEWER = '00000000-0000-4000-8000-000000000003';
const TESTER = '00000000-0000-4000-8000-000000000004';
const PR = 'https://github.com/Rashidish/robots-for-all/pull/202';
const TICKS = {
  explains_right: true,
  safe_habits: true,
  no_brands: true,
  picture_no_words: true,
  age_language: true,
  caps: true,
  history: true,
  ai_read: true
};
let t: TestDb;

const review = (
  user: string,
  decision: string,
  checklist: unknown = null,
  notes: string | null = null
) =>
  t.as(user, `select public.record_review('ai_topic', 'what-ai-is', $1, $2, $3, $4) as id`, [
    decision,
    checklist,
    notes,
    PR
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [EDITOR]: 'editor@example.org',
    [REVIEWER]: 'reviewer@example.org',
    [TESTER]: 'tester@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const [user, role] of [
    [EDITOR, 'content_editor'],
    [REVIEWER, 'reviewer'],
    [TESTER, 'build_tester']
  ] as const) {
    await t.as(ROOT, `select public.grant_role($1, $2)`, [user, role]);
  }
  await t.owner(
    `insert into public.admin_profiles (user_id, reviewer_name) values ($1, 'Reviewer 3'), ($2, 'Tester 4')`,
    [REVIEWER, TESTER]
  );
});

describe('Understand AI topic reviews (migration 0278)', () => {
  it('sent for review, then approved with every Understand AI tick', async () => {
    await review(EDITOR, 'sent_for_review');
    await expect(review(REVIEWER, 'approved', { ...TICKS, no_brands: false })).rejects.toThrow(
      /no_brands/
    );
    await review(REVIEWER, 'approved', TICKS);
    const rows = await t.owner<{ content_type: string; decision: string }>(
      `select content_type, decision from public.content_reviews order by id`
    );
    expect(rows).toEqual([
      { content_type: 'ai_topic', decision: 'sent_for_review' },
      { content_type: 'ai_topic', decision: 'approved' }
    ]);
  });

  it('has no build test', async () => {
    await expect(review(TESTER, 'build_tested', null, 'built and tested it')).rejects.toThrow(
      /no build test/
    );
  });

  it('a bad id is refused, and a reviewer can withdraw an Understand AI topic', async () => {
    await expect(
      t.as(
        EDITOR,
        `select public.record_review('ai_topic', 'Bad Id', 'sent_for_review', null, null, $1)`,
        [PR]
      )
    ).rejects.toThrow(/Understand AI topic id/);
    await t.as(
      REVIEWER,
      `select public.record_withdrawal('ai_topic', 'what-ai-is', 'withdrawn', 'the topic is out of date now', $1)`,
      [PR]
    );
    const rows = await t.owner<{ decision: string }>(
      `select decision from public.content_reviews where content_type = 'ai_topic'`
    );
    expect(rows).toEqual([{ decision: 'withdrawn' }]);
  });
});
