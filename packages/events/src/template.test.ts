import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkTemplate,
  EXPORT_FILES,
  FORMAT_TEMPLATES,
  LIBRARY,
  REPORT_FILLS,
  runsAs,
  Template
} from './template';

const ROOT = join(import.meta.dirname, '../../../content/events');
const folders = readdirSync(ROOT, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(ROOT, d.name, 'template.json')))
  .map((d) => d.name);
const read = (id: string): unknown =>
  JSON.parse(readFileSync(join(ROOT, id, 'template.json'), 'utf8'));

describe('the block library', () => {
  it('has each block say who uses it, whether it touches children and what it feeds (EV-57)', () => {
    const reports: readonly string[] = [...EXPORT_FILES, ...REPORT_FILLS];
    for (const b of LIBRARY) {
      expect(b.uses.length, b.id).toBeGreaterThan(0);
      for (const f of b.feeds) expect(reports, `${b.id} feeds ${f}`).toContain(f);
    }
    // Every export and report statistic is fed by a block.
    const fed = new Set(LIBRARY.flatMap((b) => b.feeds));
    expect(reports.filter((r) => !fed.has(r))).toEqual([]);
    // Every version of a block agrees on children's data, so the cart's rules don't depend on it.
    for (const id of new Set(LIBRARY.map((b) => b.id)))
      expect(new Set(LIBRARY.filter((b) => b.id === id).map((b) => b.children)).size, id).toBe(1);
  });

  it('lists each block version once', () => {
    const keys = LIBRARY.map((b) => `${b.id}@${b.version}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('only requires and excludes blocks it knows', () => {
    const ids = new Set(LIBRARY.map((b) => b.id));
    for (const b of LIBRARY)
      for (const r of [...b.requires, ...b.excludes]) expect(ids).toContain(r);
  });
});

describe('content/events templates', () => {
  it.each(folders)('%s passes every check', (id) => {
    expect(checkTemplate(read(id), id)).toEqual([]);
  });
  it("carries every one of today's formats (EV-6)", () => {
    for (const [format, id] of Object.entries(FORMAT_TEMPLATES)) {
      expect(folders).toContain(id);
      expect(Template.parse(read(id)).format).toBe(format);
    }
  });
  it('a copy without a format runs as its scoring block’s format (EV-30)', () => {
    for (const [format, id] of Object.entries(FORMAT_TEMPLATES)) {
      const t = Template.parse(read(id));
      expect(runsAs(t)).toBe(format);
      expect(runsAs({ ...t, format: null })).toBe(format);
    }
    expect(runsAs({ format: null, blocks: [] })).toBeNull();
  });
});

interface Raw {
  format: string | null;
  reviewed_by: string | null;
  blocks: {
    block: string;
    version: number;
    settings: Record<string, unknown>;
    organiser?: string[];
  }[];
}

const at = (t: Raw, n: number) => {
  const b = t.blocks[n];
  if (!b) throw new Error(`no block ${n}`);
  return b;
};

describe('checkTemplate', () => {
  const good = () => structuredClone(read('timed-run')) as Raw;
  it('finds a block that is missing from the library or at the wrong version', () => {
    const t = good();
    at(t, 3).version = 9;
    t.blocks.push({ block: 'laser_tag', version: 1, settings: {} });
    const p = checkTemplate(t, 'timed-run');
    expect(p).toContain('blocks.3 (timed_run): no version 9');
    expect(p).toContain('blocks.6 (laser_tag): no such block');
  });
  it('checks settings against the block schema', () => {
    const t = good();
    at(t, 0).settings.team_min = 4;
    at(t, 0).settings.team_max = 2;
    at(t, 2).settings.items = ['size', 'size'];
    at(t, 3).settings.extra = 1;
    const p = checkTemplate(t).join('\n');
    expect(p).toMatch(/team_min is more than team_max/);
    expect(p).toMatch(/each item once/);
    expect(p).toMatch(/blocks\.3 \(timed_run\)\.settings/);
  });
  it('checks blocks against each other', () => {
    const t = good();
    t.blocks = t.blocks.filter((b) => b.block !== 'inspection');
    t.blocks.push(structuredClone(at(t, 0)));
    t.blocks.push({
      block: 'match_play',
      version: 1,
      settings: Template.parse(read('robot-matches')).blocks[3]?.settings ?? {}
    });
    const p = checkTemplate(t);
    expect(p).toContain('blocks.2 (timed_run): needs the inspection block');
    expect(p).toContain('blocks.5 (registration): used twice');
    expect(p).toContain("blocks.6 (match_play): can't share a template with timed_run");
    expect(p).toContain('needs exactly one scoring block (has 2)');
  });
  it('keeps organiser settings to real settings, the folder, format and review', () => {
    const t = good();
    at(t, 0).organiser = ['colour'];
    t.format = 'robot_match';
    t.reviewed_by = null;
    const p = checkTemplate(t, 'elsewhere');
    expect(p).toContain('reviewed_by: a published template needs reviewed_by');
    t.reviewed_by = 'someone';
    const q = checkTemplate(t, 'elsewhere');
    expect(q).toContain("id timed-run doesn't match its folder elsewhere");
    expect(q).toContain('format robot_match belongs to template robot-matches');
    expect(q).toContain("blocks.0 (registration): organiser setting colour isn't a setting");
  });
});
