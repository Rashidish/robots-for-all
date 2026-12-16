// Boards in use (electronics lab EL-k2a, migration 0219): counted per month into impact reporting,
// never a board on its own.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
let t: TestDb;
let ORG: string;

const hash = (n: number) => n.toString(16).padStart(64, '0');

async function board(n: number, row: Partial<Record<string, unknown>>, lastSeen: string) {
  await t.owner(
    `insert into public.boards (board_hash, model, organisation_id, org_kind, province, grade_band,
       age_band, individual, first_seen, last_seen)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $9::date)`,
    [
      hash(n),
      row['model'] ?? 'microbit',
      row['organisation_id'] ?? null,
      row['org_kind'] ?? null,
      row['province'] ?? null,
      row['grade_band'] ?? null,
      row['age_band'] ?? null,
      row['individual'] ?? false,
      lastSeen
    ]
  );
}

interface Cell {
  day: string;
  item: string | null;
  kind: string;
  province: string | null;
  age_band: string | null;
  user_type: string;
  organisation_id: string | null;
  value: string;
}
const cells = () =>
  t.owner<Cell>(
    `select to_char(day, 'YYYY-MM-DD') as day, item, kind, province, age_band, user_type,
            organisation_id, value::text
       from public.stats_daily where measure = 'boards_in_use'
      order by day, kind, user_type`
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

describe('boards in use (EL-k2a)', () => {
  it('counts each board once a month, by model, grade band, province, age band and kind', async () => {
    const thisMonth = new Date();
    const month = `${thisMonth.getUTCFullYear()}-${String(thisMonth.getUTCMonth() + 1).padStart(2, '0')}-01`;
    const school = {
      model: 'microbit',
      organisation_id: ORG as string,
      org_kind: 'school',
      province: 'Limpopo',
      grade_band: '3-4',
      age_band: '8-9'
    };
    await board(1, school, month);
    await board(2, school, month);
    await board(
      3,
      { model: 'esp32', individual: true, province: 'Gauteng', age_band: '35-49' },
      month
    );
    // Seen again the same month: still one board.
    await t.owner(`update public.boards set last_seen = last_seen`);
    await t.service(`select public.build_board_stats()`);
    expect(await cells()).toEqual([
      {
        day: month,
        item: null,
        kind: 'esp',
        province: 'Gauteng',
        age_band: '35-49',
        user_type: 'individual',
        organisation_id: null,
        value: '1'
      },
      {
        day: month,
        item: '3-4',
        kind: 'microbit',
        province: 'Limpopo',
        age_band: '8-9',
        user_type: 'school',
        organisation_id: ORG,
        value: '2'
      }
    ]);
    // Built again: the month is replaced, not added to.
    await t.service(`select public.build_board_stats()`);
    expect((await cells()).map((c) => c.value)).toEqual(['1', '2']);
  });

  it('runs with the other measures, is in foundation reports, and no app role reads the months', async () => {
    await t.service(`select public.build_stats()`);
    const [list] = await t.owner<{ m: string[] }>(
      `select public.foundation_report_measures() as m`
    );
    expect(list?.m).toContain('boards_in_use');
    for (const role of ['anon', 'authenticated']) {
      await t.db.exec(`set role ${role}`);
      await expect(t.db.query('select * from public.board_months')).rejects.toThrow();
      await t.db.exec('reset role');
    }
  });
});
