// Orientation videos in other languages OV-a2b (migration 0276): "<video>/<language>" is reviewed
// by a reviewer who reads that language, with its own checklist and no build test; translators
// can send one for review.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TRANSLATOR = '00000000-0000-4000-8000-000000000002';
const ZULU = '00000000-0000-4000-8000-000000000003';
const OTHER = '00000000-0000-4000-8000-000000000004';
const PR = 'https://github.com/Rashidish/robots-for-all/pull/202';
const TICKS = {
  meaning_kept: true,
  safety_exact: true,
  child_words: true,
  local_terms: true,
  captions_timed: true,
  transcript_matches: true
};
let t: TestDb;

const review = (
  user: string,
  decision: string,
  checklist: unknown = null,
  notes: string | null = null,
  id = 'lab-tour/zu'
) =>
  t.as(user, `select public.record_review('video_language', $1, $2, $3, $4, $5) as id`, [
    id,
    decision,
    checklist,
    notes,
    PR
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TRANSLATOR]: 'translator@example.org',
    [ZULU]: 'zulu@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const [user, role] of [
    [TRANSLATOR, 'translator'],
    [ZULU, 'reviewer'],
    [OTHER, 'reviewer']
  ] as const) {
    await t.as(ROOT, `select public.grant_role($1, $2)`, [user, role]);
  }
  await t.owner(
    `insert into public.admin_profiles (user_id, reviewer_name, languages)
     values ($1, 'Thandi', '{zu}'), ($2, 'Pieter', '{af}')`,
    [ZULU, OTHER]
  );
});

describe('video language reviews (migration 0276)', () => {
  it('a translator sends it; only a reviewer who reads isiZulu approves, with every tick', async () => {
    await review(TRANSLATOR, 'sent_for_review');
    await expect(review(OTHER, 'approved', TICKS)).rejects.toThrow(/reads this language/);
    await expect(review(ZULU, 'approved', { ...TICKS, captions_timed: false })).rejects.toThrow(
      /captions_timed/
    );
    await review(ZULU, 'approved', TICKS);
    const rows = await t.owner<{ content_type: string; content_id: string; decision: string }>(
      `select content_type, content_id, decision from public.content_reviews order by id`
    );
    expect(rows.map((r) => r.decision)).toEqual(['sent_for_review', 'approved']);
    expect(rows[0]).toMatchObject({ content_type: 'video_language', content_id: 'lab-tour/zu' });
  });

  it('has no build test and a "<video>/<language>" id that is not English', async () => {
    await expect(review(ZULU, 'build_tested', null, 'Built it on a phone today.')).rejects.toThrow(
      /no build test/
    );
    await expect(review(TRANSLATOR, 'sent_for_review', null, null, 'lab-tour/en')).rejects.toThrow(
      /video language/
    );
    await expect(review(TRANSLATOR, 'sent_for_review', null, null, 'lab-tour')).rejects.toThrow(
      /video language/
    );
  });
});
