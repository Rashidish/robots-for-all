// Configuration → Modules → Limits (modules MOD-23, MOD-28, MOD-32): the screen built from the
// register, and the test that every declared limit is enforced by its service.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  boundsWords,
  ENFORCED,
  formatLimit,
  isFixed,
  LIMIT_BY_ID,
  LIMIT_HELP,
  type LimitDef,
  LIMITS,
  limitNeedsSecondConfirm,
  ownScreen,
  parseLimitValue,
  settableLevels,
  SUB_HELP,
  SUB_SWITCHES,
  valueProblem
} from './limits';

const limit = (id: string): LimitDef => {
  const l = LIMIT_BY_ID.get(id);
  if (!l) throw new Error(`no ${id}`);
  return l;
};
const repo = (path: string) =>
  readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8');

describe('the screen is built from the register (MOD-32)', () => {
  it('every limit and sub-switch has words', () => {
    for (const l of LIMITS) expect(LIMIT_HELP[l.id], l.id).toBeTruthy();
    for (const s of SUB_SWITCHES) expect(SUB_HELP[s.id], s.id).toBeTruthy();
    expect(Object.keys(LIMIT_HELP).sort()).toEqual(LIMITS.map((l) => l.id).sort());
  });

  it('every declared limit is enforced by its service, at the levels the screen offers', () => {
    expect(Object.keys(ENFORCED).sort()).toEqual(LIMITS.map((l) => l.id).sort());
    for (const l of LIMITS) {
      const e = ENFORCED[l.id];
      if (!e) throw new Error(`${l.id} is not enforced anywhere`);
      expect(repo(e.file), `${l.id} in ${e.file}`).toMatch(e.find);
      for (const lv of e.levels) expect(l.levels, `${l.id} at ${lv}`).toContain(lv);
      if (e.levels.length === 0) expect(isFixed(l), `${l.id} is fixed`).toBe(true);
    }
  });

  it('offers only levels that are read, never a moved-in cap’s platform value', () => {
    expect(settableLevels(limit('ai_helper.questions_per_person_day'))).toEqual([]);
    expect(settableLevels(limit('ai_helper.questions_per_learner_class_day'))).toEqual([
      'kind',
      'organisation'
    ]);
    expect(settableLevels(limit('build_together.people_per_room'))).toEqual([
      'platform',
      'kind',
      'organisation'
    ]);
    expect(settableLevels(limit('submissions.file_bytes'))).toEqual([]);
    expect(ownScreen(limit('parent_sms.messages_platform_month'))?.href).toBe('/communications/');
    expect(ownScreen(limit('ai_helper.rand_platform_month'))?.href).toBe('/helper/');
    expect(ownScreen(limit('build_together.people_per_room'))).toBeNull();
  });
});

describe('values in words and from the form', () => {
  it('rand for cents, KB for bytes, units otherwise', () => {
    expect(formatLimit(limit('ai_helper.rand_platform_month'), 50000)).toBe('R500.00');
    expect(formatLimit(limit('submissions.file_bytes'), 204800)).toBe('200 KB');
    expect(formatLimit(limit('build_together.people_per_room'), 4)).toBe('4 people');
    expect(formatLimit(limit('ai_helper.questions_per_person_day'), null)).toBe('—');
    expect(boundsWords(limit('build_together.people_per_room'))).toBe(
      'Between 2 people and 5 people.'
    );
    expect(boundsWords(limit('ai_helper_children.questions_per_child_day'))).toContain(
      'Safety: never above 5.'
    );
  });

  it('reads rand to the cent and whole numbers', () => {
    expect(parseLimitValue(limit('ai_helper.rand_platform_month'), 'R 120.50')).toEqual({
      value: 12050,
      problem: null
    });
    expect(parseLimitValue(limit('build_together.people_per_room'), '3')).toEqual({
      value: 3,
      problem: null
    });
    expect(parseLimitValue(limit('build_together.people_per_room'), '3.5').problem).toBeTruthy();
    expect(parseLimitValue(limit('ai_helper.rand_platform_month'), 'lots').problem).toBeTruthy();
  });

  it('says why a value can’t be used', () => {
    const room = limit('build_together.people_per_room');
    expect(valueProblem(room, 3, 'organisation', 4)).toBeNull();
    expect(valueProblem(room, 9, 'platform', null)).toBe(boundsWords(room));
    expect(valueProblem(room, 5, 'organisation', 4)).toBe(
      'No looser than the level above (4 people).'
    );
    expect(valueProblem(room, 3, 'unit', 4)).toBe('This limit isn’t set at this level here.');
    const child = limit('ai_helper_children.questions_per_child_day');
    expect(valueProblem(child, 8, 'kind', 5)).toBe('A safety limit can only be tightened.');
  });
});

describe('the second confirm (MOD-28)', () => {
  const room = limit('build_together.people_per_room');
  it('when a tighter value reaches more than one organisation, or the platform', () => {
    const p = { organisations: 12, set_now: null, above: 5, now: 5 };
    expect(limitNeedsSecondConfirm(room, 3, 'kind', p)).toBe(true);
    expect(limitNeedsSecondConfirm(room, 5, 'kind', p)).toBe(false);
    expect(limitNeedsSecondConfirm(room, null, 'kind', p)).toBe(false);
    expect(limitNeedsSecondConfirm(room, 3, 'organisation', { ...p, organisations: 1 })).toBe(
      false
    );
    expect(limitNeedsSecondConfirm(room, 4, 'platform', { ...p, organisations: 0 })).toBe(true);
  });
});
