import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cartReady, checkCart, checkStarter, scoringIn } from './cart';

const STARTERS = join(import.meta.dirname, '../../../content/events/starters');

describe('the cart (EV-55)', () => {
  it('adds what a choice needs, with a note', () => {
    const c = checkCart(['knockout_score', 'door_sales']);
    expect(c.items).toEqual([
      'knockout_score',
      'door_sales',
      'qualifying',
      'tickets',
      'registration',
      'mission_sheet',
      'inspection',
      'check_in'
    ]);
    expect(c.added).toContainEqual({ id: 'qualifying', for: 'knockout_score' });
    expect(c.added).toContainEqual({ id: 'tickets', for: 'door_sales' });
    expect(cartReady(c)).toBe(true);
  });

  it('flags clashes and two scoring blocks', () => {
    const c = checkCart(['match_play', 'timed_run']);
    expect(c.clashes).toEqual([['match_play', 'timed_run']]);
    expect(c.scoring).toEqual(['match_play', 'timed_run']);
    expect(cartReady(c)).toBe(false);
    expect(cartReady(checkCart([]))).toBe(false);
    expect(checkCart(['nope', 'registration']).items).toEqual(['registration']);
  });

  it("shows children's data rules for the blocks that touch it (EV-61)", () => {
    expect(checkCart(['tickets', 'certificates']).childData).toEqual([
      'certificates',
      'registration'
    ]);
  });
});

describe('starters (EV-53)', () => {
  const ids = readdirSync(STARTERS);
  it('has the starters the spec lists, each a good cart', () => {
    expect(ids.length).toBeGreaterThanOrEqual(10);
    expect(ids).toContain('blank');
    for (const id of ids) {
      const raw: unknown = JSON.parse(readFileSync(join(STARTERS, id, 'starter.json'), 'utf8'));
      expect(checkStarter(raw, id), id).toEqual([]);
    }
  });

  it('refuses unknown items, missing needs and clashes', () => {
    const base = {
      id: 'x',
      title: 'X',
      about: 'X.',
      order: 1,
      status: 'draft',
      ai_generated: true,
      reviewed_by: null
    };
    expect(checkStarter({ ...base, items: ['nope'] })).toContain('items: no such item nope');
    expect(checkStarter({ ...base, items: ['check_in'] })[0]).toMatch(/add what they need/);
    expect(
      checkStarter({
        ...base,
        items: ['registration', 'inspection', 'check_in', 'match_play', 'timed_run']
      })
    ).toContain("items: match_play can't be with timed_run");
    expect(checkStarter({ ...base, status: 'published', items: [] })[0]).toMatch(/reviewed_by/);
  });
});

describe('the Science fair starter (EV-93, EV-SF-g1)', () => {
  const raw = JSON.parse(readFileSync(join(STARTERS, 'science-fair', 'starter.json'), 'utf8')) as {
    title: string;
    items: string[];
  };

  it('carries every science fair block and is ready to order', () => {
    expect(raw.title).toBe('Expo-ready school science fair');
    for (const id of [
      'exhibition',
      'project_rubric',
      'medal_bands',
      'document_checklist',
      'next_round',
      'table_plan',
      'hall_rule',
      'inspection',
      'programme',
      'certificates'
    ])
      expect(raw.items).toContain(id);
    // The robot showcase rubric is gone: the exhibition and its project rubric score.
    expect(raw.items).not.toContain('rubric');
    const c = checkCart(raw.items);
    expect(c.added).toEqual([]);
    expect(c.scoring).toEqual(['exhibition']);
    expect(cartReady(c)).toBe(true);
  });

  it('counts the project rubric with the exhibition as one scoring block', () => {
    expect(scoringIn(['exhibition', 'project_rubric'])).toEqual(['exhibition']);
    // Without the exhibition it scores on its own (and the cart adds the exhibition it needs).
    expect(scoringIn(['project_rubric'])).toEqual(['project_rubric']);
    expect(checkCart(['project_rubric']).scoring).toEqual(['exhibition']);
    // Another scoring block beside them is still a second one.
    expect(cartReady(checkCart(['exhibition', 'project_rubric', 'timed_run']))).toBe(false);
  });
});
