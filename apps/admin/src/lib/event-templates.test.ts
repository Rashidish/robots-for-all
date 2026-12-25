import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyAction,
  blankBlock,
  builderBranch,
  copyTemplate,
  EVENT_TEMPLATE,
  fileToSave,
  organiserRecord,
  problemsOf,
  readBuilder,
  reviewBlocker,
  summariseTemplate,
  type TemplateFile
} from './event-templates';
import { canBuildEventTemplates } from './roles';
import { findBlock } from '../../../../packages/events/src/blocks';
import { fieldsOf } from '../../../../packages/events/src/forms';

const text = (id: string) =>
  readFileSync(join(import.meta.dirname, `../../../../content/events/${id}/template.json`), 'utf8');
const file = (id: string) => JSON.parse(text(id)) as TemplateFile;

/** The form the builder page would post for a draft, unchanged. */
function formOf(t: TemplateFile): {
  get: (n: string) => string | null;
  getAll: (n: string) => string[];
} {
  const entries: [string, string][] = [
    ['title', t.title],
    ['about', t.about]
  ];
  t.blocks.forEach((b, n) => {
    const def = findBlock(b.block, b.version);
    const json = new Set(
      def
        ? fieldsOf(def)
            .filter((f) => f.kind === 'json')
            .map((f) => f.key)
        : []
    );
    for (const [k, v] of Object.entries(b.settings)) {
      const name = `b${n}.${k}`;
      if (json.has(k)) entries.push([name, JSON.stringify(v)]);
      else if (typeof v === 'number') entries.push([name, String(v)]);
      else if (v === true) entries.push([name, 'on']);
      else if (typeof v === 'string') entries.push([name, v]);
      else if (Array.isArray(v))
        for (const x of v)
          if (typeof x === 'string') entries.push([name, x]);
          else {
            const row = x as Record<string, unknown>;
            entries.push([`${name}.${String(row['id'])}`, 'on']);
            for (const [c, cv] of Object.entries(row))
              if (c !== 'id') entries.push([`${name}.${String(row['id'])}.${c}`, String(cv)]);
          }
    }
    for (const k of b.organiser) entries.push([`b${n}.org.${k}`, 'on']);
  });
  return {
    get: (n) => entries.find(([k]) => k === n)?.[1] ?? null,
    getAll: (n) => entries.filter(([k]) => k === n).map(([, v]) => v)
  };
}

describe('event template builder (EV-3)', () => {
  it('reads every built-in template back from its own form unchanged', () => {
    for (const id of [
      'timed-run',
      'showcase',
      'robot-matches',
      'simulator-challenge',
      'mission-day'
    ]) {
      const t = file(id);
      const f = formOf(t);
      expect(readBuilder(t, f.get, f.getAll)).toEqual(t);
      expect(problemsOf(t)).toEqual([]);
    }
  });

  it('copies a template as a new draft at version 1', () => {
    const c = copyTemplate(file('timed-run'), 'school-sprint', 'School sprint');
    expect(c).toMatchObject({
      id: 'school-sprint',
      version: 1,
      title: 'School sprint',
      format: null,
      status: 'draft',
      origin: 'back_office',
      reviewed_by: null
    });
    expect(problemsOf(c)).toEqual([]);
  });

  it('adds, moves and removes blocks, and the checks follow', () => {
    let t = file('simulator-challenge');
    t = applyAction(t, { kind: 'add', block: 'awards' });
    expect(t.blocks.map((b) => b.block)).toEqual([
      'registration',
      'simulator_entries',
      'certificates',
      'awards'
    ]);
    t = applyAction(t, { kind: 'up', at: 3 });
    expect(t.blocks[2]?.block).toBe('awards');
    t = applyAction(t, { kind: 'add', block: 'awards' });
    expect(t.blocks).toHaveLength(4);
    t = applyAction(t, { kind: 'add', block: 'timed_run' });
    expect(problemsOf(t).join('\n')).toMatch(/needs the inspection block/);
    expect(problemsOf(t).join('\n')).toMatch(/exactly one scoring block/);
    t = applyAction(t, { kind: 'remove', at: 4 });
    expect(problemsOf(t)).toEqual([]);
  });

  it('gives an added block settings its schema accepts or flags', () => {
    expect(blankBlock('match_play')?.settings).toMatchObject({
      groups: 0,
      advance: 1,
      win_points: 1
    });
    expect(blankBlock('nothing')).toBeNull();
  });

  it('saves a change as a draft at the next version, and nothing when nothing changed', () => {
    const main = file('showcase');
    expect(fileToSave(structuredClone(main), main)).toBeNull();
    const d = structuredClone(main);
    d.title = 'Showcase (school)';
    const s = fileToSave(d, main);
    expect(s?.file).toMatchObject({ version: 2, status: 'draft', reviewed_by: null });
    expect(s?.text.endsWith('\n')).toBe(true);
    const fresh = copyTemplate(main, 'new-one', 'New one');
    expect(fileToSave(fresh, null)?.file.version).toBe(1);
  });

  it('formats a saved file like the repository (Prettier)', () => {
    const t = file('robot-matches');
    expect(fileToSave({ ...t, title: 'Robot matches' + '' }, { ...t, title: 'x' })?.text).toBe(
      text('robot-matches')
        .replace('"version": 1', '"version": 2')
        .replace('"status": "published"', '"status": "draft"')
        .replace(/"reviewed_by": "[^"]*"/, '"reviewed_by": null')
    );
  });

  it('names its branch apart from review decisions', () => {
    expect(builderBranch('rfg-2026-27', new Date('2026-12-06T10:15:00Z'))).toBe(
      'admin/event-template-rfg-2026-27-20261206-101500'
    );
  });
});

describe('event template review kind (EV-4, EV-31)', () => {
  it('summarises a template with no build test', () => {
    expect(summariseTemplate('showcase', text('showcase'))).toMatchObject({
      id: 'showcase',
      title: 'Showcase',
      status: 'published',
      buildTestedBy: 'n/a',
      version: 1
    });
  });
  it('changes only the status lines', () => {
    const before = text('timed-run');
    const after = EVENT_TEMPLATE.withStatus(before, { status: 'draft', reviewedBy: null });
    expect(JSON.parse(after)).toMatchObject({ status: 'draft', reviewed_by: null });
    expect(EVENT_TEMPLATE.onlyStatusChanged(before, after)).toBe(true);
  });
  it('sends for review only after a passing dry run', () => {
    expect(reviewBlocker(text('timed-run'))).toBeNull();
    const t = file('robot-matches');
    const m = t.blocks.find((b) => b.block === 'match_play');
    if (m) m.settings['groups'] = 16;
    expect(reviewBlocker(JSON.stringify(t))).toMatch(/can't fill 16 groups/);
  });
  it('is for competition managers only', () => {
    expect(canBuildEventTemplates(['competition_manager'])).toBe(true);
    expect(canBuildEventTemplates(['owner'])).toBe(false);
    expect(canBuildEventTemplates(['reviewer'])).toBe(false);
  });
});

describe('templates for organisers (EV-30)', () => {
  const file = (status: TemplateFile['status']): TemplateFile => ({
    ...copyTemplate(JSON.parse(text('showcase')) as TemplateFile, 'league-show', 'League show'),
    version: 3,
    status
  });
  it('a published version is made available, with the format it runs on', () => {
    expect(organiserRecord(file('published'), false)).toEqual({
      p_id: 'league-show',
      p_version: 3,
      p_format: 'robot_showcase',
      p_available: true,
      p_scoring: null
    });
  });
  it('a mission template brings its sheets, timer and draw', () => {
    const t = JSON.parse(text('mission-day')) as TemplateFile;
    const r = organiserRecord({ ...t, format: null }, false);
    expect(r?.p_format).toBe('robot_missions');
    expect(Object.keys(r?.p_scoring ?? {})).toEqual(['sheets', 'timer', 'draw']);
    // Event-day rules come with any template that has them (EV-e).
    const timed = JSON.parse(text('timed-run')) as TemplateFile;
    timed.blocks.push({
      block: 'boards',
      version: 1,
      settings: { boards: 2, per_board: 2, pairing: 'random_balanced', rotate: true },
      organiser: []
    });
    expect(organiserRecord({ ...timed, format: null }, false)?.p_scoring).toEqual({
      boards: { boards: 2, per_board: 2, pairing: 'random_balanced', rotate: true }
    });
    expect((r?.p_scoring?.['sheets'] as unknown[]).length).toBe(1);
  });
  it('a table plan brings only its project categories (EV-SF-g2a)', () => {
    const fair = JSON.parse(text('science-fair')) as TemplateFile;
    const plan = fair.blocks.find((b) => b.block === 'table_plan');
    expect(plan).toBeDefined();
    const timed = JSON.parse(text('timed-run')) as TemplateFile;
    timed.blocks.push(plan as TemplateFile['blocks'][number]);
    const scoring = organiserRecord({ ...timed, format: null }, false)?.p_scoring;
    const cats = (scoring?.['table_plan'] as { categories: { code: string }[] }).categories;
    expect(Object.keys(scoring?.['table_plan'] as object)).toEqual(['categories']);
    expect(cats).toHaveLength(13);
    expect(cats[0]?.code).toBe('BIO');
  });
  it('records the science fair as a showcase with its categories once published (EV-SF-g2a)', () => {
    const fair = JSON.parse(text('science-fair')) as TemplateFile;
    const r = organiserRecord({ ...fair, status: 'published', reviewed_by: 'a reviewer' }, false);
    expect(r?.p_format).toBe('robot_showcase');
    expect((r?.p_scoring?.['table_plan'] as { categories: unknown[] }).categories).toHaveLength(13);
    expect(organiserRecord(fair, false)).toBeNull();
  });
  it('an unpublished version is taken away only if it was recorded', () => {
    expect(organiserRecord(file('draft'), false)).toBeNull();
    expect(organiserRecord(file('draft'), true)).toMatchObject({ p_available: false });
  });
});
