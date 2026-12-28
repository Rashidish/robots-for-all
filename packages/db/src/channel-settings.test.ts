// Parent engagement PE-e (migration 0065): channels on or off, monthly caps and budget, the
// warning level, the per-parent limit, quiet hours, the dashboard and the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const update = (channel: string | null, changes: Record<string, unknown>, who = OWNER) =>
  t.as(who, `select public.channel_settings_update($1, $2::jsonb)`, [
    channel,
    JSON.stringify(changes)
  ]);
type Config = { channels: string[]; quiet_from: number; quiet_to: number; per_parent_week: number };
const config = async () =>
  (await one(t.service<{ c: Config }>(`select public.notify_config() as c`))).c;
let week = 0;
const post = async () => {
  week++;
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.parent_messages (user_id, kind, learner_id, lesson_id, week, body)
       values ($1, 'question', $2, 'p1-crank-01', $3, 'What did the crank do?') returning id`,
      [PARENT, learner, `2027-W${String(week).padStart(2, '0')}`]
    )
  );
  return id;
};
const sendAll = async () => {
  const due = await t.service<{ id: string }>(`select id from public.notify_due(50)`);
  for (const d of due)
    await t.service(`select public.notify_result($1, true, $2, null)`, [d.id, `p.${d.id}`]);
  return due.length;
};

beforeEach(async () => {
  week = 0;
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Bee', 4, 'robot', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
  await t.as(PARENT, `select public.save_parent_settings('{email}', 6, false, null, '1.0')`);
});

describe('channel settings (PE-13, PE-17)', () => {
  it('every channel starts off; the owner switches one on with a cap, audited', async () => {
    expect(await config()).toEqual({
      channels: [],
      quiet_from: 19,
      quiet_to: 7,
      per_parent_week: 1
    });
    await update('email', { enabled: true, month_messages: 2 });
    expect((await config()).channels).toEqual(['email']);
    await update(null, { quiet_from: 20, per_parent_week: 2 });
    expect(await config()).toMatchObject({ quiet_from: 20, per_parent_week: 2 });
    const audit = await t.owner<{ action: string; target: string }>(
      `select action, target from public.audit_log where action like 'channels.%' order by id`
    );
    expect(audit).toEqual([
      { action: 'channels.settings', target: 'email' },
      { action: 'channels.settings', target: 'notify_settings' }
    ]);
  });

  it('only the owner reads or changes them; unknown settings and the inbox are refused', async () => {
    await expect(update('email', { enabled: true }, TEACHER)).rejects.toThrow(/only the owner/);
    await expect(t.as(TEACHER, `select public.channel_settings_read()`)).rejects.toThrow(
      /only the owner/
    );
    await expect(t.as(TEACHER, `select public.channel_dashboard(30)`)).rejects.toThrow(
      /only the owner/
    );
    await expect(t.as(OWNER, `select public.notify_config()`)).rejects.toThrow();
    await expect(update('email', { quiet_from: 3 })).rejects.toThrow(/unknown setting/);
    await expect(update('inbox', { enabled: true })).rejects.toThrow(/always on/);
    await expect(update(null, { per_parent_week: 3 })).rejects.toThrow();
  });

  it('a channel over its message cap or budget is left out; the warning is recorded once', async () => {
    await update('email', {
      enabled: true,
      month_messages: 10,
      cost_cents: 50,
      month_budget_cents: 100
    });
    await update(null, { per_parent_week: 2 });
    await post();
    expect(await sendAll()).toBe(1);
    // R0.50 of R1.00 spent: the warning (80%) is not passed yet.
    expect((await config()).channels).toEqual(['email']);
    await post();
    expect(await sendAll()).toBe(1);
    // R1.00 spent: no room for another message, and the warning is recorded once.
    expect((await config()).channels).toEqual([]);
    await config();
    const warnings = await t.owner(
      `select 1 from public.audit_log where action = 'channels.warning'`
    );
    expect(warnings).toHaveLength(1);
    const read = (
      await one(
        t.as<{
          r: {
            channels: { channel: string; sent: number; spend_cents: number; warned: boolean }[];
          };
        }>(OWNER, `select public.channel_settings_read() as r`)
      )
    ).r;
    expect(read.channels.find((c) => c.channel === 'email')).toMatchObject({
      sent: 2,
      spend_cents: 100,
      warned: true
    });
  });

  it('the per-parent limit keeps further messages that week in the inbox only', async () => {
    await update('email', { enabled: true, month_messages: 100 });
    await post();
    expect(await sendAll()).toBe(1);
    await post();
    expect(await sendAll()).toBe(0);
    const [d] = await t.owner<{ status: string; error: string }>(
      `select status, error from public.parent_deliveries order by queued_at desc limit 1`
    );
    expect(d).toEqual({ status: 'skipped', error: 'parent limit' });
  });

  it('a school past its month on a paid channel goes on to the next channel (MOD-g4bm)', async () => {
    await update(null, { per_parent_week: 2 });
    await update('whatsapp', { enabled: true, month_messages: 100 });
    await update('email', { enabled: true, month_messages: 100 });
    await t.as(
      PARENT,
      `select public.save_parent_settings('{whatsapp,email}', 6, false, '+27821234567', '1.0')`
    );
    const [org] = await t.owner<{ id: string }>(`select organisation_id as id from public.classes`);
    await t.as(
      ROOT,
      `select public.set_module_limit('parent_whatsapp.messages_org_month', 'organisation', null,
         $1, null, null, 1, 'One WhatsApp a month here')`,
      [org?.id]
    );
    await post();
    const first = await t.service<{ channel: string }>(`select channel from public.notify_due(50)`);
    expect(first.map((d) => d.channel)).toEqual(['whatsapp']);
    await sendAll();
    await post();
    const second = await t.service<{ channel: string }>(
      `select channel from public.notify_due(50)`
    );
    expect(second.map((d) => d.channel)).toEqual(['email']);
    const skipped = await t.owner<{ channel: string; error: string }>(
      `select channel::text, error from public.parent_deliveries where status = 'skipped'`
    );
    expect(skipped).toEqual([{ channel: 'whatsapp', error: 'organisation limit' }]);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_limit('parent_sms.messages_org_month', 'platform', null, null,
           null, null, 10000001, 'Above the ceiling')`
      )
    ).rejects.toThrow();
  });

  it('a channel past its rate this minute holds the rest queued, in order (MOD-g4bo)', async () => {
    await update(null, { per_parent_week: 2 });
    await update('email', { enabled: true, month_messages: 100 });
    await t.as(
      ROOT,
      `select public.set_module_limit('parent_email.messages_per_minute', 'platform', null, null,
         null, null, 1, 'One email a minute')`
    );
    const first = await post();
    const second = await post();
    const due = await t.service<{ message_id: string }>(
      `select message_id from public.notify_due(50)`
    );
    expect(due.map((d) => d.message_id)).toEqual([first]);
    await sendAll();
    // The minute's one is sent: the second waits, still queued and never skipped.
    expect(await t.service(`select id from public.notify_due(50)`)).toHaveLength(0);
    const held = await t.owner<{ status: string }>(
      `select d.status from public.parent_deliveries d where d.message_id = $1`,
      [second]
    );
    expect(held).toEqual([{ status: 'queued' }]);
    // A minute later it goes.
    await t.owner(
      `update public.parent_deliveries set sent_at = now() - interval '2 minutes'
        where sent_at is not null`
    );
    const later = await t.service<{ message_id: string }>(
      `select message_id from public.notify_due(50)`
    );
    expect(later.map((d) => d.message_id)).toEqual([second]);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_limit('parent_sms.messages_per_minute', 'organisation', null,
           null, null, null, 5, 'Not for one school')`
      )
    ).rejects.toThrow();
    await expect(
      t.as(
        ROOT,
        `select public.set_module_limit('parent_whatsapp.messages_per_minute', 'platform', null,
           null, null, null, 1001, 'Above the ceiling')`
      )
    ).rejects.toThrow();
  });

  it('the dashboard counts by day and channel, opt-outs and parents reached', async () => {
    await update('email', { enabled: true, month_messages: 100, cost_cents: 30 });
    await post();
    await sendAll();
    await t.as(PARENT, `select public.save_parent_settings('{inbox}', 6, false, null, '1.0')`);
    const dash = (
      await one(
        t.as<{ d: Record<string, unknown> }>(OWNER, `select public.channel_dashboard(30) as d`)
      )
    ).d;
    expect(dash['days']).toEqual([
      expect.objectContaining({
        channel: 'email',
        sent: 1,
        delivered: 0,
        failed: 0,
        spend_cents: 30
      })
    ]);
    expect(dash['opt_outs']).toEqual([expect.objectContaining({ channel: 'email', n: 1 })]);
    expect(dash).toMatchObject({ reached: 0, spend_cents: 30 });
    expect(JSON.stringify(dash)).not.toContain(PARENT);
  });
});
