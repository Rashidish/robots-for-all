// Electronics step E-4 (migration 0034): topics and maps are reviewed like Machines topics, each
// with its own checklist (electrical safety included) and no build test, and can be withdrawn.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const REVIEWER = '00000000-0000-4000-8000-000000000003';
const TESTER = '00000000-0000-4000-8000-000000000004';
const PR = 'https://github.com/Rashidish/robots-for-all/pull/401';
const TOPIC_TICKS = {
  explains_right: true,
  electrical_safety: true,
  stand_ins: true,
  picture_no_words: true,
  age_language: true,
  caps: true,
  prices: true,
  ai_read: true,
  history: true
};
const MAP_TICKS = {
  parts_right: true,
  all_families: true,
  electrical_safety: true,
  picture_no_words: true,
  list_alone: true,
  ai_read: true,
  history: true
};
let t: TestDb;

const review = (
  type: string,
  id: string,
  user: string,
  decision: string,
  checklist: unknown = null,
  notes: string | null = null
) =>
  t.as(user, `select public.record_review($1, $2, $3, $4, $5, $6) as id`, [
    type,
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

describe('Electronics reviews (migration 0034)', () => {
  it('a topic needs every tick, electrical safety included', async () => {
    await review('electronics', 'led', EDITOR, 'sent_for_review');
    await expect(
      review('electronics', 'led', REVIEWER, 'approved', {
        ...TOPIC_TICKS,
        electrical_safety: false
      })
    ).rejects.toThrow(/electrical_safety/);
    await review('electronics', 'led', REVIEWER, 'approved', TOPIC_TICKS);
  });

  it('a map has its own checklist', async () => {
    await review('electronics_map', 'two-wheel-car', EDITOR, 'sent_for_review');
    await expect(
      review('electronics_map', 'two-wheel-car', REVIEWER, 'approved', TOPIC_TICKS)
    ).rejects.toThrow(/parts_right/);
    await review('electronics_map', 'two-wheel-car', REVIEWER, 'approved', MAP_TICKS);
    const rows = await t.owner<{ content_type: string; decision: string }>(
      `select content_type, decision from public.content_reviews order by id`
    );
    expect(rows).toEqual([
      { content_type: 'electronics_map', decision: 'sent_for_review' },
      { content_type: 'electronics_map', decision: 'approved' }
    ]);
  });

  it('neither has a build test', async () => {
    for (const [type, id] of [
      ['electronics', 'led'],
      ['electronics_map', 'rhino-collar']
    ] as const)
      await expect(
        review(type, id, TESTER, 'build_tested', null, 'built and tested it')
      ).rejects.toThrow(/no build test/);
  });

  it('Machines topics are unchanged', async () => {
    await review('machine', 'bushing', EDITOR, 'sent_for_review');
    await expect(review('machine', 'bushing', REVIEWER, 'approved', TOPIC_TICKS)).rejects.toThrow(
      /safety/
    );
  });

  it('topics and maps can be withdrawn by a reviewer', async () => {
    await t.as(
      REVIEWER,
      `select public.record_withdrawal('electronics', 'battery-pack', 'withdrawn', 'Wrong voltage on the card', $1)`,
      [PR]
    );
    await t.as(
      REVIEWER,
      `select public.record_withdrawal('electronics_map', 'robot-body', 'withdrawn', 'A number points at the wrong part', $1)`,
      [PR]
    );
    await expect(
      t.as(
        EDITOR,
        `select public.record_withdrawal('electronics', 'battery-pack', 'restored', 'The card is fixed now', $1)`,
        [PR]
      )
    ).rejects.toThrow(/owner or reviewer/);
  });
});
