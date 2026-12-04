// Parent engagement PE-c (migration 0063): queueing a parent's message on their first channel,
// falling back to the next (PE-12), provider statuses, button replies and STOP. Service role only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NUMBER = '+27821234567';
let t: TestDb;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const choose = (channels: string[], nick = false) =>
  t.as(
    PARENT,
    `select public.save_parent_settings($1::public.parent_channel[], 6, $2, $3, '1.0')`,
    [
      `{${channels.join(',')}}`,
      nick,
      channels.some((c) => c === 'whatsapp' || c === 'sms') ? NUMBER : null
    ]
  );
const post = async (body = 'What did the crank do?', at = '2027-01-16T08:00:00Z') =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.parent_messages (user_id, kind, learner_id, lesson_id, body, created_at)
         values ($1, 'question', $2, 'p1-crank-01', $3, $4::timestamptz) returning id`,
        [PARENT, learner, body, at]
      )
    )
  ).id;
type Due = {
  id: string;
  message_id: string;
  channel: string;
  phone: string | null;
  email: string | null;
  body: string;
  nickname: string | null;
};
const due = () => t.service<Due>(`select * from public.notify_due(50)`);
const next = () => one(due());
const deliveries = () =>
  t.owner<{ channel: string; status: string; attempts: number }>(
    `select channel, status, attempts from public.parent_deliveries order by queued_at, channel`
  );
const result = (id: string, ok: boolean, final = false, provider: string | null = null) =>
  t.service(`select public.notify_result($1, $2, $3, $4, $5)`, [
    id,
    ok,
    provider,
    ok ? null : 'http 500',
    final
  ]);

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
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
});

describe('sending a parent message (PE-8 to PE-12)', () => {
  it('queues on the first chosen channel; the inbox alone queues nothing', async () => {
    await post('Inbox only?');
    expect(await deliveries()).toEqual([]);
    await choose(['email', 'whatsapp']);
    await post();
    const [d] = await due();
    expect(d).toMatchObject({
      channel: 'email',
      email: 'parent@example.org',
      phone: null,
      body: 'What did the crank do?',
      nickname: null
    });
  });

  it('gives the number for WhatsApp, and the nickname only when allowed', async () => {
    await choose(['whatsapp'], true);
    await post();
    expect((await due())[0]).toMatchObject({
      channel: 'whatsapp',
      phone: NUMBER,
      email: null,
      nickname: 'Bee'
    });
  });

  it('tries again once, then falls back to the next channel, then the inbox', async () => {
    await choose(['whatsapp', 'sms']);
    await post();
    let d = await next();
    await result(d.id, false);
    expect(await deliveries()).toEqual([{ channel: 'whatsapp', status: 'queued', attempts: 1 }]);
    await result(d.id, false);
    d = await next();
    expect(d.channel).toBe('sms');
    // A channel with no provider set up fails for good at once.
    await result(d.id, false, true);
    expect(await due()).toEqual([]);
    expect((await deliveries()).map((x) => `${x.channel} ${x.status}`)).toEqual([
      'whatsapp failed',
      'sms failed'
    ]);
  });

  it('sends once, then follows the provider’s statuses; a later failure falls back', async () => {
    await choose(['whatsapp', 'email']);
    await post();
    const d = await next();
    await result(d.id, true, false, 'wamid.1');
    await result(d.id, true, false, 'wamid.2'); // a retried job changes nothing
    expect(await due()).toEqual([]);
    await t.service(`select public.notify_status('wamid.1', 'delivered')`);
    await t.service(`select public.notify_status('wamid.1', 'read')`);
    expect((await deliveries())[0]).toMatchObject({ status: 'read', attempts: 1 });
    // A week later (the per-parent limit counts the last seven days, migration 0065).
    await t.owner(`update public.parent_deliveries set sent_at = sent_at - interval '8 days'`);
    await choose(['sms', 'email']);
    const m2 = await post('Which way did the gear turn?', '2027-01-23T08:00:00Z');
    const d2 = await next();
    await result(d2.id, true, false, 'sms.9');
    await t.service(`select public.notify_status('sms.9', 'failed', 'undeliverable')`);
    expect((await due()).map((x) => [x.message_id, x.channel])).toEqual([[m2, 'email']]);
  });

  it('skips a channel the parent dropped before it was sent', async () => {
    await choose(['whatsapp', 'email']);
    await post();
    await choose(['email']);
    expect((await due()).map((x) => x.channel)).toEqual(['email']);
  });

  it('counts a button reply only from the parent’s own number, on the latest question', async () => {
    await choose(['whatsapp']);
    const q1 = await post();
    const reply = (id: string, phone: string, r: string) =>
      t.service<{ ok: boolean }>(`select public.notify_reply($1, $2, $3) as ok`, [id, phone, r]);
    expect((await one(reply(q1, '+27829999999', 'did_it'))).ok).toBe(false);
    expect((await one(reply(q1, NUMBER, 'did_it'))).ok).toBe(true);
    await post('Which way did the gear turn?', '2027-01-23T08:00:00Z');
    expect((await one(reply(q1, NUMBER, 'help'))).ok).toBe(false);
    const [row] = await t.owner<{ reply: string }>(
      `select reply from public.parent_messages where id = $1`,
      [q1]
    );
    expect(row?.reply).toBe('did_it');
  });

  it('STOP drops the channel at once, records it and skips what is queued', async () => {
    await choose(['whatsapp', 'email']);
    await post();
    const [r] = await t.service<{ n: number }>(`select public.notify_stop($1, 'whatsapp') as n`, [
      NUMBER
    ]);
    expect(r?.n).toBe(1);
    const s = (
      await one(
        t.as<{
          s: {
            channels: string[];
            phone: string | null;
            consents: Record<string, { given: boolean }>;
          };
        }>(PARENT, `select public.my_parent_settings() as s`)
      )
    ).s;
    expect(s.channels).toEqual(['email', 'inbox']);
    expect(s.phone).toBeNull();
    expect(s.consents.whatsapp?.given).toBe(false);
    expect((await due()).map((x) => x.channel)).toEqual(['email']);
  });

  it('only the service role sends; parents and others cannot', async () => {
    await expect(t.as(PARENT, `select * from public.notify_due(5)`)).rejects.toThrow();
    await expect(t.anon(`select public.notify_stop('+27821234567', 'sms')`)).rejects.toThrow();
    await expect(t.as(PARENT, `select * from public.parent_deliveries`)).rejects.toThrow();
  });
});
