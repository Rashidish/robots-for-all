// Pilot interest page (PI-1 to PI-5, migration 0428): anyone may send the form while the
// pilot_interest legal switch is on; only owners read, mark contacted and delete; a honeypot and
// limits keep floods out; entries go 12 months after the last contact; counts go into stats.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
let t: TestDb;

interface Send {
  email?: string;
  name?: string;
  province?: string;
  country?: string | null;
  website?: string;
  area?: unknown;
}
const send = ({
  email = 'thandi@example.org',
  name = 'Thandi',
  province = 'KZN',
  country = null,
  website = '',
  area
}: Send = {}) =>
  t.anon(
    `select q.* from (select set_config('request.headers', $1, true)) h,
       lateral (select public.submit_pilot_interest($2, 'Sizwe Primary', 'Deputy principal', $3,
         'school', 'both', $4, $5, '1.0', $6)) q`,
    [
      JSON.stringify(area === undefined ? {} : { 'x-rfa-area': JSON.stringify(area) }),
      name,
      email,
      province,
      country,
      website
    ]
  );

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('pilot_interest', $1)`, [
    'Pilot consent tick signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('pilot_interest', true)`);
};
const count = async () =>
  Number((await t.owner<{ n: string }>(`select count(*) as n from public.pilot_interest`))[0]?.n);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [TEACHER]: 'teacher@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

describe('pilot interest', () => {
  it('is refused while the legal switch is off', async () => {
    await expect(send()).rejects.toThrow(/not open/);
  });

  it('is kept for owners only, contacted and deleted with an audit entry', async () => {
    await switchOn();
    await send({ email: ' Thandi@Example.org ' });
    await expect(t.anon(`select * from public.pilot_interest`)).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.pilot_interest_view()`)).rejects.toThrow(
      /owner/
    );
    const rows = await t.as<{ id: string; email: string; country: string | null }>(
      ROOT,
      `select id, email, country from public.pilot_interest_view()`
    );
    expect(rows).toEqual([{ id: rows[0]?.id, email: 'thandi@example.org', country: null }]);
    await t.as(ROOT, `select public.set_pilot_interest_contacted($1)`, [rows[0]?.id]);
    await expect(
      t.as(TEACHER, `select public.delete_pilot_interest($1)`, [rows[0]?.id])
    ).rejects.toThrow(/owner/);
    await t.as(ROOT, `select public.delete_pilot_interest($1)`, [rows[0]?.id]);
    expect(await count()).toBe(0);
    const audit = await t.owner<{ action: string; before: unknown; after: unknown }>(
      `select action, before, after from public.audit_log where action like 'pilot.%'
        order by id`
    );
    expect(audit).toEqual([
      { action: 'pilot.contacted', before: null, after: null },
      // GE-10 (migration 0483): Mark contacted moves a new entry to contacted.
      { action: 'pilot.stage', before: { stage: 'new' }, after: { stage: 'contacted' } },
      { action: 'pilot.deleted', before: null, after: null }
    ]);
  });

  it('needs a country from outside South Africa, and only then', async () => {
    await switchOn();
    await expect(send({ province: 'outside' })).rejects.toThrow();
    await send({ province: 'outside', country: 'Kenya' });
    await send({ email: 'b@example.org', province: 'GP', country: 'Ignored' });
    const rows = await t.owner<{ province: string; country: string | null }>(
      `select province, country from public.pilot_interest order by province`
    );
    expect(rows).toEqual([
      { province: 'GP', country: null },
      { province: 'outside', country: 'Kenya' }
    ]);
  });

  it('thanks a filled honeypot and keeps nothing', async () => {
    await switchOn();
    await send({ website: 'http://spam.example' });
    expect(await count()).toBe(0);
  });

  it('keeps out a flood from one email, one area and bad values', async () => {
    await switchOn();
    for (let i = 0; i < 3; i++) await send();
    await expect(send()).rejects.toThrow(/too many/);
    const area = { country: 'ZA', region: 'Gauteng', city: 'Soweto' };
    for (let i = 0; i < 10; i++) await send({ email: `p${i}@example.org`, area });
    await expect(send({ email: 'p10@example.org', area })).rejects.toThrow(/area/);
    await send({ email: 'p10@example.org', area: { ...area, city: 'Pretoria' } });
    await expect(send({ email: 'x@y.z', name: 'H' })).rejects.toThrow();
    await expect(send({ email: 'not an email' })).rejects.toThrow();
    // Nothing about the area is kept with an entry.
    const columns = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'pilot_interest'`
    );
    expect(columns.map((c) => c.column_name)).not.toContain('area');
  });

  it('forgets entries 12 months after the last contact, and counts them', async () => {
    await switchOn();
    await send();
    await send({ email: 'old@example.org', province: 'WC' });
    await t.owner(
      `update public.pilot_interest set last_contact_at = now() - interval '13 months'
        where email = 'old@example.org'`
    );
    const stats = await t.service<{ n: number }>(`select public.build_stats() as n`);
    expect(stats[0]?.n).toBeGreaterThan(0);
    const cells = await t.owner<{ kind: string; item: string; province: string; value: number }>(
      `select kind, item, province, value::int as value from public.stats_daily
        where measure = 'pilot_interest' order by province`
    );
    expect(cells).toEqual([
      { kind: 'school', item: 'both', province: 'KwaZulu-Natal', value: 1 },
      { kind: 'school', item: 'both', province: 'Western Cape', value: 1 }
    ]);
    const gone = await t.service<{ n: number }>(`select public.forget_old_pilot_interest() as n`);
    expect(gone[0]?.n).toBe(1);
    expect(await count()).toBe(1);
  });
});
