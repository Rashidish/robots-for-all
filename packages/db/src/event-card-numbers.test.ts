// No card numbers in free text (migration 0500; event builder EV-75, EV-PAY-e1): a run of 13 to
// 19 digits, once spaces, dashes and dots are removed, is refused in the event and payment tables'
// free-text fields, by whoever writes it; the error names the field, never the text.
import { beforeAll, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;
let org: string;
let comp: string;

beforeAll(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name, province, verified_at, verified_route)
     values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
  );
  if (!o) throw new Error('no organisation');
  org = o.id;
  const [c] = await t.owner<{ id: string }>(
    `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
       closes_at, invite_code, status, visibility)
     values ($1, 'Robot Day', 'robot_timed', array['4-6'], now() - interval '1 day',
       now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
    [org]
  );
  if (!c) throw new Error('no event');
  comp = c.id;
});

const looks = async (text: string | null) => {
  const [r] = await t.anon<{ v: boolean }>(`select public.has_card_number($1) as v`, [text]);
  return r?.v;
};

describe('what looks like a card number', () => {
  it('finds 13 to 19 digits with spaces, dashes or dots between them', async () => {
    expect(await looks('Pay with 4111 1111 1111 1111')).toBe(true);
    expect(await looks('card 4111-1111-1111-1111 exp 12/29')).toBe(true);
    expect(await looks('5500.0000.0000.0004')).toBe(true);
    expect(await looks('3782 822463 10005')).toBe(true);
  });

  it('leaves phone numbers, dates, prices and empty text alone', async () => {
    expect(await looks('Call 082 555 1234 at the desk')).toBe(false);
    expect(await looks('Opens 2026-12-26 at 10:00, R150 a ticket')).toBe(false);
    expect(await looks('')).toBe(false);
    expect(await looks(null)).toBe(false);
  });
});

describe('the event tables refuse it', () => {
  it('covers every listed field, and each listed field exists', async () => {
    const fields = await t.owner<{ table_name: string; column_names: string[] }>(
      `select * from public.card_number_fields()`
    );
    expect(fields.length).toBeGreaterThanOrEqual(16);
    for (const f of fields) {
      const cols = await t.owner<{ column_name: string }>(
        `select column_name from information_schema.columns
         where table_schema = 'public' and table_name = $1`,
        [f.table_name]
      );
      for (const c of f.column_names) expect(cols.map((x) => x.column_name)).toContain(c);
      const trig = await t.owner(
        `select 1 from pg_trigger g join pg_class k on k.oid = g.tgrelid
         where k.relname = $1 and g.tgname = 'no_card_numbers'`,
        [f.table_name]
      );
      expect(trig, f.table_name).toHaveLength(1);
    }
  });

  it('refuses a card number in a text field and names the field, not the number', async () => {
    const err = await t
      .owner(`update public.competitions set description = $1 where id = $2`, [
        'Bring 4111 1111 1111 1111 to pay',
        comp
      ])
      .catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/no card numbers in description/);
    expect((err as Error).message).not.toMatch(/4111/);
    await t.owner(`update public.competitions set description = $1 where id = $2`, [
      'Bring your robot and a packed lunch.',
      comp
    ]);
  });

  it('refuses one in a list of text', async () => {
    await expect(
      t.owner(
        `insert into public.event_sponsor_packages (competition_id, name, benefits)
         values ($1, 'Gold', array['Logo on the banner', 'Pay 4111111111111111'])`,
        [comp]
      )
    ).rejects.toThrow(/no card numbers in benefits/);
  });

  it("doesn't refuse an update that leaves older text as it was", async () => {
    await t.owner(`alter table public.competitions disable trigger no_card_numbers`);
    await t.owner(`update public.competitions set description = $1 where id = $2`, [
      'Old text with 1234567890123 in it',
      comp
    ]);
    await t.owner(`alter table public.competitions enable trigger no_card_numbers`);
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [comp]);
    await expect(
      t.owner(`update public.competitions set description = $1 where id = $2`, [
        'New 1234567890123 text',
        comp
      ])
    ).rejects.toThrow(/no card numbers/);
  });
});
