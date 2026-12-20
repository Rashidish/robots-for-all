// The licence sets a foundation's event menu (migration 0306; event builder EV-63): an owner records
// which items the licence covers, included or per event; the foundation's cart shows only those,
// and an included one costs nothing. Other organisers' events are not affected.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FOUND = '00000000-0000-4000-8000-000000000011';
const CLUB = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let foundOrg: string;
let foundComp: string;
let clubComp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

const orgWithEvent = async (kind: string, name: string, admin: string, code: string) => {
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', $1, 'Gauteng', now(), 'official_email') returning id`,
      [name]
    )
  );
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', $2, 'draft', 'public') returning id`,
      [org, code]
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, admin]
  );
  if (kind === 'foundation')
    await t.owner(`update public.organisations set kind = 'foundation' where id = $1`, [org]);
  return { org, id };
};
interface Item {
  id: string;
  basis: string;
  price_cents: number | null;
  licence: string | null;
  allowed: boolean;
}
const items = async (who: string, comp: string) =>
  (
    await one(
      t.as<{ m: { items: Item[] } }>(who, `select public.event_services_menu($1) as m`, [comp])
    )
  ).m.items;
const quoteOf = async (who: string, comp: string, p: unknown) =>
  (
    await one(
      t.as<{ q: { lines: { id: string; cents: number }[]; subtotal_cents: number } }>(
        who,
        `select public.event_services_quote($1, $2::jsonb) as q`,
        [comp, JSON.stringify(p)]
      )
    )
  ).q;
const setMenu = (who: string, menu: Record<string, string>, reason = 'Licence v1, schedule B') =>
  t.as(who, `select public.set_foundation_event_menu($1, $2::jsonb, $3)`, [
    foundOrg,
    JSON.stringify(menu),
    reason
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [FOUND]: 'found@example.org',
    [CLUB]: 'club@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [FOUND, CLUB]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key in ('guest_teams', 'foundations')`
  );
  ({ org: foundOrg, id: foundComp } = await orgWithEvent(
    'foundation',
    'Rhino Foundation',
    FOUND,
    'BCDFGHJK'
  ));
  ({ id: clubComp } = await orgWithEvent('club', 'Bolt Club', CLUB, 'BCDFGHJM'));
  await t.owner(
    `insert into public.foundation_licences (organisation_id, signed_on, version, starts_on,
       recorded_by, competitions, events)
     values ($1, current_date, 'v1', current_date, $2, true, 'open')`,
    [foundOrg, ROOT]
  );
});

describe("a foundation's event menu from its licence", () => {
  it('shows nothing until an owner records the menu, then only what the licence lists', async () => {
    const before = await items(FOUND, foundComp);
    expect(before.every((i) => !i.allowed && i.licence === 'none')).toBe(true);

    await expect(setMenu(FOUND, { timed_run: 'included' })).rejects.toThrow(/only an owner/);
    await expect(setMenu(ROOT, { timed_run: 'sometimes' })).rejects.toThrow(
      /included or per_event/
    );
    await expect(setMenu(ROOT, { nothing_here: 'included' })).rejects.toThrow(/known item/);
    await expect(setMenu(ROOT, { timed_run: 'included' }, 'no')).rejects.toThrow(/licence allows/);
    await setMenu(ROOT, { timed_run: 'included', registration: 'per_event' });

    const after = await items(FOUND, foundComp);
    expect(
      after
        .filter((i) => i.allowed)
        .map((i) => i.id)
        .sort()
    ).toEqual(['registration', 'timed_run']);
    expect(after.find((i) => i.id === 'timed_run')).toMatchObject({
      licence: 'included',
      basis: 'free'
    });
    // A club's event is not touched by any licence.
    expect((await items(CLUB, clubComp)).find((i) => i.id === 'big_screen')?.licence).toBeNull();

    const audit = await t.owner<{ after: Record<string, string> }>(
      `select after from public.audit_log where action = 'foundation.event_menu'`
    );
    expect(audit[0]?.after).toEqual({ timed_run: 'included', registration: 'per_event' });
  });

  it('prices only what the licence leaves to pay per event', async () => {
    await setMenu(ROOT, { timed_run: 'included', registration: 'per_event' });
    await t.owner(
      `update public.module_kind_defaults set is_on = true
        where module = 'event_services_pricing' and kind = 'foundation'`
    );
    await t.as(ROOT, `select public.set_event_service('timed_run', true, 'per_event', 5000)`);
    await t.as(
      ROOT,
      `select public.set_event_service('registration', true, 'per_participant', 200)`
    );
    const q = await quoteOf(FOUND, foundComp, {
      items: ['timed_run', 'registration'],
      participants: 10
    });
    expect(q.lines).toEqual([
      expect.objectContaining({ id: 'timed_run', cents: 0 }),
      expect.objectContaining({ id: 'registration', cents: 2000 })
    ]);
    expect(q.subtotal_cents).toBe(2000);
    await expect(quoteOf(FOUND, foundComp, { items: ['big_screen'] })).rejects.toThrow(
      /not included/
    );
  });
});
