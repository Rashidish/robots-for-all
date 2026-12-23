// Access and profile AP-b4b2a (migration 0405): when a foundation's agreement ends, a parent with only
// a phone number is asked by WhatsApp (no link, no nickname), on the same days as the emails; the
// emails skip them; counted per parent; service role only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const PARENT = '00000000-0000-4000-8000-000000000036';
const DPO = '00000000-0000-4000-8000-000000000037';
let t: TestDb;
let org = '';
let cls = '';
let learner = '';

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const endAgreement = async () => {
  await t.owner(
    `update public.foundation_licences set ends_on = current_date - 1,
                   starts_on = current_date - 400 where organisation_id = $1`,
    [org]
  );
  return one(t.service<{ n: number }>(`select public.foundation_agreements_end() as n`));
};
const age = (days: number) =>
  t.owner(
    `update public.foundation_exit_choices set asked_at = now() - make_interval(days => $1)`,
    [days]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [VERIFIER]: 'verifier@example.org',
    [PARENT]: 'parent@example.org',
    [DPO]: 'dpo@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(ROOT, `select public.grant_role($1, 'data_protection_officer')`, [DPO]);
  for (const u of [LEAD, PARENT]) await t.as(u, `select public.touch_adult()`);
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
  org = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
           null, 'NPO-987-654', true) as id`,
        [],
        { mfa: true }
      )
    )
  ).id;
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  await t.as(
    ROOT,
    `select public.record_foundation_licence($1, current_date - 30, 'v1.0', current_date - 30, null)`,
    [org]
  );
  const c1 = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_foundation_centre($1, null, 'Soweto Centre', 'Gauteng', 'township') as id`,
        [org],
        { mfa: true }
      )
    )
  ).id;
  cls = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.create_centre_class($1, 'Saturday robots', '3-4', 'en') as id`,
        [c1],
        { mfa: true }
      )
    )
  ).id;
  const { enrol_token } = await one(
    t.owner<{ enrol_token: string }>(`select enrol_token from public.classes where id = $1`, [cls])
  );
  learner = (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female') as id`,
        [enrol_token]
      )
    )
  ).id;
});

const PHONE_PARENT = '00000000-0000-4000-8000-000000000041';
const due = () =>
  t.service<{
    id: string;
    user_id: string;
    phone: string;
    foundation_name: string;
    reminder: boolean;
  }>(
    `select id, user_id, phone, foundation_name, reminder from public.foundation_exit_whatsapp_due()`
  );
const phoneOnly = async (email: string | null = null) => {
  await t.owner(`insert into auth.users (id, email, phone) values ($1, $2, '27821234567')`, [
    PHONE_PARENT,
    email
  ]);
  await t.as(PHONE_PARENT, `select public.touch_adult()`);
  await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
    learner,
    PHONE_PARENT
  ]);
};

describe('keep-or-delete on WhatsApp (AP-b4b2a)', () => {
  it('asks a phone-only parent at once, and leaves the email to the other parent', async () => {
    await phoneOnly('');
    expect(await due()).toEqual([]);
    await endAgreement();
    const rows = await due();
    expect(rows).toEqual([
      {
        id: expect.any(String),
        user_id: PHONE_PARENT,
        phone: '+27821234567',
        foundation_name: 'Ubuntu Robotics Trust',
        reminder: false
      }
    ]);
    expect(await t.service(`select email from public.foundation_exit_emails_due()`)).toEqual([
      { email: 'parent@example.org' }
    ]);
  });

  it('reminds at 30, 40 and 50 days, never more, and stops once answered', async () => {
    await phoneOnly();
    await endAgreement();
    const send = async () => {
      const [r] = await due();
      if (!r) throw new Error('nothing due');
      await t.service(`select public.foundation_exit_whatsapp_sent($1, $2)`, [r.id, r.user_id]);
      return r.reminder;
    };
    expect(await send()).toBe(false);
    expect(await due()).toEqual([]);
    for (const days of [30, 40, 50]) {
      await age(days - 1);
      expect(await due()).toEqual([]);
      await age(days);
      expect(await send()).toBe(true);
    }
    await age(59);
    expect(await due()).toEqual([]);
  });

  it('stops once a parent has answered', async () => {
    await phoneOnly();
    await endAgreement();
    expect((await due()).length).toBe(1);
    await t.as(PHONE_PARENT, `select public.answer_foundation_exit($1, 'keep')`, [learner]);
    expect(await due()).toEqual([]);
  });

  it('skips numbers that are not numbers', async () => {
    await phoneOnly();
    await t.owner(`update auth.users set phone = '12' where id = $1`, [PHONE_PARENT]);
    await endAgreement();
    expect(await due()).toEqual([]);
  });

  it('is for the service only', async () => {
    await phoneOnly();
    await expect(
      t.as(PHONE_PARENT, `select * from public.foundation_exit_whatsapp_due()`)
    ).rejects.toThrow(/permission denied/);
    await expect(
      t.as(PHONE_PARENT, `select * from public.foundation_exit_whatsapp`)
    ).rejects.toThrow(/permission denied/);
  });
});
