// Foundation page "Talk to us" (migration 0315): anyone may send an enquiry while the
// partner_enquiries legal switch is on; only owners read and close them; limits keep floods out.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
let t: TestDb;

const send = (contact = 'grants@example.org', org = 'Hope Foundation') =>
  t.anon(
    `select public.submit_partner_enquiry($1, 'Lindiwe', $2, 'GP', 12, 'Six centres', '1.0')`,
    [org, contact]
  );

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [TEACHER]: 'teacher@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('partner_enquiries', $1)`, [
    'Enquiry notice signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('partner_enquiries', true)`);
};

describe('partner enquiries', () => {
  it('are refused while the legal switch is off', async () => {
    await expect(send()).rejects.toThrow(/not open/);
  });

  it('are kept for owners only, and closed with an audit entry', async () => {
    await switchOn();
    await send();
    await expect(t.anon(`select * from public.partner_enquiries`)).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.partner_enquiries_view()`)).rejects.toThrow(
      /owner/
    );
    const rows = await t.as<{ id: string; organisation: string; handled_at: string | null }>(
      ROOT,
      `select id, organisation, handled_at from public.partner_enquiries_view()`
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.organisation).toBe('Hope Foundation');
    await t.as(ROOT, `select public.set_partner_enquiry_handled($1, true)`, [rows[0]?.id]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'enquiries.%'`
    );
    expect(audit.map((a) => a.action)).toEqual(['enquiries.handled']);
  });

  it('keeps out a flood from one contact and bad values', async () => {
    await switchOn();
    for (let i = 0; i < 3; i++) await send('Grants@Example.org ');
    await expect(send('grants@example.org')).rejects.toThrow(/too many/);
    await expect(send('x@y.z', 'H')).rejects.toThrow();
  });

  it('settings start with no address and emails off; only an owner sets them', async () => {
    const view = () =>
      t.as<{ email: string | null; email_on: boolean }>(
        ROOT,
        `select email, email_on from public.partner_enquiry_settings_view()`
      );
    expect(await view()).toEqual([{ email: null, email_on: false }]);
    await expect(
      t.as(TEACHER, `select public.set_partner_enquiry_settings('a@b.co', false)`)
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.set_partner_enquiry_settings('', true)`)
    ).rejects.toThrow(/address/);
    await expect(
      t.as(ROOT, `select public.set_partner_enquiry_settings('not an email', false)`)
    ).rejects.toThrow();
    await t.as(ROOT, `select public.set_partner_enquiry_settings(' Partners@Example.org ', true)`);
    expect(await view()).toEqual([{ email: 'partners@example.org', email_on: true }]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'enquiries.settings'`
    );
    expect(audit).toHaveLength(1);
  });

  it('emails only enquiries sent after emailing went on, each once (FP-2)', async () => {
    await switchOn();
    await send('before@example.org', 'Early Trust');
    const due = () =>
      t.service<{ id: string; email: string; organisation: string }>(
        `select id, email, organisation from public.partner_enquiry_mail_due()`
      );
    expect(await due()).toEqual([]);
    await expect(t.as(ROOT, `select * from public.partner_enquiry_mail_due()`)).rejects.toThrow();
    await t.as(ROOT, `select public.set_partner_enquiry_settings('partners@example.org', true)`);
    expect(await due()).toEqual([]);
    await send('after@example.org', 'Hope Foundation');
    const rows = await due();
    expect(rows.map((r) => [r.email, r.organisation])).toEqual([
      ['partners@example.org', 'Hope Foundation']
    ]);
    await t.service(`select public.partner_enquiry_mailed($1)`, [rows[0]?.id]);
    expect(await due()).toEqual([]);
    await send('later@example.org', 'Kind Fund');
    await t.as(ROOT, `select public.set_partner_enquiry_settings('partners@example.org', false)`);
    expect(await due()).toEqual([]);
  });
});
