// Inventory counts (IN-c4, migration 0244): kits held and organisations keeping an inventory,
// counted per month into impact and foundation reports; never an item on its own.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
let t: TestDb;
let ORG: string;

async function item(row: Record<string, unknown>) {
  await t.owner(
    `insert into public.inventory_items (organisation_id, kind, part, name, quantity, condition, source)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      ORG,
      row['kind'] ?? 'kit',
      row['part'] ?? null,
      row['name'] ?? 'Sakha kit',
      row['quantity'] ?? 1,
      row['condition'] ?? 'good',
      row['source'] ?? null
    ]
  );
}

interface Cell {
  day: string;
  measure: string;
  kind: string | null;
  province: string | null;
  user_type: string | null;
  organisation_id: string | null;
  value: string;
}
const cells = () =>
  t.owner<Cell>(
    `select to_char(day, 'YYYY-MM-DD') as day, measure, kind, province, user_type,
            organisation_id, value::text
       from public.stats_daily where measure like 'inventory_%'
      order by measure, kind nulls first`
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [TEACHER]: 'teacher@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(TEACHER, `select public.touch_adult()`);
  const [row] = await t.as<{ id: string }>(
    TEACHER,
    `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
  );
  if (!row) throw new Error('no organisation');
  ORG = row.id;
});

describe('inventory counts (IN-c4)', () => {
  it('counts kits by source, not broken ones or loose parts, and organisations with an inventory', async () => {
    const now = new Date();
    const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
    await item({ quantity: 4, source: 'sponsored' });
    await item({ quantity: 2, source: 'sponsored' });
    await item({ quantity: 3 });
    await item({ quantity: 5, condition: 'broken', source: 'sponsored' });
    await item({ kind: 'part', part: 'wooden-skewer', name: null, quantity: 40 });
    await t.service(`select public.build_inventory_stats()`);
    const school = { day: month, province: 'Limpopo', organisation_id: ORG };
    expect(await cells()).toEqual([
      { ...school, measure: 'inventory_kits', kind: null, user_type: 'school', value: '3' },
      { ...school, measure: 'inventory_kits', kind: 'sponsored', user_type: 'school', value: '6' },
      {
        ...school,
        measure: 'inventory_organisations',
        kind: 'school',
        user_type: null,
        value: '1'
      }
    ]);
    // Built again: the month is replaced, not added to.
    await t.service(`select public.build_inventory_stats()`);
    expect((await cells()).map((c) => c.value)).toEqual(['3', '6', '1']);
  });

  it('runs with the other measures and is in foundation reports', async () => {
    await item({ quantity: 1 });
    await t.service(`select public.build_stats()`);
    expect((await cells()).length).toBe(2);
    const [list] = await t.owner<{ m: string[] }>(
      `select public.foundation_report_measures() as m`
    );
    expect(list?.m).toContain('inventory_kits');
    for (const role of ['anon', 'authenticated']) {
      await t.db.exec(`set role ${role}`);
      await expect(t.db.query('select public.build_inventory_stats()')).rejects.toThrow();
      await t.db.exec('reset role');
    }
  });
});
