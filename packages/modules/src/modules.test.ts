import { describe, expect, it } from 'vitest';
import { FEATURES, type Feature } from '../../settings/src/site';
import {
  checkRegister,
  MODULES,
  moduleDef,
  moduleOn,
  moduleStoppedBy,
  sitePlatform,
  type ModuleDef
} from './modules';
import { SUB_BY_ID } from './limits';

const allOn = Object.fromEntries(FEATURES.map((f) => [f, true])) as Record<Feature, boolean>;

describe('the module register (MOD-1)', () => {
  it('has no problems', () => {
    expect(checkRegister(MODULES)).toEqual([]);
  });

  it('finds the problems a bad register has', () => {
    const base = MODULES.find((d) => d.id === 'junior') as ModuleDef;
    const bad: ModuleDef[] = [
      ...MODULES,
      { ...base, id: 'junior' },
      { ...base, id: 'loop_a', dependsOn: ['loop_b'] },
      { ...base, id: 'loop_b', dependsOn: ['loop_a'] },
      { ...base, id: 'core_paid', dependsOn: ['seasons'] },
      { ...base, id: 'core_legal', legal: 'foundations' },
      { ...base, id: 'core_off', defaults: { ...base.defaults, school: false } },
      { ...base, id: 'lost', dependsOn: ['nothing'] }
    ];
    const msgs = checkRegister(bad).map((p) => `${p.module}: ${p.message}`);
    expect(msgs).toContain('junior: is listed twice');
    expect(msgs.some((s) => s.includes('depends on itself'))).toBe(true);
    expect(msgs).toContain("core_paid: is core, so it can't depend on the add-on seasons");
    expect(msgs).toContain('core_legal: is core, so it can have no legal switch');
    expect(msgs).toContain('core_off: is core, so it is on for every kind');
    expect(msgs).toContain('lost: depends on nothing, which is not a module');
  });

  it('gives every site switch and every competition switch a module (MOD-4)', () => {
    const noFeature = MODULES.map((d) =>
      d.id === 'seasons' ? { ...d, feature: undefined } : d
    ) as ModuleDef[];
    expect(checkRegister(noFeature).map((p) => p.message)).toContain(
      'site switch seasons belongs to no module'
    );
  });
});

describe('the check (MOD-2), in the order of spec §2', () => {
  it('stops at the legal switch first, whatever the levels below say', () => {
    expect(
      moduleStoppedBy('foundations', {
        legal: () => false,
        orgKind: 'foundation',
        orgSetting: () => true
      })
    ).toEqual({ level: 'legal', key: 'foundations' });
  });

  it('stops at the platform switch, and every module that needs it', () => {
    const features = { ...allOn, accounts: false };
    const ctx = { platform: sitePlatform(features) };
    expect(moduleStoppedBy('accounts', ctx)).toEqual({ level: 'platform' });
    expect(moduleStoppedBy('build_together_voice', ctx)).toEqual({
      level: 'needs',
      module: 'accounts',
      because: { level: 'platform' }
    });
    expect(moduleOn('junior', ctx)).toBe(true);
  });

  it('switches Where to buy and class kits off with their own site switches (MOD-g4o)', () => {
    const ctx = { platform: sitePlatform({ ...allOn, where_to_buy: false }) };
    expect(moduleOn('where_to_buy', ctx)).toBe(false);
    expect(moduleOn('class_kits', ctx)).toBe(true);
    expect(
      moduleOn('class_kits', { platform: sitePlatform({ ...allOn, class_kits: false }) })
    ).toBe(false);
  });

  it('switches the price list off with its own site switch (MOD-g4aq)', () => {
    const ctx = { platform: sitePlatform({ ...allOn, price_list: false }) };
    expect(moduleOn('price_list', ctx)).toBe(false);
    expect(moduleOn('where_to_buy', ctx)).toBe(true);
  });

  it('makes the big screen a sub-switch of competitions (MOD-g4ar)', () => {
    expect(moduleDef('competitions')?.subFeatures).toContain('big_screen');
    expect(SUB_BY_ID.get('competitions.big_screen')).toMatchObject({
      module: 'competitions',
      feature: 'big_screen'
    });
  });

  it("makes outside organisations' event branding a sub-switch of competitions (MOD-g4as)", () => {
    expect(moduleDef('competitions')?.subFeatures).toContain('event_branding');
    expect(SUB_BY_ID.get('competitions.branding')).toMatchObject({
      module: 'competitions',
      feature: 'event_branding'
    });
  });

  it("uses the organisation's own setting, else its kind's default", () => {
    const kindOff = (d: ModuleDef, k: string) => !(d.id === 'seasons' && k === 'school');
    expect(moduleStoppedBy('seasons', { orgKind: 'school', kindDefault: kindOff })).toEqual({
      level: 'kind'
    });
    expect(
      moduleOn('seasons', { orgKind: 'school', kindDefault: kindOff, orgSetting: () => true })
    ).toBe(true);
    expect(moduleStoppedBy('seasons', { orgKind: 'club', orgSetting: () => false })).toEqual({
      level: 'organisation'
    });
  });

  it('never withholds a core module from one organisation (§3)', () => {
    expect(moduleOn('lessons', { orgKind: 'school', orgSetting: () => false })).toBe(true);
    expect(moduleOn('lessons', { platform: () => false })).toBe(false);
  });

  it("checks a foundation's licence, for foundations only (level 4)", () => {
    const ctx = { licence: () => false, legal: () => true };
    expect(moduleStoppedBy('ai_drafting', { ...ctx, orgKind: 'foundation' })).toEqual({
      level: 'licence',
      key: 'ai_drafting'
    });
    expect(moduleStoppedBy('community_competitions', { ...ctx, orgKind: 'foundation' })).toEqual({
      level: 'licence',
      key: 'competitions'
    });
    expect(moduleOn('community_competitions', { ...ctx, orgKind: 'school' })).toBe(true);
  });

  it('knows nothing about a module that is not in the register', () => {
    expect(moduleStoppedBy('time_travel')).toEqual({ level: 'unknown' });
  });

  it("matches the site's competitions switch: accounts and competitions both on (CPT-8)", () => {
    for (const [accounts, competitions] of [
      [true, true],
      [true, false],
      [false, true],
      [false, false]
    ] as const)
      expect(
        moduleOn('competitions', {
          platform: sitePlatform({ ...allOn, accounts, competitions })
        })
      ).toBe(accounts && competitions);
  });
});
