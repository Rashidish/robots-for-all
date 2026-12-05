// Assessment ASM-2b (migration 0075): assessment packs and rubrics are reviewed like Electronics
// maps, each with its own checklist and no build test; a pack's id is "<phase>-<year>".
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const REVIEWER = '00000000-0000-4000-8000-000000000003';
const TESTER = '00000000-0000-4000-8000-000000000004';
const PR = 'https://github.com/Rashidish/robots-for-all/pull/401';
const PACK_TICKS = {
  sources_right: true,
  pending_marked: true,
  layout_right: true,
  weights_right: true,
  scale_right: true,
  rubrics_right: true,
  no_gender: true,
  ai_read: true
};
const RUBRIC_TICKS = {
  matches_annexure: true,
  plain_words: true,
  levels_distinct: true,
  right_grades: true,
  every_language: true,
  ai_read: true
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

describe('assessment pack and rubric reviews (migration 0075)', () => {
  it('a pack needs every tick, and a reviewer who did not send it', async () => {
    await review('assessment_pack', 'senior-2027', EDITOR, 'sent_for_review');
    await expect(
      review('assessment_pack', 'senior-2027', REVIEWER, 'approved', {
        ...PACK_TICKS,
        weights_right: false
      })
    ).rejects.toThrow(/weights_right/);
    await review('assessment_pack', 'senior-2027', REVIEWER, 'approved', PACK_TICKS);
    const rows = await t.owner<{ content_type: string; decision: string }>(
      `select content_type, decision from public.content_reviews order by id`
    );
    expect(rows.map((r) => r.decision)).toEqual(['sent_for_review', 'approved']);
    expect(rows[0]?.content_type).toBe('assessment_pack');
  });

  it('a pack id is "<phase>-<year>"; packs and rubrics have no build test', async () => {
    await expect(review('assessment_pack', 'senior', EDITOR, 'sent_for_review')).rejects.toThrow(
      /senior-2027/
    );
    await expect(
      review('assessment_pack', 'senior-2027', TESTER, 'build_tested', null, 'Built it on a desk.')
    ).rejects.toThrow(/no build test/);
    await expect(
      review('rubric', 'coding-practical', TESTER, 'build_tested', null, 'Built it on a desk.')
    ).rejects.toThrow(/no build test/);
  });

  it('a rubric needs its own checklist', async () => {
    await review('rubric', 'coding-practical', EDITOR, 'sent_for_review');
    await expect(
      review('rubric', 'coding-practical', REVIEWER, 'approved', PACK_TICKS)
    ).rejects.toThrow(/matches_annexure/);
    await review('rubric', 'coding-practical', REVIEWER, 'approved', RUBRIC_TICKS);
  });
});
