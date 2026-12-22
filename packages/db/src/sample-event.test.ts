// The drafts marker and the sample events (migrations 0292, 0293): a sample is seen and paid for
// (test mode) only through the drafts site, whose /db/ function and shop copy add a secret marker
// the database checks against a hash.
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
  it('is made and removed by a super admin only, with teams and no spectator ticket (EV-70)', async () => {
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
    expect(types.map((x) => x.kind).sort()).toEqual(['paid']);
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

  it('makes a knockout sample next to the timed one; remove takes both', async () => {
    await t.as(ROOT, `select public.make_sample_event()`);
    await t.as(ROOT, `select public.make_sample_event('matches')`);
    await expect(t.as(ROOT, `select public.make_sample_event('matches')`)).rejects.toThrow(
      /already/
    );
    await expect(t.as(ROOT, `select public.make_sample_event('sumo')`)).rejects.toThrow(/timed/);
    const events = await t.owner<{ name: string; format: string }>(
      `select name, format::text from public.competitions where sample order by name`
    );
    expect(events).toEqual([
      { name: 'Rhino Patrol Challenge', format: 'robot_timed' },
      { name: 'Rhino Patrol Sumo', format: 'robot_match' }
    ]);
    expect(await t.owner(`select 1 from public.organisations where sample`)).toHaveLength(1);
    const board = await one(
      t.as<{ v: { events: { format: string }[] } }>(
        ROOT,
        `select public.sample_event_back_office() as v`
      )
    );
    expect(board.v.events.map((e) => e.format)).toEqual(['timed', 'matches']);
    await t.as(ROOT, `select public.remove_sample_event()`);
    expect(await t.owner(`select 1 from public.competitions where sample`)).toEqual([]);
  });

  it('takes test payments for the sample on the drafts preview only', async () => {
    const { id } = await one(t.as<{ id: string }>(ROOT, `select public.make_sample_event() as id`));
    await t.as(ROOT, `select public.set_drafts_site_key($1)`, [KEY]);
    const [paid] = await t.owner<{ id: string }>(
      `select id from public.ticket_types where competition_id = $1 and kind = 'paid'`,
      [id]
    );
    const buy = JSON.stringify({
      type: paid?.id,
      seats: 2,
      method: 'card',
      adult: true,
      name: 'Sam Buyer',
      email: 'sam@example.org'
    });
    const order = `select (o ->> 'reference') as reference, (o ->> 'token') as token,
                          (o ->> 'total_cents')::int as total
                     from public.ticket_order_create('${buy}'::jsonb) o`;
    // The live shop (no marker) can't sell it, whatever the legal switch says.
    await expect(t.service(order)).rejects.toThrow(/not on sale|drafts preview only/);
    const o = await one(
      t.service<{ reference: string; token: string; total: number }>(
        withHeaders({ 'x-rfa-drafts': KEY }, order)
      )
    );
    expect(o.total).toBeGreaterThanOrEqual(10000);
    const start = (provider: string, ref: string) =>
      `select public.ticket_payment_start('${o.reference}', '${o.token}', '${provider}', '${ref}') as v`;
    await expect(t.service(start('test', 'test_nomarker1'))).rejects.toThrow(
      /not open|drafts preview/
    );
    await expect(
      t.service(withHeaders({ 'x-rfa-drafts': KEY }, start('realpay', 'real_payment1')))
    ).rejects.toThrow(/test payments/);
    await t.service(withHeaders({ 'x-rfa-drafts': KEY }, start('test', 'test_sample001')));
    const s = await one(
      t.service<{ s: string }>(
        `select public.ticket_payment_result('test', 'test_sample001', true, $1) as s`,
        [o.total]
      )
    );
    expect(s.s).toBe('paid');
    // A real event's payment never starts on the drafts preview, even past the other checks.
    const second = await one(
      t.service<{ reference: string; token: string; total: number }>(
        withHeaders({ 'x-rfa-drafts': KEY }, order)
      )
    );
    await t.owner(`update public.competitions set sample = false where id = $1`, [id]);
    const insert = (headers: Record<string, string>) =>
      `with h as (select set_config('request.headers', '${JSON.stringify(headers)}', true) as x)
       insert into public.ticket_payments (order_id, provider, provider_ref, amount_cents)
       select o.id, 'test', 'test_realevt1', o.total_cents
         from public.ticket_orders o, h where o.reference = '${second.reference}' and h.x is not null`;
    await expect(t.owner(insert({ 'x-rfa-drafts': KEY }))).rejects.toThrow(/real events/);
    await t.owner(insert({}));
  });
});
