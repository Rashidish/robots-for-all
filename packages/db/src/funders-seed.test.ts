// Partners and funders register FR-SEED (migration 0526; funders register §12b): the seven leads
// from the planning chat arrive as cards to check, with their evidence, nothing sent and no
// invitation drafted, audited as a planning import; a second run adds nothing.
import { beforeAll, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;

beforeAll(async () => {
  // The test database starts without the seed (test-db.ts): run the import as migration 0526 does.
  t = await TestDb.create({});
  const first = await t.owner<{ n: number }>(`select public.fr_seed_import_2026_12_27() n`);
  expect(first[0]?.n).toBe(7);
});

describe('the seed leads', () => {
  it('arrive as seven cards to check with their evidence', async () => {
    const cards = await t.owner<{ name: string; card: string; stage: string; sources: number }>(
      `select o.name, o.card, o.stage,
         (select count(*)::int from public.fr_sources s where s.organisation_id = o.id) sources
       from public.fr_organisations o order by o.name`
    );
    expect(cards).toHaveLength(7);
    expect(cards.every((c) => c.card === 'to_check' && c.stage === 'to_check')).toBe(true);
    const ctsc = cards.find((c) => c.name === 'Cape Town Science Centre');
    expect(ctsc?.sources).toBe(2);
    // Every card but the watch lead has at least one evidence link.
    expect(cards.filter((c) => c.sources === 0).map((c) => c.name)).toEqual([
      '27four Investment Managers'
    ]);
  });

  it('keeps only role-based public addresses and a planning note on every card', async () => {
    const contacts = await t.owner<{ role: string; email: string }>(
      `select role, email from public.fr_contacts order by email`
    );
    expect(contacts.map((c) => c.email)).toEqual(['reach@ctsc.org.za', 'stemclubs@ctsc.org.za']);
    const notes = await t.owner<{ n: number }>(
      `select count(*)::int n from public.fr_activities
       where kind = 'note' and note like 'Planning import 2026-12-27.%'`
    );
    expect(notes[0]?.n).toBe(7);
  });

  it('sends nothing and drafts no invitation', async () => {
    const drafted = await t.owner<{ n: number }>(
      `select count(*)::int n from public.fr_organisations where invite_drafted_at is not null`
    );
    expect(drafted[0]?.n).toBe(0);
    const outbox = await t.owner<{ n: number }>(`select count(*)::int n from public.ob_items`);
    expect(outbox[0]?.n).toBe(0);
  });

  it('is audited as a planning import, and a second run adds nothing', async () => {
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int n from public.audit_log where action = 'funders.planning_import'
         and after ->> 'by' = 'planning import'`
    );
    expect(audit[0]?.n).toBe(7);
    const again = await t.owner<{ n: number }>(`select public.fr_seed_import_2026_12_27() n`);
    expect(again[0]?.n).toBe(0);
    const count = await t.owner<{ n: number }>(
      `select count(*)::int n from public.fr_organisations`
    );
    expect(count[0]?.n).toBe(7);
  });

  it('cannot be run by a signed-in person', async () => {
    await expect(
      t.as('00000000-0000-4000-8000-000000000099', `select public.fr_seed_import_2026_12_27()`)
    ).rejects.toThrow(/permission denied/);
  });
});
