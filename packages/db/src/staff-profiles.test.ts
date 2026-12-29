// Staff kit SK-1 (migration 0570, private; docs/specs/staff-kit.md §1, §2): staff profiles behind
// the Hello pages, kept by owners with the existing Back-office roles, every change audited; a
// signed-out read of one page gives only what it needs; visits counted as totals only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { RESERVED_SLUGS } from '../../settings/src/staff';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const DPO = '00000000-0000-4000-8000-000000000003';
const EDITOR = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

const save = (
  who: string,
  {
    id = null as string | null,
    first = 'Rashid',
    surname = 'Ishmail',
    role = 'Founder',
    email = 'info@robotsforall.org.za',
    phone = null as string | null,
    slug = 'rashid',
    contract = '2026-12-01' as string | null
  } = {},
  opts?: { mfa?: boolean }
) =>
  t
    .as<{ id: string }>(
      who,
      `select public.save_staff_profile($1, $2, $3, $4, $5, $6, $7, $8::date) as id`,
      [id, first, surname, role, email, phone, slug, contract],
      opts
    )
    .then((r) => r[0]?.id as string);
const audit = (action: string) =>
  t
    .owner<{ n: string }>(`select count(*) as n from public.audit_log where action = $1`, [action])
    .then((r) => Number(r[0]?.n));

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [DPO]: 'dpo@example.org',
    [EDITOR]: 'editor@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'data_protection_officer')`, [DPO]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('staff profiles (SK-1)', () => {
  it('an owner adds a profile; the page address and consent are kept; it is audited', async () => {
    const id = await save(OWNER, { phone: '+27821234567' });
    const [row] = await t.as<Record<string, unknown>>(
      DPO,
      `select slug, work_phone, status, contract_signed_on::text as c
         from public.staff_profiles_for_back_office()`
    );
    expect(row).toEqual({
      slug: 'rashid',
      work_phone: '+27821234567',
      status: 'active',
      c: '2026-12-01'
    });
    expect(await audit('staff.page_create')).toBe(1);
    await save(OWNER, { id, role: 'Founder and CEO' });
    expect(await audit('staff.page_edit')).toBe(1);
  });

  it('uses the existing roles only: other roles and sessions without MFA are refused', async () => {
    await expect(save(EDITOR)).rejects.toThrow(/only an owner/);
    await expect(save(DPO)).rejects.toThrow(/only an owner/);
    await expect(save(OWNER, {}, { mfa: false })).rejects.toThrow(/only an owner/);
    await expect(
      t.as(EDITOR, `select * from public.staff_profiles_for_back_office()`)
    ).rejects.toThrow(/only an owner or the data protection officer/);
    const roles = await t.owner<{ n: string }>(
      `select count(*) as n from pg_enum e join pg_type ty on ty.oid = e.enumtypid
        where ty.typname = 'admin_role' and e.enumlabel ilike '%staff%'`
    );
    expect(Number(roles[0]?.n)).toBe(0);
  });

  it('needs consent: the contract date, never in the future', async () => {
    await expect(save(OWNER, { contract: null })).rejects.toThrow(/employment contract/);
    await expect(save(OWNER, { contract: '2999-01-01' })).rejects.toThrow(/employment contract/);
  });

  it('checks phones (E.164) and addresses (reserved, taken, format), and never changes one', async () => {
    await expect(save(OWNER, { phone: '082 123 4567' })).rejects.toThrow();
    for (const slug of ['lessons', 'code', 'admin', 'junior', 'nuggets', 'welcome', 'brand'])
      await expect(save(OWNER, { slug })).rejects.toThrow(/part of the site/);
    await expect(save(OWNER, { slug: 'Rashid 2' })).rejects.toThrow(/lowercase/);
    const id = await save(OWNER);
    await expect(save(OWNER, { first: 'Other' })).rejects.toThrow(/taken/);
    await expect(save(OWNER, { id, slug: 'rash' })).rejects.toThrow(/never changes/);
  });

  it('keeps the same reserved list as the public site', async () => {
    const rows = await t.owner<{ slug: string }>(
      `select slug from public.staff_reserved_slugs order by slug`
    );
    expect(rows.map((r) => r.slug)).toEqual([...RESERVED_SLUGS].sort());
  });

  it('signed out, one page gives only what it needs; a leaver gives only the first name', async () => {
    const id = await save(OWNER, { phone: '+27821234567' });
    expect(await t.anon(`select * from public.staff_page('rashid')`)).toEqual([
      {
        first_name: 'Rashid',
        surname: 'Ishmail',
        role: 'Founder',
        work_email: 'info@robotsforall.org.za',
        work_phone: '+27821234567',
        status: 'active'
      }
    ]);
    await expect(t.anon(`select * from public.staff_profiles`)).rejects.toThrow();
    await t.as(OWNER, `select public.set_staff_status($1, 'left')`, [id]);
    expect(await audit('staff.page_left')).toBe(1);
    expect(await t.anon(`select * from public.staff_page('rashid')`)).toEqual([
      {
        first_name: 'Rashid',
        surname: null,
        role: null,
        work_email: null,
        work_phone: null,
        status: 'left'
      }
    ]);
  });

  it('makes the public staff file for the site, with no phone for a leaver', async () => {
    const id = await save(OWNER, { phone: '+27821234567' });
    const one = async () =>
      (
        await t.as<{ f: { pages: Record<string, unknown>[] } }>(
          OWNER,
          `select public.staff_pages_for_site() as f`
        )
      )[0]?.f;
    const file = readFileSync(
      join(import.meta.dirname, '../../../content/site/staff.json'),
      'utf8'
    );
    expect(Object.keys((await one())?.pages[0] ?? {}).sort()).toEqual(
      Object.keys((JSON.parse(file) as { pages: object[] }).pages[0] ?? {}).sort()
    );
    await t.as(OWNER, `select public.set_staff_status($1, 'left')`, [id]);
    expect((await one())?.pages[0]).toMatchObject({ status: 'left', work_phone: null });
  });

  it('counts visits as totals only, signed out', async () => {
    await save(OWNER);
    for (let i = 0; i < 3; i++)
      expect(await t.anon(`select public.count_staff_page_view('rashid') as ok`)).toEqual([
        { ok: true }
      ]);
    expect(await t.anon(`select public.count_staff_page_view('nobody') as ok`)).toEqual([
      { ok: false }
    ]);
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_name = 'staff_page_views' order by 1`
    );
    expect(cols.map((c) => c.column_name)).toEqual(['day', 'staff_id', 'views']);
    expect(
      await t.as(
        OWNER,
        `select slug, total::int, last_30_days::int from public.staff_page_view_totals()`
      )
    ).toEqual([{ slug: 'rashid', total: 3, last_30_days: 3 }]);
  });
});
