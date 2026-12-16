// Live help sessions, reminders (LS-7c2, migration 0242; spec FR-16): an inbox message to each
// parent of a learner in a class or school session about an hour before it starts, by WhatsApp
// too only for parents who switched live reminders on; the start time only, one per session.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const PARENT2 = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let cls: string;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [PARENT2]: 'parent2@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [TEACHER, PARENT, PARENT2, STRANGER])
    await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  for (const [p, name] of [
    [PARENT, 'Thandi R'],
    [PARENT, 'Sipho M'],
    [PARENT2, 'Lerato K']
  ] as const)
    await t.as(p, `select public.enrol_child($1, $2, 5, 'rocket', 'en', '1.1', 'female')`, [
      enrol_token,
      name
    ]);
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('live_sessions', $1)`, [
    'Coaches signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('live_sessions', true)`);
  await t.owner(
    `insert into public.module_org_settings (organisation_id, module, is_on, reason)
     values ($1, 'live_sessions', true, 'Pilot school for live help')`,
    [org]
  );
});

const schedule = (audience: string, starts: string) =>
  one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.live_schedule('Gears help', '{p1-gear-01}', 5, ${starts}, 45, 30, $1, $2, $3,
         true, true) as id`,
      [audience, audience === 'class' ? cls : null, audience === 'organisation' ? org : null]
    )
  );

interface Msg {
  user_id: string;
  kind: string;
  body: string;
  learner_id: string | null;
  channels: string[];
}
const messages = () =>
  t.owner<Msg>(
    `select m.user_id, m.kind::text, m.body, m.learner_id,
            coalesce(array(select d.channel::text from public.parent_deliveries d
                            where d.message_id = m.id), '{}') as channels
       from public.parent_messages m where m.kind::text = 'live' order by m.user_id`
  );

describe('live reminders (LS-7c2)', () => {
  it('each parent gets one inbox reminder an hour before, with the time only', async () => {
    const { id } = await schedule('class', `now() + interval '40 minutes'`);
    await schedule('class', `now() + interval '3 hours'`);
    const [{ n }] = (await t.service<{ n: number }>(
      `select public.live_queue_reminders() as n`
    )) as [{ n: number }];
    expect(n).toBe(2);
    const got = await messages();
    // One per parent, not one per child.
    expect(got.map((m) => m.user_id)).toEqual([PARENT, PARENT2]);
    for (const m of got) {
      expect(m.body).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
      expect(m.learner_id).toBeNull();
      expect(m.channels).toEqual([]);
    }
    // Run again: nothing new.
    await t.service(`select public.live_queue_reminders()`);
    expect(await messages()).toHaveLength(2);
    const sent = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.live_reminders_sent where session_id = $1`,
      [id]
    );
    expect(sent[0]?.n).toBe(2);
  });

  it('by WhatsApp only for parents who switched live reminders on', async () => {
    for (const p of [PARENT, PARENT2])
      await t.as(
        p,
        `select public.save_parent_settings('{whatsapp,email,inbox}', 6, false, '+27821234567', '1.0')`
      );
    await t.as(PARENT, `select public.save_live_reminders(true)`);
    expect(await t.as(PARENT, `select public.my_live_reminders() as on`)).toEqual([{ on: true }]);
    expect(await t.as(PARENT2, `select public.my_live_reminders() as on`)).toEqual([{ on: false }]);
    await expect(t.as(STRANGER, `select public.save_live_reminders(true)`)).rejects.toThrow(
      /parent or guardian/
    );
    await schedule('organisation', `now() + interval '20 minutes'`);
    await t.service(`select public.live_queue_reminders()`);
    const got = await messages();
    expect(got.find((m) => m.user_id === PARENT)?.channels).toEqual(['whatsapp']);
    expect(got.find((m) => m.user_id === PARENT2)?.channels).toEqual([]);
    // Still waiting after the session started (quiet hours): not sent; the inbox keeps it.
    await t.owner(
      `update public.parent_messages set created_at = now() - interval '2 hours'
        where kind::text = 'live'`
    );
    await t.service(`select public.live_queue_reminders()`);
    expect(
      await t.owner(
        `select d.status::text, d.error from public.parent_deliveries d
           join public.parent_messages m on m.id = d.message_id where m.kind::text = 'live'`
      )
    ).toEqual([{ status: 'skipped', error: 'late' }]);
    // A weekly question still goes by the parent's first channel.
    const q = await one(
      t.owner<{ id: string }>(
        `insert into public.parent_messages (user_id, kind, body) values ($1, 'notice', 'Hello there')
         returning id`,
        [PARENT2]
      )
    );
    const d = await t.owner<{ channel: string }>(
      `select channel::text from public.parent_deliveries where message_id = $1`,
      [q.id]
    );
    expect(d).toEqual([{ channel: 'whatsapp' }]);
  });

  it('no reminders for public, cancelled or switched-off sessions, and only the job sends them', async () => {
    // A public session (a verified coach's; set here directly).
    const pub = await schedule('class', `now() + interval '30 minutes'`);
    await t.owner(
      `update public.live_sessions set audience = 'public', class_id = null where id = $1`,
      [pub.id]
    );
    const { id } = await schedule('class', `now() + interval '30 minutes'`);
    await t.as(TEACHER, `select public.live_cancel($1)`, [id]);
    await t.service(`select public.live_queue_reminders()`);
    expect(await messages()).toHaveLength(0);
    await schedule('class', `now() + interval '30 minutes'`);
    await t.as(ROOT, `select public.set_legal_switch('live_sessions', false)`);
    await t.service(`select public.live_queue_reminders()`);
    expect(await messages()).toHaveLength(0);
    await expect(t.as(PARENT, `select public.live_queue_reminders()`)).rejects.toThrow(
      /permission denied/
    );
  });
});
