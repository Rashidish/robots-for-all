// Event builder EV-b (migration 0102): event templates are reviewed by competition managers only
// (EV-31), with their own checklist, no build test, and never approved by the person who sent them.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const MANAGER = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';
const REVIEWER = '00000000-0000-4000-8000-000000000004';
const PR = 'https://github.com/Rashidish/robots-for-all/pull/501';
const TICKS = {
  dry_run: true,
  rules_match: true,
  locked_right: true,
  fair: true,
  safety: true,
  privacy: true
};
let t: TestDb;

const review = (user: string, decision: string, checklist: unknown = null, id = 'rfg-2026-27') =>
  t.as(user, `select public.record_review($1, $2, $3, $4, $5, $6) as id`, [
    'event_template',
    id,
    decision,
    checklist,
    decision === 'approved' ? null : 'A note long enough.',
    PR
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [MANAGER]: 'manager@example.org',
    [OTHER]: 'other@example.org',
    [REVIEWER]: 'reviewer@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const [user, role] of [
    [MANAGER, 'competition_manager'],
    [OTHER, 'competition_manager'],
    [REVIEWER, 'reviewer']
  ] as const)
    await t.as(ROOT, `select public.grant_role($1, $2)`, [user, role]);
  await t.owner(
    `insert into public.admin_profiles (user_id, reviewer_name) values ($1, 'Manager 2'), ($2, 'Manager 3'), ($3, 'Reviewer 4')`,
    [MANAGER, OTHER, REVIEWER]
  );
});

describe('event template reviews (migration 0102)', () => {
  it('a competition manager sends; another approves with every tick', async () => {
    await review(MANAGER, 'sent_for_review');
    await expect(review(MANAGER, 'approved', TICKS)).rejects.toThrow(/someone else must approve/);
    await expect(review(OTHER, 'approved', { ...TICKS, fair: false })).rejects.toThrow(
      /missing: fair/
    );
    await review(OTHER, 'approved', TICKS);
    const rows = await t.as<{ content_type: string; decision: string }>(
      OTHER,
      `select content_type, decision from public.content_reviews order by id`
    );
    expect(rows.map((r) => r.decision)).toEqual(['sent_for_review', 'approved']);
  });

  it('only competition managers decide (EV-31), and there is no build test', async () => {
    await expect(review(REVIEWER, 'sent_for_review')).rejects.toThrow(/only a competition manager/);
    await review(MANAGER, 'sent_for_review');
    await expect(review(REVIEWER, 'approved', TICKS)).rejects.toThrow(/only a competition manager/);
    await expect(review(OTHER, 'build_tested')).rejects.toThrow(/no build test/);
    await expect(review(MANAGER, 'sent_for_review', null, 'Bad Id')).rejects.toThrow(/lower-case/);
  });

  it('competition managers read template history, not lessons', async () => {
    await review(MANAGER, 'sent_for_review');
    await t.as(
      REVIEWER,
      `select public.record_review('lesson', 'p1-crank-01', 'changes_requested', null, 'A note long enough.', $1)`,
      [PR]
    );
    const seen = await t.as<{ content_type: string }>(
      OTHER,
      `select content_type from public.content_reviews`
    );
    expect(seen.map((r) => r.content_type)).toEqual(['event_template']);
  });
});
