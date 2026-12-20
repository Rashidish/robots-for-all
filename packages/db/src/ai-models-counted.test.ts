// AI models counted (AI-26, migration 0280): anonymously into stats_daily, per kind of model,
// what happened, language and learner or adult; never samples, and nothing about the person.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({});
});

const cells = () =>
  t.owner<{ item: string; kind: string; user_type: string | null; value: string }>(
    `select item, kind, user_type, value::text from public.stats_daily
      where measure = 'ai_models' order by item, kind, user_type nulls first`
  );

describe('AI models counted (AI-26)', () => {
  it('counts models signed out, skipping anything that is not a kind of model', async () => {
    const events = [
      { item: 'drawing', kind: 'trained', language: 'en' },
      { item: 'drawing', kind: 'trained', language: 'en' },
      { item: 'drawing', kind: 'to_code', language: 'en' },
      { item: 'maze', kind: 'trained', language: 'en' },
      { item: 'my-secret-words', kind: 'trained', language: 'en' },
      { item: 'drawing', kind: 'samples', language: 'en' },
      { item: 'words', kind: 'trained', language: 'English' }
    ];
    const [r] = await t.anon<{ n: number }>(`select public.count_ai_models($1::jsonb) as n`, [
      JSON.stringify(events)
    ]);
    expect(r?.n).toBe(4);
    await t.anon(`select public.count_ai_models($1::jsonb, 'learner')`, [
      JSON.stringify([{ item: 'drawing', kind: 'trained', language: 'en' }])
    ]);
    expect(await cells()).toEqual([
      { item: 'drawing', kind: 'to_code', user_type: null, value: '1' },
      { item: 'drawing', kind: 'trained', user_type: null, value: '2' },
      { item: 'drawing', kind: 'trained', user_type: 'learner', value: '1' },
      { item: 'maze', kind: 'trained', user_type: null, value: '1' }
    ]);
  });

  it('takes at most 20 at a time', async () => {
    const many = Array.from({ length: 21 }, () => ({
      item: 'words',
      kind: 'trained',
      language: 'en'
    }));
    await expect(
      t.anon(`select public.count_ai_models($1::jsonb)`, [JSON.stringify(many)])
    ).rejects.toThrow(/at most 20/);
  });
});
