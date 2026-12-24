// EMAIL-b (parent engagement PE-10, migration 0450): the weekly question's buttons and the
// unsubscribe as links in the email, answered through the notify service. Service role only.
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

const reply = (id: string, r: string) =>
  t.service<{ ok: boolean }>(`select public.notify_reply_email($1, $2) as ok`, [id, r]);
const stop = (id: string) =>
  t.service<{ n: number }>(`select public.notify_stop_email($1) as n`, [id]);
const settings = async () =>
  (
    await one(
      t.as<{ s: { channels: string[]; consents: Record<string, { given: boolean }> } }>(
        PARENT,
        `select public.my_parent_settings() as s`
      )
    )
  ).s;

describe('a parent’s email (PE-10)', () => {
  it('a button counts only once the question went by email, and only on the latest one', async () => {
    await choose(['email']);
    const q1 = await post();
    expect((await one(reply(q1, 'did_it'))).ok).toBe(false); // still queued
    await result((await next()).id, true, false, '2.0.0 queued');
    expect((await one(reply(q1, 'did_it'))).ok).toBe(true);
    await t.owner(`update public.parent_deliveries set sent_at = sent_at - interval '8 days'`);
    const q2 = await post('Which way did the gear turn?', '2027-01-23T08:00:00Z');
    await result((await next()).id, true);
    expect((await one(reply(q1, 'help'))).ok).toBe(false); // an older question
    expect((await one(reply(q2, 'help'))).ok).toBe(true);
    const rows = await t.owner<{ reply: string }>(
      `select reply from public.parent_messages order by created_at`
    );
    expect(rows.map((r) => r.reply)).toEqual(['did_it', 'help']);
  });

  it('a question that went by WhatsApp can’t be answered by an email link', async () => {
    await choose(['whatsapp']);
    const q = await post();
    await result((await next()).id, true, false, 'wamid.1');
    expect((await one(reply(q, 'did_it'))).ok).toBe(false);
    expect((await one(stop(q))).n).toBe(0);
  });

  it('unsubscribe drops email at once, records it and moves what is queued on', async () => {
    await choose(['email', 'whatsapp']);
    const q = await post();
    await result((await next()).id, true);
    await t.owner(`update public.parent_deliveries set sent_at = sent_at - interval '8 days'`);
    await post('Which way did the gear turn?', '2027-01-23T08:00:00Z');
    expect((await next()).channel).toBe('email');
    expect((await one(stop(q))).n).toBe(1);
    const s = await settings();
    expect(s.channels).toEqual(['whatsapp', 'inbox']);
    expect(s.consents.email?.given).toBe(false);
    expect((await due()).map((x) => x.channel)).toEqual(['whatsapp']);
    expect((await one(stop(q))).n).toBe(0); // a second tap changes nothing
  });

  it('only the service role answers', async () => {
    await choose(['email']);
    const q = await post();
    await expect(
      t.as(PARENT, `select public.notify_reply_email($1, 'did_it')`, [q])
    ).rejects.toThrow();
    await expect(t.anon(`select public.notify_stop_email($1)`, [q])).rejects.toThrow();
  });
});
