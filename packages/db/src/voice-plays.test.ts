// Voice plays (VO-b2, migration 0247): counted anonymously into stats_daily, per item, voice,
// language and learner or adult; nothing about the person or the phone.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({});
});

const cells = () =>
  t.owner<{
    item: string;
    kind: string;
    language: string;
    user_type: string | null;
    value: string;
  }>(
    `select item, kind, language, user_type, value::text
       from public.stats_daily where measure = 'voice_plays' order by kind, user_type nulls first`
  );

describe('voice plays (VO-12)', () => {
  it('counts plays signed out, skipping bad ones', async () => {
    const plays = [
      { item: 'cyber.one-time-codes', voice: 'phone', language: 'en' },
      { item: 'cyber.one-time-codes', voice: 'phone', language: 'en' },
      { item: 'cyber.one-time-codes', voice: 'recording', language: 'en' },
      { item: 'cyber.one-time-codes', voice: 'clone', language: 'en' },
      { item: 'Not an item!', voice: 'phone', language: 'en' },
      { item: 'cyber.one-time-codes', voice: 'phone', language: 'English' }
    ];
    const [r] = await t.anon<{ n: number }>(`select public.count_voice_plays($1::jsonb) as n`, [
      JSON.stringify(plays)
    ]);
    expect(r?.n).toBe(3);
    await t.anon(`select public.count_voice_plays($1::jsonb, 'learner')`, [
      JSON.stringify([{ item: 'cyber.one-time-codes', voice: 'phone', language: 'en' }])
    ]);
    expect(await cells()).toEqual([
      { item: 'cyber.one-time-codes', kind: 'phone', language: 'en', user_type: null, value: '2' },
      {
        item: 'cyber.one-time-codes',
        kind: 'phone',
        language: 'en',
        user_type: 'learner',
        value: '1'
      },
      {
        item: 'cyber.one-time-codes',
        kind: 'recording',
        language: 'en',
        user_type: null,
        value: '1'
      }
    ]);
  });

  it('refuses more than 20 at a time and reads nothing back', async () => {
    const many = Array.from({ length: 21 }, () => ({
      item: 'cyber.x',
      voice: 'phone',
      language: 'en'
    }));
    await expect(
      t.anon(`select public.count_voice_plays($1::jsonb)`, [JSON.stringify(many)])
    ).rejects.toThrow(/at most 20/);
    await expect(t.anon(`select * from public.stats_daily`)).rejects.toThrow();
  });
});
