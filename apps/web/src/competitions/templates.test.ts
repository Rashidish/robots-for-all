// Today's formats as event templates (event builder EV-6): the built-in templates must say what the
// competitions code and database do today, so moving to templates changes nothing for organisers.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as events from '../../../../packages/events/src/template';
import { AWARD_KINDS, CRITERIA, SPREAD_FLAG } from './awards';
import { BRACKETS, ENTRY, emptyForm, FORMATS } from './forms';
import { PENALTY_MS } from './judging';

const need = <T>(x: T): NonNullable<T> => {
  if (x === null || x === undefined) throw new Error('missing');
  return x;
};
const ROOT = join(import.meta.dirname, '../../../../');
const tpl = (id: string) =>
  events.Template.parse(
    JSON.parse(readFileSync(join(ROOT, 'content/events', id, 'template.json'), 'utf8'))
  );
const sql = (name: string) => readFileSync(join(ROOT, 'packages/db/migrations', name), 'utf8');

describe("built-in templates match today's competitions", () => {
  it('has a template for every format', () => {
    // A Try it round (machines TI-c2d2) is one Try it challenge and a remote build (SUB-4d) is
    // judged from hand-ins, not events built from blocks, so neither has an event template.
    expect(Object.keys(events.FORMAT_TEMPLATES).sort()).toEqual(
      FORMATS.filter((f) => f !== 'tryit_round' && f !== 'build_remote').sort()
    );
  });
  it('shares the brackets, entry kinds, criteria and awards', () => {
    expect(events.BRACKETS).toEqual(BRACKETS);
    expect(events.RUBRIC_CRITERIA).toEqual(CRITERIA);
    expect(events.AWARD_KINDS).toEqual(AWARD_KINDS);
    expect(events.registration.settings.parse({ ...defaults(), entry: ENTRY[2] })).toBeTruthy();
  });
  it('uses the set-up form defaults', () => {
    const f = emptyForm();
    for (const id of Object.values(events.FORMAT_TEMPLATES)) {
      const r = need(events.settingsOf(tpl(id), 'registration'));
      expect(r).toEqual(defaults());
      expect([f.teamMin, f.teamMax, f.brackets, f.entry]).toEqual([
        r.team_min,
        r.team_max,
        r.brackets,
        r.entry
      ]);
    }
    for (const id of ['simulator-challenge', 'season-skills-run', 'surprise-maze-day'])
      expect(
        need(events.settingsOf<{ max_attempts: number }>(tpl(id), 'simulator_entries')).max_attempts
      ).toBe(f.attempts);
  });
  it('times runs with today’s penalty', () => {
    const t = need(events.settingsOf<{ penalty_seconds: number }>(tpl('timed-run'), 'timed_run'));
    expect(t.penalty_seconds * 1000).toBe(PENALTY_MS);
  });
  it('judges showcases with today’s rubric and spread flag', () => {
    const r = need(
      events.settingsOf<{ criteria: { id: string; max: number }[]; spread_flag: number }>(
        tpl('showcase'),
        'rubric'
      )
    );
    expect(r.criteria.map((c) => c.id)).toEqual([...CRITERIA]);
    expect(r.criteria.every((c) => c.max === 5)).toBe(true);
    expect(r.spread_flag).toBe(SPREAD_FLAG);
  });
  it('inspects robots with the database’s items', () => {
    const items = need(
      need(/inspection_items\(\)[\s\S]*?array\[([^\]]+)\]/.exec(sql('0052_event_day.sql')))[1]
    );
    const db = items.split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(events.INSPECTION_ITEMS).toEqual(db);
    for (const id of ['timed-run', 'showcase', 'robot-matches'])
      expect(events.settingsOf(tpl(id), 'inspection')).toEqual({ items: db });
  });
  it('plays matches with the database’s defaults', () => {
    const m = sql('0054_match_play.sql');
    const d = (col: string) => new RegExp(`${col} \\w+ not null default ([^ ,]+)`).exec(m)?.[1];
    const s = need(events.settingsOf<Record<string, unknown>>(tpl('robot-matches'), 'match_play'));
    expect(String(s.groups)).toBe(d('match_groups'));
    expect(String(s.advance)).toBe(d('match_advance'));
    expect(String(s.third_place)).toBe(d('match_third_place'));
    expect(String(s.win_points)).toBe(d('match_win_points'));
    expect(String(s.draw_points)).toBe(d('match_draw_points'));
    expect(s.tiebreak).toEqual([...events.TIEBREAKS]);
    expect(m).toContain("default array['points', 'difference', 'scored', 'penalties']");
  });
});

function defaults() {
  return { team_min: 1, team_max: 3, brackets: ['4-6'], entry: 'own' };
}
