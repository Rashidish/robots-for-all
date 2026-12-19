// The drafts marker and the sample event (migration 0292): the sample is seen only through the
// drafts site, whose /db/ function adds a secret marker the database checks against a hash.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000021';
const KEY = 'drafts-key-for-the-test-0123456789abcdef';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
/** Runs a query with the request headers PostgREST would set. */
const withHeaders = (headers: Record<string, string>, sql: string) =>
  `select q.* from (select set_config('request.headers', '${JSON.stringify(headers)}', true)) h,
     lateral (${sql}) q`;
const listed = async (headers: Record<string, string>) =>
  (
    await t.anon<{ name: string }>(
      withHeaders(headers, 'select name from public.competitions_list()')
    )
  ).map((r) => r.name);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [OTHER]: 'other@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ROOT, OTHER]) await t.as(u, `select public.touch_adult()`);
});

describe('the sample event (drafts preview only)', () => {
  it('is made and removed by a super admin only, with teams and free tickets', async () => {
    await expect(t.as(OTHER, `select public.make_sample_event()`)).rejects.toThrow(/super admin/);
    const { id } = await one(t.as<{ id: string }>(ROOT, `select public.make_sample_event() as id`));
    await expect(t.as(ROOT, `select public.make_sample_event()`)).rejects.toThrow(/already/);
    const teams = await t.owner<{ name: string; checked_in: string | null }>(
      `select name, checked_in from public.competition_teams where competition_id = $1`,
      [id]
    );
    expect(teams).toHaveLength(8);
    expect(teams.every((x) => x.checked_in === null)).toBe(true);
    const types = await t.owner<{ kind: string }>(
      `select kind from public.ticket_types where competition_id = $1`,
      [id]
    );
    expect(types.map((x) => x.kind)).toEqual(['free']);
    await expect(t.as(OTHER, `select public.remove_sample_event()`)).rejects.toThrow(/super admin/);
    await t.as(ROOT, `select public.remove_sample_event()`);
    expect(await t.owner(`select 1 from public.competitions where sample`)).toEqual([]);
    expect(await t.owner(`select 1 from public.organisations where sample`)).toEqual([]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.sample%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(['events.sample_made', 'events.sample_removed']);
  });

  it('shows only through the drafts site, with the right key', async () => {
    const { id } = await one(t.as<{ id: string }>(ROOT, `select public.make_sample_event() as id`));
    // No key set yet: nobody sees it, even with a marker.
    expect(await listed({ 'x-rfa-drafts': KEY })).not.toContain('Rhino Patrol Challenge');
    await expect(t.as(OTHER, `select public.set_drafts_site_key($1)`, [KEY])).rejects.toThrow(
      /super admin/
    );
    await expect(t.as(ROOT, `select public.set_drafts_site_key('short')`)).rejects.toThrow(/32/);
    await t.as(ROOT, `select public.set_drafts_site_key($1)`, [KEY]);
    expect(await listed({})).not.toContain('Rhino Patrol Challenge');
    expect(await listed({ 'x-rfa-drafts': `${KEY}x` })).not.toContain('Rhino Patrol Challenge');
    expect(await listed({ 'x-rfa-drafts': KEY })).toContain('Rhino Patrol Challenge');
    // Tickets by link: only on drafts.
    const tickets = async (h: Record<string, string>) =>
      (
        await one(
          t.anon<{ v: unknown[] }>(withHeaders(h, `select public.event_tickets('${id}') as v`))
        )
      ).v;
    expect(await tickets({})).toEqual([]);
    expect(await tickets({ 'x-rfa-drafts': KEY })).toHaveLength(1);
    // Even the super admin who organises it doesn't see it on the live site.
    const mine = await t.as<{ name: string }>(ROOT, `select name from public.competitions_list()`);
    expect(mine.map((r) => r.name)).not.toContain('Rhino Patrol Challenge');
    // And the rules underneath can't be called directly to get round the check.
    const seen = await one(
      t.as<{ v: boolean }>(ROOT, `select public.can_see_competition_rules($1) as v`, [id])
    ).catch(() => null);
    expect(seen).toBeNull();
    // Only the key's hash is kept.
    const [k] = await t.owner<{ key_hash: string }>(`select key_hash from public.drafts_site_key`);
    expect(k?.key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(k?.key_hash).not.toContain(KEY);
  });
});
