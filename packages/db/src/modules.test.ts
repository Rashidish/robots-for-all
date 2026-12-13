// Modules MOD-a (migration 0178; docs/specs/modules.md MOD-1 to MOD-4): the register in the
// database matches packages/modules, one check in the order of spec §2, and CPT-8's
// per-organisation switch moved in with no change in behaviour.
import { beforeEach, describe, expect, it } from 'vitest';
import { MODULES, moduleOn, ORG_KINDS } from '../../modules/src/modules';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;

async function org(kind: string, name = 'Robot club'): Promise<string> {
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name) values ($1, $2) returning id`,
    [kind, name]
  );
  if (o === undefined) throw new Error('no organisation');
  return o.id;
}
const stoppedBy = async (module: string, orgId: string | null) =>
  (
    await t.owner<{ why: string | null }>(`select public.module_stopped_by($1, $2) as why`, [
      module,
      orgId
    ])
  )[0]?.why ?? null;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
});

describe('the module register in the database (MOD-1)', () => {
  it('is the same as packages/modules', async () => {
    const rows = await t.owner<{
      id: string;
      grp: string;
      kind: string;
      legal_key: string | null;
      depends_on: string[];
      feature: string | null;
      competition_switch: string | null;
      organiser_defaults: boolean;
      licence: string | null;
    }>(`select * from public.modules order by id`);
    const want = [...MODULES]
      .sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((d) => ({
        id: d.id,
        grp: d.group,
        kind: d.kind,
        legal_key: d.legal ?? null,
        depends_on: d.dependsOn ?? [],
        feature: d.feature ?? null,
        competition_switch: d.competitionSwitch ?? null,
        organiser_defaults: d.organiserDefaults ?? false,
        licence: d.licence ?? null
      }));
    expect(rows).toEqual(want);
    const defaults = await t.owner<{ module: string; kind: string; is_on: boolean }>(
      `select module, kind, is_on from public.module_kind_defaults`
    );
    expect(defaults).toHaveLength(MODULES.length * ORG_KINDS.length);
    for (const d of defaults) {
      const def = MODULES.find((x) => x.id === d.module);
      expect(def?.defaults[d.kind as (typeof ORG_KINDS)[number]]).toBe(d.is_on);
    }
  });
});

describe('the check (MOD-2, MOD-3)', () => {
  it('gives the same answer as the shared check for every module, today', async () => {
    const club = await org('club');
    const legalOn = new Set(
      (await t.owner<{ key: string }>(`select key from public.legal_switches where is_on`)).map(
        (r) => r.key
      )
    );
    for (const d of MODULES) {
      const why = await stoppedBy(d.id, club);
      expect([d.id, why === null]).toEqual([
        d.id,
        moduleOn(d.id, { legal: (k) => legalOn.has(k), orgKind: 'club' })
      ]);
    }
  });

  it('stops at the legal switch first, then whatever needs it', async () => {
    expect(await stoppedBy('foundations', null)).toBe('legal');
    expect(await stoppedBy('ai_drafting', null)).toBe('needs:foundations');
    await t.owner(
      `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
        where key = 'foundations'`
    );
    expect(await stoppedBy('foundations', null)).toBeNull();
  });

  it('uses the platform switch, CPT-8 for competition modules', async () => {
    await t.owner(`update public.module_switches set is_on = false where module = 'accounts'`);
    expect(await stoppedBy('accounts', null)).toBe('platform');
    expect(await stoppedBy('build_together_voice', null)).toBe('needs:accounts');
    await t.owner(`update public.module_switches set is_on = true where module = 'accounts'`);
    await t.owner(`update public.competition_switches set is_on = false where key = 'match_play'`);
    expect(await stoppedBy('match_play', null)).toBe('platform');
  });

  it("uses the organisation's own setting, else its kind's default; never for core", async () => {
    const school = await org('club', 'Hill club');
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'seasons' and kind = 'club'`
    );
    expect(await stoppedBy('seasons', school)).toBe('kind');
    expect(await stoppedBy('seasons', null)).toBeNull();
    await t.owner(
      `insert into public.module_org_settings (organisation_id, module, is_on, reason)
       values ($1, 'seasons', true, 'Pilot school for seasons')`,
      [school]
    );
    expect(await stoppedBy('seasons', school)).toBeNull();
    await expect(
      t.owner(
        `insert into public.module_org_settings (organisation_id, module, is_on, reason)
         values ($1, 'lessons', false, 'Trying to withhold lessons')`,
        [school]
      )
    ).rejects.toThrow(/core learning/);
    // Competition kinds take CPT-8's organiser switches as their defaults.
    await t.owner(
      `update public.competition_switches set is_on = false where key = 'organiser_club'`
    );
    expect(await stoppedBy('simulator_challenges', school)).toBe('kind');
    expect(await stoppedBy('official_competitions', school)).toBeNull();
  });

  it("checks a foundation's licence (level 4)", async () => {
    await t.owner(
      `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
        where key = 'foundations'`
    );
    const f = await org('foundation', 'Bright futures');
    expect(await stoppedBy('ai_drafting', f)).toBe('licence');
    expect(await stoppedBy('community_competitions', f)).toBe('licence');
    await t.owner(
      `insert into public.foundation_licences (organisation_id, signed_on, version, starts_on,
         recorded_by, ai_drafting)
       values ($1, current_date, 'v1', current_date, $2, true)`,
      [f, ROOT]
    );
    expect(await stoppedBy('ai_drafting', f)).toBeNull();
    expect(await stoppedBy('community_competitions', f)).toBe('licence');
  });

  it('knows nothing about a module not in the register', async () => {
    expect(await stoppedBy('time_travel', null)).toBe('unknown');
  });
});

describe("CPT-8's per-organisation switch moved in (MOD-4)", () => {
  it('is the organisation setting for competitions, and stops every kind', async () => {
    const club = await org('club');
    await t.as(
      ROOT,
      `select public.set_competition_org_override($1, true, 'A complaint came in')`,
      [club]
    );
    const [row] = await t.owner<{ is_on: boolean; reason: string }>(
      `select is_on, reason from public.module_org_settings
        where organisation_id = $1 and module = 'competitions'`,
      [club]
    );
    expect(row).toEqual({ is_on: false, reason: 'A complaint came in' });
    expect(await stoppedBy('competitions', club)).toBe('organisation');
    expect(await stoppedBy('match_play', club)).toBe('needs:competitions');
    await t.as(
      ROOT,
      `select public.set_competition_org_override($1, false, 'Complaint sorted out')`,
      [club]
    );
    expect(await stoppedBy('match_play', club)).toBeNull();
  });
});
