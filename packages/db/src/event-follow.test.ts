// Follow this event remotely, first part (migration 0356; event builder EV-70, EV-71, EV-FO): the
// event_follow module and its price item, what the Follow page is told for anyone who can see the
// event, the Follow link on the cards, and the stream link only while its module is on.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Follow {
  id: string;
  name: string;
  on: boolean;
  stream_url: string | null;
}
const followAs = async (who: string | null, id = comp) => {
  const sql = `select public.event_follow($1) as f`;
  const rows = who
    ? await t.as<{ f: Follow | null }>(who, sql, [id])
    : await t.anon<{ f: Follow | null }>(sql, [id]);
  return rows[0]?.f ?? null;
};
const listedAs = async (who: string | null) => {
  const sql = `select public.events_with_follow() as ids`;
  const rows = who ? await t.as<{ ids: string[] }>(who, sql) : await t.anon<{ ids: string[] }>(sql);
  return rows[0]?.ids ?? [];
};
const switchOff = (module: string) =>
  t.owner(
    `update public.module_kind_defaults set is_on = false where module = $1 and kind = 'club'`,
    [module]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, STRANGER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  ));
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Robot Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
});

describe('follow this event (EV-71)', () => {
  it('is a module and a priced service, on for every kind of organiser', async () => {
    const [mod] = await t.owner<{ grp: string }>(
      `select grp from public.modules where id = 'event_follow'`
    );
    expect(mod?.grp).toBe('competitions');
    const kinds = await t.owner<{ kind: string }>(
      `select kind from public.module_kind_defaults where module = 'event_follow' and is_on`
    );
    expect(kinds).toHaveLength(6);
    const [svc] = await t.owner<{ kind: string; module: string }>(
      `select kind, module from public.event_services where id = 'follow'`
    );
    expect(svc).toEqual({ kind: 'service', module: 'event_follow' });
  });

  it('tells anyone who can see the event, with the stream link while its module is on', async () => {
    expect(await followAs(null)).toMatchObject({ name: 'Robot Day', on: true, stream_url: null });
    expect(await listedAs(null)).toContain(comp);
    await t.as(LEAD, `select public.set_event_stream($1, 'https://stream.example.org/live')`, [
      comp
    ]);
    expect((await followAs(STRANGER))?.stream_url).toBe('https://stream.example.org/live');
    await switchOff('event_stream');
    expect((await followAs(STRANGER))?.stream_url).toBeNull();
  });

  it('is off when the module is switched off, and hidden events are not told at all', async () => {
    await switchOff('event_follow');
    expect((await followAs(null))?.on).toBe(false);
    expect(await listedAs(null)).not.toContain(comp);
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    expect(await followAs(STRANGER)).toBeNull();
    expect(await followAs(null)).toBeNull();
  });

  it('lists only open events, not ones long finished', async () => {
    await t.owner(
      `update public.competitions set closes_at = now() - interval '8 days',
              opens_at = now() - interval '9 days' where id = $1`,
      [comp]
    );
    expect(await listedAs(null)).not.toContain(comp);
  });
});
