// Teacher courses TPD-1 (migration 0043): module passes (never replaced), final checks with the 70%
// rule, feedback; each adult reads only their own.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
const today = () => new Date().toISOString().slice(0, 10);
const hex = (c: string) => c.repeat(32);

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [OTHER]: 'other@example.org' });
  for (const u of [TEACHER, OTHER]) await t.as(u, `select public.touch_adult()`);
});

describe('teacher course progress (migration 0043)', () => {
  it('keeps every module pass; sending one twice is harmless', async () => {
    const pass = (id: string) =>
      t.as(
        TEACHER,
        `select public.record_module_pass($1, 'crr-foundation', 'ct-unplugged', $2::date)`,
        [id, today()]
      );
    await pass(hex('a'));
    await pass(hex('a'));
    await pass(hex('b')); // Repeat module: a second pass, kept as well (PD-12).
    expect(await t.as(TEACHER, `select module_id from public.course_module_passes`)).toHaveLength(
      2
    );
    expect(await t.as(OTHER, `select module_id from public.course_module_passes`)).toHaveLength(0);
  });

  it('marks a final check passed at 70%; refuses nonsense', async () => {
    const final = (id: string, score: number, total: number) =>
      t.as(TEACHER, `select public.record_final_check($1, 'crr-foundation', $2, $3, $4::date)`, [
        id,
        score,
        total,
        today()
      ]);
    await final(hex('a'), 8, 12);
    await final(hex('b'), 9, 12);
    expect(
      await t.as(TEACHER, `select score, passed from public.course_final_checks order by score`)
    ).toEqual([
      { score: 8, passed: false },
      { score: 9, passed: true }
    ]);
    await expect(final(hex('c'), 13, 12)).rejects.toThrow(/course_final_checks_score/);
    await expect(
      t.as(TEACHER, `select public.record_final_check($1, 'crr-foundation', 1, 3, '2099-01-01')`, [
        hex('d')
      ])
    ).rejects.toThrow(/not the future/);
  });

  it('keeps feedback with 1–5 ratings and an optional comment', async () => {
    const give = (id: string, rating: number, comment: string | null) =>
      t.as(
        TEACHER,
        `select public.give_course_feedback($1, 'crr-foundation', 'ct-unplugged', $2, 4, 3, 5, $3, $4::date)`,
        [id, rating, comment, today()]
      );
    await give(hex('a'), 5, '  ');
    await give(hex('b'), 4, 'Very practical');
    expect(
      await t.as(TEACHER, `select content, comment from public.course_feedback order by content`)
    ).toEqual([
      { content: 4, comment: 'Very practical' },
      { content: 5, comment: null }
    ]);
    await expect(give(hex('c'), 6, null)).rejects.toThrow(/content_check/);
    await expect(give(hex('d'), 3, 'x'.repeat(501))).rejects.toThrow(/comment_check/);
  });

  it('needs an adult signed in; nobody writes the tables directly', async () => {
    await expect(
      t.anon(
        `select public.record_module_pass($1, 'crr-foundation', 'ct-unplugged', current_date)`,
        [hex('a')]
      )
    ).rejects.toThrow();
    await expect(
      t.as(
        TEACHER,
        `insert into public.course_module_passes (id, user_id, course_id, module_id, passed_on)
         values ($1, $2, 'crr-foundation', 'x', current_date)`,
        [hex('e'), TEACHER]
      )
    ).rejects.toThrow(/permission/);
  });
});
