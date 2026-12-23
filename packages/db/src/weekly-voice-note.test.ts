// Voice VO-d2c (migration 0399): what notify may send when a parent taps *Listen* on the weekly
// question on WhatsApp: its words and language, only to the parent's own WhatsApp number, only
// for a weekly question, and only while voice for parents is on for the platform and the school.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NUMBER = '+27821234567';
let t: TestDb;
let org: string;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const choose = (channels: string[]) =>
  t.as(
    PARENT,
    `select public.save_parent_settings($1::public.parent_channel[], 6, false, $2, '1.0')`,
    [
      `{${channels.join(',')}}`,
      channels.some((c) => c === 'whatsapp' || c === 'sms') ? NUMBER : null
    ]
  );
const post = async (kind = 'question', body = 'What did the crank do?', language = 'en') =>
  (
    await one(
      t.owner<{ id: string }>(
        `insert into public.parent_messages (user_id, kind, learner_id, lesson_id, body, language)
         values ($1, $2::public.parent_message_kind, $3, 'p1-crank-01', $4, $5) returning id`,
        [PARENT, kind, learner, body, language]
      )
    )
  ).id;
const note = (message: string, phone = NUMBER) =>
  one(
    t.service<{ r: Record<string, unknown> | null }>(
      `select public.notify_voice_note($1, $2) as r`,
      [message, phone]
    )
  ).then((x) => x.r);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  ));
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

describe('the weekly question as a voice note on WhatsApp (VO-d2c)', () => {
  it('gives the question’s words and language to the parent’s own WhatsApp number', async () => {
    await choose(['whatsapp', 'inbox']);
    const id = await post('question', 'Ngabe i-crank yenzeni?', 'zu');
    expect(await note(id)).toEqual({
      voice: true,
      body: 'Ngabe i-crank yenzeni?',
      language: 'zu'
    });
  });

  it('nothing for another number, another kind of message or a parent off WhatsApp', async () => {
    await choose(['whatsapp', 'inbox']);
    expect(await note(await post(), '+27829999999')).toBeNull();
    expect(await note(await post('badge', 'Bee earned a badge'))).toBeNull();
    const id = await post();
    await choose(['sms', 'inbox']);
    expect(await note(id)).toBeNull();
  });

  it('no voice while voice for parents is off for the platform or the school', async () => {
    await choose(['whatsapp', 'inbox']);
    const id = await post();
    await t.as(
      ROOT,
      `select public.set_module_sub('voice.home', 'organisation', null, $1, null, null, false, $2)`,
      [org, 'Testing the module']
    );
    expect(await note(id)).toEqual({ voice: false });
    await t.as(
      ROOT,
      `select public.set_module_sub('voice.home', 'organisation', null, $1, null, null, true, $2)`,
      [org, 'Testing the module']
    );
    expect(await note(id)).toMatchObject({ voice: true });
    await t.as(
      ROOT,
      `select public.set_module_sub('voice.home', 'platform', null, null, null, null, false, $1)`,
      ['Testing the module']
    );
    expect(await note(id)).toEqual({ voice: false });
  });

  it('only the service may ask', async () => {
    await choose(['whatsapp', 'inbox']);
    const id = await post();
    await expect(
      t.as(PARENT, `select public.notify_voice_note($1, $2)`, [id, NUMBER])
    ).rejects.toThrow(/permission denied/);
  });
});
