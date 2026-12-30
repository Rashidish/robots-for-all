// Resilience and security RS-g3b1 (migration 0401): critical alerts on WhatsApp to owners who
// verified their own phone number: the code, who is texted and when, and who may do what.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const SECOND = '00000000-0000-4000-8000-000000000002';
const EDITOR = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const DAY = '2026-12-23T08:00:00Z';
const plus = (iso: string, minutes: number) =>
  new Date(Date.parse(iso) + minutes * 60000).toISOString();

type Code = { user_id: string; phone: string; code: string };
type Text = { alert_id: number; kind: string; about: string; phones: string[] };
const codes = (at = DAY) =>
  t.service<Code>(`select * from public.telemetry_alert_phone_codes_due($1::timestamptz)`, [at]);
const texts = (at: string) =>
  t.service<Text>(`select * from public.telemetry_alert_texts_due($1::timestamptz)`, [at]);
const texted = (id: number, kind: string, at: string) =>
  t.service(`select public.telemetry_alert_texted($1, $2, $3::timestamptz)`, [id, kind, at]);
const read = (value: number, at: string) =>
  t.service(`select public.record_reading('supabase.connections', $1, $2::timestamptz)`, [
    value,
    at
  ]);
const setPhone = (user: string, phone: string, at = DAY) =>
  t.as(user, `select public.set_telemetry_alert_phone($1, $2::timestamptz)`, [phone, at]);
const verify = async (user: string, code: string, at = DAY) =>
  (
    await t.as<{ ok: boolean }>(
      user,
      `select public.verify_telemetry_alert_phone($1, $2::timestamptz) as ok`,
      [code, at]
    )
  )[0]?.ok;
const mine = async (user: string, at = DAY) =>
  (
    await t.as<{ phone: string; verified: boolean; code_pending: boolean; code_sent: boolean }>(
      user,
      `select * from public.telemetry_alert_phone_mine($1::timestamptz)`,
      [at]
    )
  )[0];

/** Gives an owner a verified phone. */
const verified = async (user: string, phone: string) => {
  await setPhone(user, phone);
  const c = (await codes()).find((x) => x.user_id === user);
  await t.service(`select public.telemetry_alert_phone_code_sent($1)`, [user]);
  expect(await verify(user, c?.code ?? '')).toBe(true);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [SECOND]: 'second@example.org',
    [EDITOR]: 'ed@example.org'
  });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'owner'), ($2, 'owner'),
    ($3, 'content_editor')`,
    [ROOT, SECOND, EDITOR]
  );
  await t.as(
    ROOT,
    `select public.set_telemetry_watermark('supabase.connections', 100, 80, 100, 'From the plan page')`
  );
});

describe('an owner’s phone for alerts', () => {
  it('takes a South African number, sends a code once and verifies it', async () => {
    await setPhone(ROOT, '082 123-4567');
    const [c] = await codes();
    expect(c).toMatchObject({ user_id: ROOT, phone: '+27821234567' });
    expect(c?.code).toMatch(/^[0-9]{6}$/);
    expect(await mine(ROOT)).toEqual({
      phone: '+27••••••567',
      verified: false,
      code_pending: true,
      code_sent: false,
      by_sms: false
    });
    await t.service(`select public.telemetry_alert_phone_code_sent($1)`, [ROOT]);
    expect(await codes()).toHaveLength(0);
    // Only the hash is kept once sent.
    const [row] = await t.owner<{ code_to_send: string | null }>(
      `select code_to_send from public.telemetry_alert_phones`
    );
    expect(row?.code_to_send).toBeNull();
    expect(await verify(ROOT, '000000' === c?.code ? '111111' : '000000')).toBe(false);
    expect(await verify(ROOT, c?.code ?? '')).toBe(true);
    expect(await mine(ROOT)).toMatchObject({ verified: true, code_pending: false });
    const audit = await t.owner<{ action: string; after: { phone: string; verified: boolean } }>(
      `select action, after from public.audit_log where action = 'telemetry.phone' order by id`
    );
    expect(audit.map((a) => a.after)).toEqual([
      { phone: '+27••••••567', verified: false, by_sms: false },
      { phone: '+27••••••567', verified: true }
    ]);
    expect(JSON.stringify(audit)).not.toContain('1234567');
  });

  it('refuses a bad number, a second code within a minute, an expired code and a sixth try', async () => {
    await expect(setPhone(ROOT, '12345')).rejects.toThrow(/phone number/);
    await setPhone(ROOT, '+27 82 123 4567');
    await expect(setPhone(ROOT, '+27 82 123 4567', plus(DAY, 0.5))).rejects.toThrow(/minute/);
    const [c] = await codes();
    await expect(verify(ROOT, c?.code ?? '', plus(DAY, 16))).rejects.toThrow(/expired/);
    await setPhone(ROOT, '+27 82 123 4567', plus(DAY, 2));
    const [d] = await codes(plus(DAY, 2));
    const wrong = d?.code === '999999' ? '999998' : '999999';
    for (let i = 0; i < 5; i++) expect(await verify(ROOT, wrong, plus(DAY, 3))).toBe(false);
    await expect(verify(ROOT, d?.code ?? '', plus(DAY, 3))).rejects.toThrow(/expired/);
  });

  it('is for owners with MFA only, and each sees only their own', async () => {
    await expect(setPhone(EDITOR, '0821234567')).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.set_telemetry_alert_phone('0821234567')`, [], { mfa: false })
    ).rejects.toThrow(/owner/);
    await setPhone(ROOT, '0821234567');
    expect(await mine(SECOND)).toBeUndefined();
    await expect(t.as(ROOT, `select * from public.telemetry_alert_phones`)).rejects.toThrow();
    await expect(
      t.as(ROOT, `select * from public.telemetry_alert_phone_codes_due()`)
    ).rejects.toThrow();
    await expect(t.as(ROOT, `select * from public.telemetry_alert_texts_due()`)).rejects.toThrow();
    await expect(t.anon(`select public.clear_telemetry_alert_phone()`)).rejects.toThrow();
  });

  it('is removed on request, when no longer an owner, or never verified within a day', async () => {
    await verified(ROOT, '0821234567');
    await t.as(ROOT, `select public.clear_telemetry_alert_phone()`);
    expect(await mine(ROOT)).toBeUndefined();
    await verified(SECOND, '0831234567');
    await t.owner(`delete from public.admin_roles where user_id = $1`, [SECOND]);
    await codes();
    await setPhone(ROOT, '0821234567');
    await codes(plus(DAY, 60 * 25));
    const left = await t.owner(`select user_id from public.telemetry_alert_phones`);
    expect(left).toHaveLength(0);
  });
});

describe('critical alerts texted', () => {
  it('texts a critical alert once to verified first contacts, never a warning', async () => {
    await verified(ROOT, '0821234567');
    await setPhone(SECOND, '0831234567'); // not verified: gets nothing
    await read(85, DAY);
    expect(await texts(DAY)).toHaveLength(0);
    await read(120, plus(DAY, 5));
    const [x] = await texts(plus(DAY, 5));
    expect(x).toMatchObject({ kind: 'opened', phones: ['+27821234567'] });
    await texted(x?.alert_id ?? 0, 'opened', plus(DAY, 5));
    expect(await texts(plus(DAY, 6))).toHaveLength(0);
  });

  it('texts the second contacts after 30 minutes unacknowledged, not once acknowledged', async () => {
    await verified(ROOT, '0821234567');
    await verified(SECOND, '0831234567');
    await t.as(ROOT, `select public.set_telemetry_alert_contact($1, 1::smallint)`, [ROOT]);
    await t.as(ROOT, `select public.set_telemetry_alert_contact($1, 2::smallint)`, [SECOND]);
    await read(120, DAY);
    const [x] = await texts(DAY);
    expect(x?.phones).toEqual(['+27821234567']);
    await texted(x?.alert_id ?? 0, 'opened', DAY);
    expect(await texts(plus(DAY, 29))).toHaveLength(0);
    const [esc] = await texts(plus(DAY, 31));
    expect(esc).toMatchObject({ kind: 'escalated', phones: ['+27831234567'] });
    await texted(esc?.alert_id ?? 0, 'escalated', plus(DAY, 31));
    expect(await texts(plus(DAY, 90))).toHaveLength(0);

    await read(10, plus(DAY, 100));
    await read(130, plus(DAY, 110));
    const [again] = await texts(plus(DAY, 110));
    await texted(again?.alert_id ?? 0, 'opened', plus(DAY, 110));
    await t.as(ROOT, `select public.acknowledge_telemetry_alert($1)`, [again?.alert_id]);
    expect(await texts(plus(DAY, 150))).toHaveLength(0);
  });

  it('lists nothing while nobody has a verified phone', async () => {
    await read(120, DAY);
    expect(await texts(plus(DAY, 45))).toHaveLength(0);
  });
});

describe('SMS for owners without WhatsApp (RS-g3b2, migration 0574)', () => {
  it('sends the code and the critical alert by SMS to a phone that chose it', async () => {
    await t.as(
      ROOT,
      `select public.set_telemetry_alert_phone('0821234567', $1::timestamptz, true)`,
      [DAY]
    );
    const [c] = await t.service<{ by_sms: boolean; code: string }>(
      `select * from public.telemetry_alert_phone_codes_due($1::timestamptz)`,
      [DAY]
    );
    expect(c?.by_sms).toBe(true);
    await t.service(`select public.telemetry_alert_phone_code_sent($1)`, [ROOT]);
    expect(await verify(ROOT, c?.code ?? '')).toBe(true);
    expect((await mine(ROOT)) as unknown).toMatchObject({ verified: true, by_sms: true });
    await verified(SECOND, '0831234567');

    await read(120, DAY);
    const [x] = await texts(DAY);
    expect(x).toMatchObject({ phones: ['+27831234567'], sms_phones: ['+27821234567'] });

    // Back to WhatsApp: a new code, and the channel follows.
    await setPhone(ROOT, '0821234567', plus(DAY, 2));
    expect((await mine(ROOT, plus(DAY, 2))) as unknown).toMatchObject({ by_sms: false });
  });
});
