// Modules MOD-f1 (docs/specs/modules.md MOD-21 to MOD-24, MOD-31): the sub-switch and limit
// register, its bounds, and the tightest value across levels.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FEATURES } from '../../settings/src/site';
import {
  effectiveLimit,
  LIMIT_BY_ID,
  LIMITS,
  limitValueProblem,
  loosest,
  registerProblems,
  SUB_SWITCHES
} from './limits';
import { MODULES } from './modules';

const limit = (id: string) => {
  const l = LIMIT_BY_ID.get(id);
  if (!l) throw new Error(`no limit ${id}`);
  return l;
};

describe('the sub-switch and limit register', () => {
  it('is sound', () => {
    expect(registerProblems()).toEqual([]);
  });

  it('holds every site switch inside a module as a sub-switch (MOD-21)', () => {
    const subs = MODULES.flatMap((m) => m.subFeatures ?? []).sort();
    expect(SUB_SWITCHES.map((s) => s.feature).sort()).toEqual(subs);
    expect(SUB_SWITCHES.every((s) => s.feature && FEATURES.includes(s.feature))).toBe(true);
  });

  it('moves today’s caps in with today’s values (MOD-31)', () => {
    expect(limit('ai_helper.questions_per_person_day').default).toBe(20);
    expect(limit('ai_helper_children.questions_per_child_day').default).toBe(5);
    expect(limit('ai_helper.questions_per_learner_class_day').default).toBe(5);
    expect(limit('build_together.people_per_room').default).toBe(5);
    expect(limit('electronics_lab.volts').default).toBe(6);
    expect(limit('impact_reports.min_group').default).toBe(10);
    expect(LIMITS.every((l) => l.source.length > 0)).toBe(true);
  });
});

describe('setting a limit (MOD-23, MOD-24)', () => {
  it('keeps values inside the bounds in code', () => {
    const l = limit('ai_helper.questions_per_person_day');
    expect(limitValueProblem(l, 30, 'platform')).toBeNull();
    expect(limitValueProblem(l, 201, 'platform')).toMatch(/between 0 and 200/);
    expect(limitValueProblem(l, 2.5, 'platform')).toMatch(/whole number/);
  });

  it('only tightens a safety limit', () => {
    const child = limit('ai_helper_children.questions_per_child_day');
    expect(loosest(child)).toBe(5);
    expect(limitValueProblem(child, 3, 'organisation')).toBeNull();
    expect(limitValueProblem(child, 6, 'platform')).toMatch(/only be tightened/);
    const group = limit('impact_reports.min_group');
    expect(limitValueProblem(group, 20, 'platform')).toBeNull();
    expect(limitValueProblem(group, 9, 'platform')).toMatch(/between 10/);
    const volts = limit('electronics_lab.volts');
    expect(limitValueProblem(volts, 9, 'platform')).not.toBeNull();
  });

  it('narrows inside the level above, never widens', () => {
    const l = limit('ai_helper.questions_per_person_day');
    expect(limitValueProblem(l, 10, 'organisation', 15)).toBeNull();
    expect(limitValueProblem(l, 18, 'organisation', 15)).toMatch(/level above/);
  });

  it('sets platform-wide counts at platform level only', () => {
    const l = limit('ai_helper.rand_platform_month');
    expect(limitValueProblem(l, 1000, 'organisation')).toMatch(/not set at organisation level/);
  });

  it('uses the tightest value of every level', () => {
    const l = limit('ai_helper.questions_per_person_day');
    expect(effectiveLimit(l, {})).toBe(20);
    expect(effectiveLimit(l, { platform: 30 })).toBe(30);
    expect(effectiveLimit(l, { platform: 30, kind: null, organisation: 15, unit: 25 })).toBe(15);
    expect(effectiveLimit(l, { organisation: 40 })).toBe(20);
    expect(effectiveLimit(l, { platform: 500 })).toBe(200);
    const child = limit('ai_helper_children.questions_per_child_day');
    expect(effectiveLimit(child, { platform: 9 })).toBe(5);
    const group = limit('impact_reports.min_group');
    expect(effectiveLimit(group, { platform: 25, organisation: 12 })).toBe(25);
  });
});

describe('the services keep the same hard limits as the register (MOD-f3b)', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const constant = (text: string, name: string) => {
    const m = new RegExp(`export const ${name} = ([0-9_]+);`).exec(text);
    if (!m?.[1]) throw new Error(`no ${name}`);
    return Number(m[1].replaceAll('_', ''));
  };
  it('rooms: people and learners per room, and the floor of people', () => {
    const room = read('../../../apps/rooms/src/room.ts');
    const people = LIMIT_BY_ID.get('build_together.people_per_room');
    const learners = LIMIT_BY_ID.get('build_together.learners_per_room');
    expect(constant(room, 'MAX_PEOPLE')).toBe(people?.ceiling);
    expect(constant(room, 'MIN_PEOPLE')).toBe(people?.floor);
    expect(constant(room, 'MAX_LEARNERS')).toBe(learners?.ceiling);
  });
  it('files: the upload size is fixed', () => {
    const bytes = LIMIT_BY_ID.get('submissions.file_bytes');
    expect(bytes?.floor).toBe(bytes?.ceiling);
    expect(constant(read('../../../apps/files/src/handler.ts'), 'MAX_BYTES')).toBe(bytes?.ceiling);
  });
});
