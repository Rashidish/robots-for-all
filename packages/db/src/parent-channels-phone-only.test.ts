// Access and profile AP-b4b2b (migration 0406): a parent who registered with only a phone number
// is offered their own number for WhatsApp, and can't choose email, which has nowhere to go.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const EMAIL_PARENT = '00000000-0000-4000-8000-000000000021';
const PHONE_PARENT = '00000000-0000-4000-8000-000000000031';
const NOTICE = '1.0';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
type Settings = {
  channels: string[];
  phone: string | null;
  has_email: boolean;
  account_phone: string | null;
};
const settings = async (who: string) =>
  (await one(t.as<{ s: Settings }>(who, `select public.my_parent_settings() as s`))).s;
const save = (who: string, channels: string[], phone: string | null = null) =>
  t.as(who, `select public.save_parent_settings($1::public.parent_channel[], 6, false, $2, $3)`, [
    `{${channels.join(',')}}`,
    phone,
    NOTICE
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [EMAIL_PARENT]: 'parent@example.org'
  });
  // Supabase keeps a phone-only adult's email as null or an empty string, the number without "+".
  await t.owner(`insert into auth.users (id, email, phone) values ($1, '', '27821234567')`, [
    PHONE_PARENT
  ]);
  for (const u of [TEACHER, EMAIL_PARENT, PHONE_PARENT])
    await t.as(u, `select public.touch_adult()`);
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
  for (const [who, nick] of [
    [EMAIL_PARENT, 'Bee'],
    [PHONE_PARENT, 'Zee']
  ] as const)
    await t.as(who, `select public.enrol_child($1, $2, 4, 'robot', 'en', $3, 'female')`, [
      enrol_token,
      nick,
      NOTICE
    ]);
});

describe('parent channels for a phone-only parent (AP-b4b2b)', () => {
  it('says whether the account has an email and offers its own number', async () => {
    expect(await settings(EMAIL_PARENT)).toMatchObject({ has_email: true, account_phone: null });
    expect(await settings(PHONE_PARENT)).toMatchObject({
      has_email: false,
      account_phone: '+27821234567',
      phone: null
    });
    await t.owner(`update auth.users set email = null, phone = '' where id = $1`, [PHONE_PARENT]);
    expect(await settings(PHONE_PARENT)).toMatchObject({ has_email: false, account_phone: null });
  });

  it('refuses email without an email address, and takes WhatsApp with the number', async () => {
    await expect(save(PHONE_PARENT, ['email'])).rejects.toThrow(/no email address/);
    await expect(save(PHONE_PARENT, ['whatsapp', 'email'], '+27821234567')).rejects.toThrow(
      /no email address/
    );
    await save(PHONE_PARENT, ['whatsapp'], '+27821234567');
    const s = await settings(PHONE_PARENT);
    expect(s.channels).toEqual(['whatsapp', 'inbox']);
    expect(s.phone).toBe('+27821234567');
    // A parent with an email still chooses it as before.
    await save(EMAIL_PARENT, ['email']);
    expect((await settings(EMAIL_PARENT)).channels).toEqual(['email', 'inbox']);
  });
});
