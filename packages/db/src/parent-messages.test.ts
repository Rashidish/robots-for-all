// Parent engagement PE-b (migration 0062): the parent's channels, consent per channel, and the
// in-app inbox with the three reply buttons.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OTHER = '00000000-0000-4000-8000-000000000022';
const NOTICE = '1.0';
let t: TestDb;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
type Settings = {
  is_parent: boolean;
  saved: boolean;
  channels: string[];
  send_day: number;
  show_nickname: boolean;
  phone: string | null;
  consents: Record<string, { given: boolean; notice: string }>;
};
const settings = async (who = PARENT) =>
  (await one(t.as<{ s: Settings }>(who, `select public.my_parent_settings() as s`))).s;
const save = (
  channels: string[],
  phone: string | null = null,
  who = PARENT,
  day = 6,
  nick = false
) =>
  t.as(who, `select public.save_parent_settings($1::public.parent_channel[], $2, $3, $4, $5)`, [
    `{${channels.join(',')}}`,
    day,
    nick,
    phone,
    NOTICE
  ]);
const inbox = (who = PARENT) =>
  t.as<{
    id: string;
    nickname: string | null;
    body: string;
    reply: string | null;
    can_reply: boolean;
    can_tell_teacher: boolean;
    teacher_told: boolean;
  }>(who, `select * from public.my_parent_messages()`);
const question = async (body: string, at: string) =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.parent_messages (user_id, kind, learner_id, lesson_id, week, body, created_at)
         values ($1, 'question', $2, 'p1-crank-01', public.home_week($4::timestamptz), $3,
           $4::timestamptz) returning id`,
        [PARENT, learner, body, at]
      )
    )
  ).id;

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OTHER]: 'other@example.org'
  });
  for (const u of [TEACHER, PARENT, OTHER]) await t.as(u, `select public.touch_adult()`);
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
      `select public.enrol_child($1, 'Bee', 4, 'robot', 'en', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  ));
});

describe('parent channels (PE-11)', () => {
  it('starts with the in-app inbox only', async () => {
    expect(await settings()).toMatchObject({
      is_parent: true,
      saved: false,
      channels: ['inbox'],
      send_day: 6,
      phone: null,
      consents: {}
    });
    expect((await settings(OTHER)).is_parent).toBe(false);
  });

  it('records consent per channel when chosen and when dropped', async () => {
    await save(['whatsapp', 'email'], '+27821234567');
    let s = await settings();
    expect(s.channels).toEqual(['whatsapp', 'email', 'inbox']);
    expect(s.phone).toBe('+27821234567');
    expect(s.consents).toMatchObject({
      whatsapp: { given: true, notice: NOTICE },
      email: { given: true }
    });
    // Dropping WhatsApp records the opt-out and forgets the number.
    await save(['email', 'inbox'], '+27821234567');
    s = await settings();
    expect(s.channels).toEqual(['email', 'inbox']);
    expect(s.phone).toBeNull();
    expect(s.consents.whatsapp?.given).toBe(false);
    const rows = await t.owner<{ channel: string; given: boolean }>(
      `select channel, given from public.parent_channel_consents order by id`
    );
    expect(rows.map((r) => `${r.channel} ${r.given}`)).toEqual([
      'whatsapp true',
      'email true',
      'whatsapp false'
    ]);
  });

  it('needs a number for WhatsApp or SMS, each channel once, and a parent', async () => {
    await expect(save(['sms'])).rejects.toThrow(/phone number/);
    await expect(save(['sms'], '0821234567')).rejects.toThrow(/phone number/);
    await expect(save(['email', 'email'])).rejects.toThrow(/each channel once/);
    await expect(save(['email'], null, OTHER)).rejects.toThrow(/only a parent/);
  });

  it('is private to the parent', async () => {
    await save(['sms'], '+27821234567');
    await expect(t.as(PARENT, `select * from public.parent_settings`)).rejects.toThrow();
    await expect(t.as(TEACHER, `select * from public.parent_messages`)).rejects.toThrow();
    await expect(t.anon(`select public.my_parent_settings()`)).rejects.toThrow();
    expect((await settings(TEACHER)).phone).toBeNull();
  });
});

describe('the in-app inbox (PE-7)', () => {
  it('shows the question with the nickname; one reply, changeable until the next question', async () => {
    const q1 = await question('What did the crank do?', '2027-01-16T08:00:00Z');
    let [m] = await inbox();
    expect(m).toMatchObject({ nickname: 'Bee', body: 'What did the crank do?', can_reply: true });
    await t.as(PARENT, `select public.reply_parent_message($1, 'not_yet')`, [q1]);
    await t.as(PARENT, `select public.reply_parent_message($1, 'did_it')`, [q1]);
    [m] = await inbox();
    expect(m?.reply).toBe('did_it');
    await question('Which way did the gear turn?', '2027-01-23T08:00:00Z');
    await expect(
      t.as(PARENT, `select public.reply_parent_message($1, 'help')`, [q1])
    ).rejects.toThrow(/newer question/);
    expect((await inbox()).map((x) => x.can_reply)).toEqual([true, false]);
    // Nobody else can reply to it, or see it.
    const [latest] = await inbox();
    await expect(
      t.as(OTHER, `select public.reply_parent_message($1, 'did_it')`, [latest?.id])
    ).rejects.toThrow(/no such question/);
    expect(await inbox(OTHER)).toEqual([]);
  });

  it('Help can tell the child’s teacher, once, with one tap', async () => {
    const q = await question('What did the crank do?', '2027-01-16T08:00:00Z');
    await expect(t.as(PARENT, `select public.tell_teacher_help($1)`, [q])).rejects.toThrow(
      /tap Help first/
    );
    await t.as(PARENT, `select public.reply_parent_message($1, 'help')`, [q]);
    expect((await inbox())[0]?.can_tell_teacher).toBe(true);
    await t.as(PARENT, `select public.tell_teacher_help($1)`, [q]);
    expect((await inbox())[0]).toMatchObject({ teacher_told: true, can_tell_teacher: false });
    // Changing the reply away from Help clears it.
    await t.as(PARENT, `select public.reply_parent_message($1, 'did_it')`, [q]);
    expect((await inbox())[0]?.teacher_told).toBe(false);
  });
});
