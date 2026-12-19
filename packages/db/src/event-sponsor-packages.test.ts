// Event sponsor packages (migration 0303; event builder EV-58, behind the sponsors switch CPT-7):
// an official event's organiser groups sponsors from the back office's list into packages; the
// event's pages show packages with their sponsors, never the asking price.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const MANAGER = '00000000-0000-4000-8000-000000000013';
const OUTSIDER = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let comp: string;
let acme: string;
let bolt: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

interface View {
  can_edit: boolean;
  packages: {
    id: string;
    name: string;
    places: number | null;
    price_cents: number | null;
    sponsors: { id: string | null; name: string; link: string | null }[];
  }[];
  sponsors: { id: string; name: string }[] | null;
}
const view = async (who: string | null) =>
  (
    await one(
      who === null
        ? t.anon<{ v: View | null }>(`select public.event_sponsor_packages($1) as v`, [comp])
        : t.as<{ v: View | null }>(who, `select public.event_sponsor_packages($1) as v`, [comp])
    )
  ).v;
const save = async (p: Record<string, unknown>, id: string | null = null) =>
  (
    await one(
      t.as<{ id: string }>(ROOT, `select public.save_sponsor_package($1, $2, $3::jsonb) as id`, [
        comp,
        id,
        JSON.stringify(p)
      ])
    )
  ).id;
const put = (pkg: string, sponsor: string, on = true) =>
  t.as(ROOT, `select public.set_package_sponsor($1, $2, $3)`, [pkg, sponsor, on]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [MANAGER]: 'manager@example.org',
    [OUTSIDER]: 'outsider@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  for (const u of [MANAGER, OUTSIDER]) await t.as(u, `select public.touch_adult()`);
  const sponsor = async (name: string) =>
    (
      await one(
        t.as<{ id: string }>(
          MANAGER,
          `select public.save_sponsor(null, $1, 'Proud to back young builders',
             'https://example.org/', null, true) as id`,
          [name]
        )
      )
    ).id;
  acme = await sponsor('Acme Motors');
  bolt = await sponsor('Bolt Labs');
  ({ id: comp } = await one(
    t.as<{ id: string }>(
      ROOT,
      `select public.save_official_competition(null, 'Rhino Run', 'A line race for everyone.',
         'robot_timed'::public.competition_format, null, array['4-6'], $1::timestamptz,
         $2::timestamptz, 1, 3, 3) as id`,
      [inDays(-1), inDays(10)]
    )
  ));
  await t.as(ROOT, `select public.set_official_competition_status($1, 'open')`, [comp]);
});

describe('event sponsor packages', () => {
  it('lets the organiser make packages and fill them from the sponsor list', async () => {
    await expect(
      t.as(OUTSIDER, `select public.save_sponsor_package($1, null, '{"name":"Gold"}')`, [comp])
    ).rejects.toThrow(/organiser/);
    const gold = await save({
      name: 'Gold',
      benefits: ['Logo on the big screen', 'A stand at the event'],
      places: 1,
      price_cents: 500000,
      rank: 1
    });
    const friend = await save({ name: 'Friend', places: 5, rank: 2 });
    await expect(save({ name: 'x' })).rejects.toThrow(/name/);
    await expect(save({ name: 'Too many', places: 30 })).rejects.toThrow(/1 to 20/);

    // Nothing is shown publicly until a package has a sponsor.
    expect((await view(null))?.packages).toEqual([]);
    const ed = await view(ROOT);
    expect(ed?.can_edit).toBe(true);
    expect(ed?.packages.map((p) => [p.name, p.price_cents])).toEqual([
      ['Gold', 500000],
      ['Friend', null]
    ]);
    expect(ed?.sponsors?.map((s) => s.name)).toEqual(['Acme Motors', 'Bolt Labs']);

    await put(gold, acme);
    await expect(put(gold, bolt)).rejects.toThrow(/full/);
    await expect(put(friend, acme)).rejects.toThrow(/already/);
    await put(friend, bolt);
    await expect(save({ name: 'Gold', places: 0 }, gold)).rejects.toThrow(/1 to 20/);

    const pub = await view(null);
    expect(pub?.can_edit).toBe(false);
    expect(pub?.sponsors).toBeNull();
    expect(pub?.packages.map((p) => [p.name, p.price_cents, p.places])).toEqual([
      ['Gold', null, null],
      ['Friend', null, null]
    ]);
    expect(pub?.packages[0]?.sponsors).toEqual([
      expect.objectContaining({ id: null, name: 'Acme Motors', link: 'https://example.org/' })
    ]);
    expect(
      (await one(t.anon<{ ids: string[] }>(`select public.events_with_sponsor_packages() as ids`)))
        .ids
    ).toEqual([comp]);

    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'events.sponsor_package'`
    );
    expect(audit[0]?.n).toBe(2);

    // A retired sponsor drops out; taking a sponsor out frees its place.
    await t.as(MANAGER, `select public.retire_sponsor($1, true, 'Contract ended')`, [bolt]);
    expect((await view(null))?.packages.map((p) => p.name)).toEqual(['Gold']);
    await put(gold, acme, false);
    await expect(put(gold, acme, false)).rejects.toThrow(/not in the package/);
    await t.as(ROOT, `select public.delete_sponsor_package($1)`, [friend]);
    expect((await view(ROOT))?.packages.map((p) => p.name)).toEqual(['Gold']);
  });

  it('is off with the sponsors module, and for events that are not official', async () => {
    const gold = await save({ name: 'Gold' });
    await put(gold, acme);
    await t.owner(`update public.module_switches set is_on = false where module = 'sponsors'`);
    expect(await view(null)).toBeNull();
    await expect(save({ name: 'Silver' })).rejects.toThrow(/switched off/);
    await t.owner(`update public.module_switches set is_on = true where module = 'sponsors'`);
    await t.owner(
      `update public.module_switches set is_on = false where module = 'event_sponsor_packages'`
    );
    expect(await view(ROOT)).toBeNull();
    expect(
      (await one(t.anon<{ ids: string[] }>(`select public.events_with_sponsor_packages() as ids`)))
        .ids
    ).toEqual([]);
  });
});
