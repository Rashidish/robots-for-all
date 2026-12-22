// Partners and funders register FR-b3a (migrations 0384 and 0385): a foundation or outside
// organiser's admin ticks to join the partners register, only while the partner_register_signups
// legal switch is on; the register gets organisation details only, as a card to check; unticking
// deletes the entry.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;

const register = async (kind: string, name: string, who = ADMIN) => {
  const rows = await t.as<{ id: string }>(
    who,
    `select public.register_organisation($1::public.organisation_kind, $2, 'Gauteng', $3, $4,
       true) as id`,
    [kind, name, kind === 'school' ? '500123456' : null, kind === 'school' ? null : 'NPO-123'],
    { mfa: true }
  );
  return rows[0]?.id as string;
};
const tick = (org: string, on: boolean, who = ADMIN) =>
  t.as(who, `select public.set_partner_register($1, $2, '0.1')`, [org, on]);
const entries = (org: string) =>
  t.owner<{ name: string; kind: string | null; regions: string[]; card: string }>(
    `select name, kind, regions, card from public.fr_organisations where workspace_id = $1`,
    [org]
  );
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('partner_register_signups', $1)`, [
    'Sign-up wording signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('partner_register_signups', true)`);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [OTHER]: 'other@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, OTHER]) await t.as(u, `select public.touch_adult()`);
  // Foundations and outside organisers sign up behind their own legal switches.
  for (const key of ['foundations', 'guest_teams']) {
    await t.as(ROOT, `select public.record_legal_signoff($1, 'Signed off in test.')`, [key]);
    await t.as(ROOT, `select public.set_legal_switch($1, true)`, [key]);
  }
});

describe('partners register sign-ups', () => {
  it('cannot be ticked while the legal switch is off; unticking always works', async () => {
    const org = await register('foundation', 'Ubuntu Robotics Trust');
    await expect(tick(org, true)).rejects.toThrow(/not open/);
    await tick(org, false);
    const state = await t.as<{ r: { open: boolean; on: boolean } }>(
      ADMIN,
      `select public.partner_register_state($1) r`,
      [org]
    );
    expect(state[0]?.r).toEqual({ open: false, on: false });
  });

  it('copies organisation details only, as a card to check, and deletes them on untick', async () => {
    await switchOn();
    const org = await register('foundation', 'Ubuntu Robotics Trust');
    await tick(org, true);
    await tick(org, true);
    expect(await entries(org)).toEqual([
      { name: 'Ubuntu Robotics Trust', kind: 'nonprofit', regions: ['GP'], card: 'to_check' }
    ]);
    // Nobody is copied as a named contact (FR-16a).
    const contacts = await t.owner<{ n: number }>(
      `select count(*)::int n from public.fr_contacts c
         join public.fr_organisations o on o.id = c.organisation_id where o.workspace_id = $1`,
      [org]
    );
    expect(contacts[0]?.n).toBe(0);
    const notes = await t.owner<{ note: string }>(
      `select a.note from public.fr_activities a
         join public.fr_organisations o on o.id = a.organisation_id where o.workspace_id = $1`,
      [org]
    );
    expect(notes[0]?.note).toMatch(/foundation/);
    const consent = await t.owner<{ wording: string; consented_by: string }>(
      `select wording, consented_by from public.partner_register_consents where organisation_id = $1`,
      [org]
    );
    expect(consent[0]).toEqual({ wording: '0.1', consented_by: ADMIN });

    await tick(org, false);
    expect(await entries(org)).toEqual([]);
  });

  it('is for outside organisers too, and only their admin chooses', async () => {
    await switchOn();
    const org = await register('organiser', 'Gauteng Robotics League');
    await expect(tick(org, true, OTHER)).rejects.toThrow(/admin/);
    await expect(t.as(OTHER, `select public.partner_register_state($1)`, [org])).rejects.toThrow(
      /admin/
    );
    await tick(org, true);
    expect((await entries(org))[0]).toMatchObject({ kind: null, card: 'to_check' });
  });

  it('is not for schools or clubs', async () => {
    await switchOn();
    const school = await register('school', 'Sizwe Primary');
    await expect(tick(school, true)).rejects.toThrow(/admin/);
  });

  it('goes from the register when the workspace is deleted', async () => {
    await switchOn();
    const org = await register('foundation', 'Ubuntu Robotics Trust');
    await tick(org, true);
    await t.owner(`delete from public.organisations where id = $1`, [org]);
    const left = await t.owner<{ n: number }>(
      `select count(*)::int n from public.fr_organisations where name = 'Ubuntu Robotics Trust'`
    );
    expect(left[0]?.n).toBe(0);
  });

  it('is never readable directly', async () => {
    await expect(t.as(ADMIN, `select * from public.partner_register_consents`)).rejects.toThrow();
  });
});
