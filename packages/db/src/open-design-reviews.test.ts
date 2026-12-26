// Open designs OD-a3b (migration 0495): an open design is reviewed and build-tested like our
// lessons, with the licence, credit and our rules ticked too; its id is a lesson id.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const REVIEWER = '00000000-0000-4000-8000-000000000003';
const TESTER = '00000000-0000-4000-8000-000000000004';
const PR = 'https://github.com/Rashidish/robots-for-all/pull/303';
const LESSON_TICKS = {
  safety: true,
  electrical: true,
  age_language: true,
  caps: true,
  parts_cost: true,
  ai_read: true,
  templates: true,
  history: true,
  try_at_home: true
};
const TICKS = { ...LESSON_TICKS, licence_checked: true, credit_right: true, rules_kept: true };
let t: TestDb;

const review = (
  user: string,
  decision: string,
  checklist: unknown = null,
  notes: string | null = null,
  id = 'p2-arm-01'
) =>
  t.as(user, `select public.record_review('open_design', $1, $2, $3, $4, $5) as id`, [
    id,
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

describe('Open design reviews (migration 0495)', () => {
  it('needs the lesson ticks and the licence, credit and rules ticks to approve', async () => {
    await review(EDITOR, 'sent_for_review');
    await expect(review(REVIEWER, 'approved', LESSON_TICKS)).rejects.toThrow(/licence_checked/);
    await expect(review(REVIEWER, 'approved', { ...TICKS, rules_kept: false })).rejects.toThrow(
      /rules_kept/
    );
    await review(REVIEWER, 'approved', TICKS);
  });

  it('is build-tested like a lesson', async () => {
    await review(TESTER, 'build_tested', null, 'Built it from the printed lesson: it lifts.');
    const rows = await t.owner<{ content_type: string; decision: string }>(
      `select content_type, decision from public.content_reviews order by id`
    );
    expect(rows).toEqual([{ content_type: 'open_design', decision: 'build_tested' }]);
  });

  it('takes lesson ids only', async () => {
    await expect(review(EDITOR, 'sent_for_review', null, null, 'cardboard-arm')).rejects.toThrow(
      /lesson id/
    );
  });
});
