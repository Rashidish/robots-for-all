// Impact reporting IR-8d2 (migration 0349): place, device, use and board counts into stats_daily
// every night, by country (Kind) and South African province, for the report builder and the
// public page.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
let t: TestDb;
const thisMonth = () => `${new Date().toISOString().slice(0, 7)}-01`;

const stats = () =>
  t.owner<Record<string, unknown>>(
    `select measure, item, kind, province, user_type, value::int as value
       from public.stats_daily
      where measure in ('active_users_place', 'devices_active', 'tool_uses', 'board_flashes',
                        'hardware_share')
      order by measure, item nulls first, kind, province nulls first, user_type`
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  const m = thisMonth();
  await t.owner(
    `insert into public.place_counts (month, measure, user_type, country, region, city, value)
     values ($1, 'active_users_place', 'learner', 'ZA', 'Gauteng', 'Johannesburg', 12),
            ($1, 'active_users_place', 'learner', 'ZA', 'Gauteng', 'Pretoria', 3),
            ($1, 'active_users_place', 'learner', 'ZA', 'Gautang', null, 2),
            ($1, 'active_users_place', 'adult', 'NA', 'Khomas', 'Windhoek', 4),
            ('2020-01-01', 'active_users_place', 'adult', 'ZA', 'Gauteng', null, 99)`,
    [m]
  );
  await t.owner(
    `insert into public.use_counts (day, measure, item, signed_in, country, region, value)
     values ($1, 'devices_active', null, false, 'ZA', 'Limpopo', 20),
            (current_date, 'tool_uses', 'ai_lab', true, 'ZA', 'Limpopo', 5),
            (current_date, 'learning_actions', 'board_flash', false, 'ZA', 'Limpopo', 7),
            (current_date, 'learning_actions', 'program_run', false, 'ZA', 'Limpopo', 30),
            (current_date, 'learning_actions', 'mission_finished', false, 'ZA', 'Limpopo', 3)`,
    [m]
  );
  await t.owner(
    `insert into public.board_counts (month, measure, controller, country, region, value)
     values ($1, 'board_flashes', 'microbit-v2', 'ZA', 'Western Cape', 11)`,
    [m]
  );
});

describe('place and use stats (IR-8d2)', () => {
  it('rolls this month into stats_daily by country and province, and can run again', async () => {
    await t.service(`select public.build_place_use_stats()`);
    await t.service(`select public.build_stats()`);
    expect(await stats()).toEqual([
      {
        measure: 'active_users_place',
        item: null,
        kind: 'na',
        province: null,
        user_type: 'adult',
        value: 4
      },
      // A misspelt region is no province.
      {
        measure: 'active_users_place',
        item: null,
        kind: 'za',
        province: null,
        user_type: 'learner',
        value: 2
      },
      {
        measure: 'active_users_place',
        item: null,
        kind: 'za',
        province: 'Gauteng',
        user_type: 'learner',
        value: 15
      },
      {
        measure: 'board_flashes',
        item: 'microbit-v2',
        kind: 'za',
        province: 'Western Cape',
        user_type: null,
        value: 11
      },
      {
        measure: 'devices_active',
        item: null,
        kind: 'za',
        province: 'Limpopo',
        user_type: 'anonymous',
        value: 20
      },
      {
        measure: 'hardware_share',
        item: 'board',
        kind: 'za',
        province: 'Limpopo',
        user_type: 'anonymous',
        value: 7
      },
      {
        measure: 'hardware_share',
        item: 'simulator',
        kind: 'za',
        province: 'Limpopo',
        user_type: 'anonymous',
        value: 30
      },
      {
        measure: 'tool_uses',
        item: 'ai-lab',
        kind: 'za',
        province: 'Limpopo',
        user_type: 'account',
        value: 5
      }
    ]);
  });

  it('is not callable by anyone but the nightly job', async () => {
    await expect(t.anon(`select public.build_place_use_stats()`)).rejects.toThrow();
    await expect(t.as(ROOT, `select public.build_place_use_stats()`)).rejects.toThrow();
  });
});
