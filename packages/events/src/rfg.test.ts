// The Robotics for Good Youth Challenge 2026–27 template (event builder EV-g) against the rulebook
// (Health emergencies, the version in content/events/rfg-2026-27/rulebook-notes.md): the values a
// person would check on the printed rulebook, so a change to the template that breaks one fails here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { categoryOf } from './registration';
import { drawFor, scoreSheet, sheetFor, sheetMaximum, type SheetSettings } from './scoring';
import { checkTemplate, settingsOf, Template } from './template';

const raw: unknown = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../../content/events/rfg-2026-27/template.json'),
    'utf8'
  )
);
const t = Template.parse(raw);
const need = <T>(x: T | undefined): T => {
  if (x === undefined) throw new Error('missing');
  return x;
};
const sheets = need(settingsOf<SheetSettings>(t, 'mission_sheet'));
const junior = need(sheetFor(sheets, 'junior'));
const senior = need(sheetFor(sheets, 'senior'));

describe('Robotics for Good 2026–27 template', () => {
  it('passes every check and waits for review', () => {
    expect(checkTemplate(raw, 'rfg-2026-27')).toEqual([]);
    expect(t.status).toBe('in_review');
    expect(t.reviewed_by).toBeNull();
    expect(t.format).toBeNull();
  });

  it('has teams of up to 8 and Junior and Senior by birth year (h.2, h.3)', () => {
    const r = need(settingsOf<{ team_max: number; guest_teams: boolean }>(t, 'registration'));
    // Guest teams only: categories go by birth year, which platform accounts don't hold.
    expect([r.team_max, r.guest_teams]).toEqual([8, true]);
    expect(settingsOf(t, 'registration')).toMatchObject({ platform_teams: false });
    const c = need(settingsOf<Parameters<typeof categoryOf>[1]>(t, 'categories'));
    expect(categoryOf([2013, 2017], c, 2027)).toBe('junior');
    expect(categoryOf([2009, 2012], c, 2027)).toBe('senior');
    // A mixed team goes by its oldest member.
    expect(categoryOf([2012, 2015], c, 2027)).toBe('senior');
    expect(categoryOf([2008], c, 2027)).toBeNull();
  });

  it('runs 2-minute rounds, timer first, a reset keeping time and penalties (g.1 to g.5)', () => {
    expect(settingsOf(t, 'round_timer')).toEqual({
      seconds: 120,
      direction: 'down',
      start: 'timer_first',
      reset: 'keep_time_and_penalties',
      early_stop: true
    });
    expect(settingsOf(t, 'boards')).toMatchObject({ per_board: 2, pairing: 'random_balanced' });
  });

  it('ranks by best round with the rulebook’s tie-breakers, then a crossed knockout (i)', () => {
    expect(settingsOf(t, 'qualifying')).toEqual({
      rounds: 2,
      rank_by: 'best',
      best_n: 1,
      tiebreak: ['highest_round', 'total', 'fewest_absences', 'fewest_penalties', 'lot']
    });
    expect(settingsOf(t, 'knockout_score')).toMatchObject({ third_place: true });
  });

  it('draws the patients at random for Senior only, the same on both halves (h.2.2, h.3.2)', () => {
    const d = need(settingsOf<Parameters<typeof drawFor>[0] & object>(t, 'field_draw'));
    expect(d).toMatchObject({ positions: 12, when: 'each_round', mirrored: true });
    expect(drawFor(d, 'senior')).toBe(d);
    expect(drawFor(d, 'junior')).toBeNull();
    const broken = structuredClone(raw) as { blocks: { block: string; settings: object }[] };
    const b = need(broken.blocks.find((x) => x.block === 'field_draw'));
    b.settings = { ...b.settings, categories: ['open'] };
    expect(checkTemplate(broken)).toContain('field_draw: open is not one of the categories');
  });

  it('scores a perfect round at 250 in both categories', () => {
    const perfect = {
      sample_in_lab: 3,
      beam_placed: 2,
      quarantine_closed: 1,
      kit_placed: 10,
      kits_distributed: 1,
      red_in_hospital: 4,
      yellow_in_pcc: 4,
      green_in_recovery: 4,
      yellow_split: 1
    };
    for (const s of [junior, senior]) {
      expect(sheetMaximum(s)).toBe(250);
      expect(scoreSheet(s, perfect).total).toBe(250);
    }
  });

  it('takes the Senior mission penalties off, and only general ones for Junior (h.2.2, h.3.2, j)', () => {
    const round = {
      sample_in_lab: 1,
      sample_outside: 1,
      sample_in_quarantine: 1,
      kit_placed: 4,
      zone_without_kits: 2,
      patient_wrong_zone: 2,
      robot_touched: 1
    };
    // 15 − 3 − 5 + 12 − 20 − 6 − 20: the rulebook sets no floor, so a round can go below zero.
    expect(scoreSheet(senior, round).total).toBe(-27);
    const j = scoreSheet(junior, { sample_in_lab: 1, kit_placed: 4, robot_touched: 1 });
    expect(j.total).toBe(15 + 12 - 20);
    expect(junior.penalties.map((p) => p.id)).toEqual([
      'robot_touched',
      'field_handled',
      'program_restarted',
      'left_field'
    ]);
  });
});
