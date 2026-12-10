// AI-suggested CAPS codes (migration 0160; caps-reference spec §4, CR-5).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const EDITOR = '00000000-0000-4000-8000-000000000002';
const REVIEWER = '00000000-0000-4000-8000-000000000003';
const WORDS = 'Crank-powered waving rhino. Learners build a rhino whose head nods.';

let t: TestDb;

const ask = (user: string, lesson = 'p1-crank-01', batch: string | null = null) =>
  t.as<{ id: string }>(
    user,
    `select public.caps_suggest_request($1, '{3,4}', $2, '{C.1,R.5,RS.4.3}', $3) as id`,
    [lesson, WORDS, batch]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [EDITOR]: 'editor@example.org',
    [REVIEWER]: 'reviewer@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
  await t.as(ROOT, `select public.grant_role($1, 'reviewer')`, [REVIEWER]);
});

describe('CAPS suggestions (migration 0160)', () => {
  it('lets content editors ask, once per lesson while waiting', async () => {
    const [first] = await ask(EDITOR);
    const [again] = await ask(EDITOR);
    expect(again?.id).toBe(first?.id);
    await expect(ask(REVIEWER)).rejects.toThrow('content editors and owners');
    await expect(
      t.anon(`select public.caps_suggest_request('p1-crank-01', '{3}', $1, '{C.1}')`, [WORDS])
    ).rejects.toThrow();
    const audit = await t.owner(`select action, target from public.audit_log
      where action = 'caps.suggest'`);
    expect(audit).toEqual([{ action: 'caps.suggest', target: 'p1-crank-01' }]);
  });

  it('keeps only offered codes from the AI, once each, with short reasons', async () => {
    const [req] = await ask(EDITOR);
    const taken = await t.service<{ id: string; offered: string[] }>(
      `select id, offered from public.caps_suggest_take(5)`
    );
    expect(taken).toEqual([{ id: req?.id, offered: ['C.1', 'R.5', 'RS.4.3'] }]);
    // Taken already: nothing more to take for 15 minutes.
    expect(await t.service(`select * from public.caps_suggest_take(5)`)).toEqual([]);
    await t.service(`select public.caps_suggest_record($1, $2, 'claude-haiku-5-5')`, [
      req?.id,
      JSON.stringify([
        { code: 'R.5', reason: 'Learners build a robot model from a design.' },
        { code: 'R.9', reason: 'Invented' },
        { code: 'R.5', reason: 'Again' },
        { code: 'RS.4.3', reason: 'x'.repeat(300) },
        'C.1'
      ])
    ]);
    const [mine] = await t.as<{ status: string; codes: { code: string; reason: string }[] }>(
      EDITOR,
      `select status, codes from public.caps_suggestions_for('{p1-crank-01}')`
    );
    expect(mine?.status).toBe('done');
    expect(mine?.codes.map((c) => c.code)).toEqual(['R.5', 'RS.4.3']);
    expect(mine?.codes[1]?.reason).toHaveLength(200);
    await expect(
      t.as(REVIEWER, `select * from public.caps_suggestions_for('{p1-crank-01}')`)
    ).rejects.toThrow('content editors and owners');
  });

  it('only the helper service takes and records; a bad answer fails', async () => {
    const [req] = await ask(EDITOR);
    await expect(t.as(EDITOR, `select * from public.caps_suggest_take(5)`)).rejects.toThrow();
    await t.service(`select * from public.caps_suggest_take(5)`);
    await expect(
      t.as(EDITOR, `select public.caps_suggest_record($1, '[]', 'x')`, [req?.id])
    ).rejects.toThrow();
    await t.service(`select public.caps_suggest_record($1, null, 'claude-haiku-5-5')`, [req?.id]);
    const [row] = await t.owner<{ status: string }>(`select status from public.caps_suggestions`);
    expect(row?.status).toBe('failed');
    // A failed request can be asked again.
    const [next] = await ask(EDITOR);
    expect(next?.id).not.toBe(req?.id);
  });

  it('groups a batch and stops at the daily cap', async () => {
    const batch = '00000000-0000-4000-8000-0000000000bb';
    await ask(EDITOR, 'p1-crank-01', batch);
    await ask(EDITOR, 'p1-gear-01', batch);
    const rows = await t.as<{ lesson_id: string; status: string }>(
      EDITOR,
      `select lesson_id, status from public.caps_batch($1)`,
      [batch]
    );
    expect(rows).toEqual([
      { lesson_id: 'p1-crank-01', status: 'waiting' },
      { lesson_id: 'p1-gear-01', status: 'waiting' }
    ]);
    await t.owner(
      `insert into public.caps_suggestions (lesson_id, grades, words, offered,
      requested_by) select 'p1-x-' || lpad(n::text, 2, '0'), '{4}', $1, '{C.1}', $2
      from generate_series(1, 198) n`,
      [WORDS, EDITOR]
    );
    await expect(ask(EDITOR, 'p1-lever-01')).rejects.toThrow('daily limit');
  });
});
