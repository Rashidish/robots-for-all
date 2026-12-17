// Guides GD-12 (migration 0269): guides opened, finished and skipped, counted anonymously per
// tool, guide, step and month; the back office sees counts of 10 or more only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000031';
const TEACHER = '00000000-0000-4000-8000-000000000032';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({ [EDITOR]: 'editor@example.org', [TEACHER]: 'teacher@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'content_editor')`, [
    EDITOR
  ]);
});

const ev = (guide: string, step: number, event: string, extra: Record<string, unknown> = {}) => ({
  tool: 'lab',
  guide,
  step,
  event,
  ...extra
});

const send = async (events: unknown[]) =>
  (
    await t.anon<{ n: number }>(`select public.count_guide_events($1::jsonb) as n`, [
      JSON.stringify(events)
    ])
  )[0]?.n;

const many = async (n: number, e: unknown) => {
  for (let i = 0; i < n; i += 20) await send(Array.from({ length: Math.min(20, n - i) }, () => e));
};

interface Row {
  tool: string;
  guide: string;
  step: number | null;
  opened: string | null;
  completed: string | null;
  skipped: string | null;
  min_group: number;
}
const list = () =>
  t.as<Row>(
    EDITOR,
    `select tool, guide, step, opened::text, completed::text, skipped::text, min_group
       from public.guide_count_list()`
  );

describe('guide counts (GD-12)', () => {
  it('counts events signed out into monthly cells, skipping bad ones', async () => {
    const thisMonth = new Date().toISOString().slice(0, 7);
    const kept = await send([
      ev('add-part', 1, 'opened'),
      ev('add-part', 1, 'opened', { month: thisMonth }),
      ev('add-part', 4, 'completed'),
      ev('add-part', 2, 'skipped', { month: '1999-01' }),
      ev('add-part', 1, 'clicked'),
      ev('Bad Id', 1, 'opened'),
      ev('add-part', 9, 'opened'),
      ev('add-part', 1, 'opened', { tool: 'Lab!' })
    ]);
    expect(kept).toBe(4);
    const rows = await t.owner<{ month: string; step: number; event: string; n: string }>(
      `select to_char(month, 'YYYY-MM') as month, step, event, n::text from public.guide_counts
        order by step, event`
    );
    expect(rows).toEqual([
      { month: thisMonth, step: 1, event: 'opened', n: '2' },
      { month: thisMonth, step: 2, event: 'skipped', n: '1' },
      { month: thisMonth, step: 4, event: 'completed', n: '1' }
    ]);
  });

  it('keeps no person: no account, device or time in the table, and nobody reads it', async () => {
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'guide_counts' order by ordinal_position`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'month',
      'tool',
      'guide',
      'step',
      'event',
      'n'
    ]);
    await send([ev('add-part', 1, 'opened')]);
    await expect(t.anon(`select * from public.guide_counts`)).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.guide_counts`)).rejects.toThrow();
  });

  it('refuses more than 20 at a time', async () => {
    await expect(
      send(Array.from({ length: 21 }, () => ev('add-part', 1, 'opened')))
    ).rejects.toThrow(/at most 20/);
  });

  it('counts nothing while the counts sub-switch is off', async () => {
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('guides.counts', 'platform', false, 'Counts paused for testing')`
    );
    expect(await send([ev('add-part', 1, 'opened')])).toBe(0);
    expect(await t.owner(`select * from public.guide_counts`)).toEqual([]);
  });

  it('shows the back office counts of 10 or more only, totals per guide first', async () => {
    await many(12, ev('add-part', 1, 'opened'));
    await many(10, ev('add-part', 3, 'completed'));
    await many(2, ev('add-part', 2, 'skipped'));
    await many(3, ev('wire', 1, 'opened'));
    const rows = await list();
    expect(rows).toEqual([
      {
        tool: 'lab',
        guide: 'add-part',
        step: null,
        opened: '12',
        completed: '10',
        skipped: null,
        min_group: 10
      },
      {
        tool: 'lab',
        guide: 'add-part',
        step: 1,
        opened: '12',
        completed: '0',
        skipped: '0',
        min_group: 10
      },
      {
        tool: 'lab',
        guide: 'add-part',
        step: 2,
        opened: '0',
        completed: '0',
        skipped: null,
        min_group: 10
      },
      {
        tool: 'lab',
        guide: 'add-part',
        step: 3,
        opened: '0',
        completed: '10',
        skipped: '0',
        min_group: 10
      },
      {
        tool: 'lab',
        guide: 'wire',
        step: null,
        opened: null,
        completed: '0',
        skipped: '0',
        min_group: 10
      },
      {
        tool: 'lab',
        guide: 'wire',
        step: 1,
        opened: null,
        completed: '0',
        skipped: '0',
        min_group: 10
      }
    ]);
  });

  it('only back-office roles with MFA read the counts', async () => {
    await expect(t.as(TEACHER, `select * from public.guide_count_list()`)).rejects.toThrow(
      /content editors/
    );
    await expect(
      t.as(EDITOR, `select * from public.guide_count_list()`, [], { mfa: false })
    ).rejects.toThrow(/content editors/);
    await expect(t.anon(`select * from public.guide_count_list()`)).rejects.toThrow();
  });
});
