// Funders register FR-b3 (FR-16, FR-16a; migrations 0385 and 0386): a foundation that signs up may
// tick to join the partners register (organisation details only, no named contact) and, while the
// mailing list switch is on, the STEM Brief. Behind `partner_register_signups`; untick removes it.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const OTHER = '00000000-0000-4000-8000-000000000032';
const FUND = '00000000-0000-4000-8000-000000000021';
let t: TestDb;

const signOff = async (key: string) => {
  await t.as(ROOT, `select public.record_legal_signoff($1, $2)`, [key, 'Signed off in test.']);
  await t.as(ROOT, `select public.set_legal_switch($1, true)`, [key]);
};
const register = async (name: string) => {
  const [r] = await t.as<{ id: string }>(
    LEAD,
    `select public.register_organisation('foundation', $1, 'Gauteng', null, 'NPO-1', true) as id`,
    [name]
  );
  return r?.id ?? '';
};
const tick = (org: string, on: boolean, mailing: boolean, user = LEAD) =>
  t.as(user, `select public.set_partner_register($1, $2, $3)`, [org, on, mailing]);
type Entry = {
  id: string;
  name: string;
  kind: string;
  regions: string[];
  card: string;
  from_signup: boolean;
  send_newsletter: boolean;
};
const entries = (org: string) =>
  t.owner<Entry>(
    `select id, name, kind, regions, card, from_signup, send_newsletter
       from public.fr_organisations where platform_org = $1`,
    [org]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [OTHER]: 'other@example.org',
    [FUND]: 'fund@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  for (const u of [LEAD, OTHER]) await t.as(u, `select public.touch_adult()`);
  await signOff('foundations');
});

describe('partners register from sign-ups (FR-b3)', () => {
  it('waits for the legal switch, and only the admin ticks', async () => {
    const org = await register('Ubuntu Robotics Trust');
    const [mine] = await t.as<{ m: { open: boolean; on: boolean } }>(
      LEAD,
      `select public.partner_register_mine($1) m`,
      [org]
    );
    expect(mine?.m).toMatchObject({ open: false, on: false });
    await expect(tick(org, true, false)).rejects.toThrow(/not open yet/);
    await signOff('partner_register_signups');
    await expect(tick(org, true, false, OTHER)).rejects.toThrow(/only the organisation's admin/);
    const [none] = await t.as<{ m: unknown }>(OTHER, `select public.partner_register_mine($1) m`, [
      org
    ]);
    expect(none?.m).toBeNull();
  });

  it('adds organisation details only, and unticking deletes the entry', async () => {
    await signOff('partner_register_signups');
    const org = await register('Ubuntu Robotics Trust');
    await tick(org, true, true);
    const [e] = await entries(org);
    expect(e).toMatchObject({
      name: 'Ubuntu Robotics Trust',
      kind: 'foundation_trust',
      regions: ['GP'],
      card: 'kept',
      from_signup: true,
      // The mailing tick counts only while the mailing list switch is on.
      send_newsletter: false
    });
    const contacts = await t.owner(`select 1 from public.fr_contacts where organisation_id = $1`, [
      e?.id
    ]);
    expect(contacts).toHaveLength(0);

    await signOff('partners_mailing_register');
    await tick(org, true, true);
    expect((await entries(org))[0]?.send_newsletter).toBe(true);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'organisation.partner_register%'`
    );
    expect(audit.map((a) => a.action)).toContain('organisation.partner_register_on');

    await tick(org, false, false);
    expect(await entries(org)).toHaveLength(0);
    const left = await t.owner(`select 1 from public.fr_organisations where id = $1`, [e?.id]);
    expect(left).toHaveLength(0);
  });

  it('links a card we already had, and unticking keeps our own research', async () => {
    await signOff('partner_register_signups');
    const [card] = await t.as<{ id: string }>(
      FUND,
      `select public.fr_add_card('Ubuntu Robotics Trust', null, 'Found', 'https://news.example.org/a') id`
    );
    const org = await register('Ubuntu Robotics Trust');
    await tick(org, true, false);
    const [e] = await entries(org);
    expect(e?.id).toBe(card?.id);
    expect(e?.from_signup).toBe(false);
    await tick(org, false, false);
    const [still] = await t.owner<{ platform_org: string | null }>(
      `select platform_org from public.fr_organisations where id = $1`,
      [card?.id]
    );
    expect(still?.platform_org).toBeNull();
  });

  it('is only for foundations and event organisers', async () => {
    await signOff('partner_register_signups');
    const [school] = await t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('club', 'Hope Robotics Club', 'Gauteng', null, null, true) as id`
    );
    await expect(tick(school?.id ?? '', true, false)).rejects.toThrow(/foundations and event/);
  });
});
