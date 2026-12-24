// Live help sessions, raised hands and Q&A (LS-3a, migration 0237; spec FR-12, FR-22): only
// admitted learners ask; the coach sees questions, the group only those shown and never who asked;
// contact details and other apps are held back for the back office; rate limits.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const COACH = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let cls: string;
let org: string;
let thandi: string;
let sipho: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  params: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [COACH]: 'coach@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [TEACHER, COACH, PARENT, STRANGER]) await t.as(u, `select public.touch_adult()`);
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
  const enrol = async (name: string) =>
    (
      await one(
        t.as<{ id: string }>(
          PARENT,
          `select public.enrol_child($1, $2, 5, 'rocket', 'en', '1.1', 'female') as id`,
          [enrol_token, name]
        )
      )
    ).id;
  thandi = await enrol('Thandi R');
  sipho = await enrol('Sipho M');
});

const switchOn = async () => {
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
};
const schedule = (who: string, audience = 'class', starts = 'now()') =>
  t.as<{ id: string }>(
    who,
    `select public.live_schedule('Gears help', '{p1-gear-01}', 5, ${starts}, 45, 30, $1, $2, $3,
       true, true) as id`,
    [audience, audience === 'class' ? cls : null, audience === 'organisation' ? org : null]
  );

describe('live hands and questions (LS-3a)', () => {
  const start = async () => {
    await switchOn();
    const { id } = await one(schedule(TEACHER));
    await t.as(TEACHER, `select * from public.live_join($1)`, [id]);
    const me = await one(
      asLearner<{ identity: string }>(thandi, `select identity from public.live_join($1)`, [id])
    );
    await asLearner(sipho, `select * from public.live_join($1)`, [id]);
    return { id, me: me.identity };
  };
  const ask = (who: string, id: string, text: string) =>
    asLearner<{ q: number }>(who, `select public.live_ask($1, $2) as q`, [id, text]);
  const age = (id: string) =>
    t.owner(
      `update public.live_questions set created_at = created_at - interval '1 minute'
              where session_id = $1`,
      [id]
    );

  it('lets only admitted learners raise a hand or ask', async () => {
    const { id } = await start();
    await expect(asLearner(thandi, `select public.live_hand($1, true)`, [id])).rejects.toThrow(
      /aren't in this session/
    );
    await expect(ask(thandi, id, 'Why does it stop?')).rejects.toThrow(/aren't in this session/);
    await expect(t.as(PARENT, `select public.live_ask($1, 'hi')`, [id])).rejects.toThrow(
      /aren't in this session/
    );
    await t.as(TEACHER, `select public.live_admit($1, null)`, [id]);
    await asLearner(thandi, `select public.live_hand($1, true)`, [id]);
    await expect(asLearner(thandi, `select public.live_hand($1, false)`, [id])).rejects.toThrow(
      /wait a moment/
    );
    expect(await asLearner(thandi, `select public.live_my_hand($1) as up`, [id])).toEqual([
      { up: true }
    ]);
    expect(
      await t.as<{ name: string }>(TEACHER, `select name from public.live_hands($1)`, [id])
    ).toEqual([{ name: 'Thandi R' }]);
    await expect(asLearner(thandi, `select * from public.live_hands($1)`, [id])).rejects.toThrow(
      /Not your session/
    );
    await t.as(TEACHER, `select public.live_hand_down($1, null)`, [id]);
    expect(await t.as(TEACHER, `select * from public.live_hands($1)`, [id])).toEqual([]);
  });

  it('takes no raised hand while raising a hand is switched off, still lowering one (MOD-g4x)', async () => {
    const { id } = await start();
    await t.as(TEACHER, `select public.live_admit($1, null)`, [id]);
    await asLearner(thandi, `select public.live_hand($1, true)`, [id]);
    expect(await asLearner(thandi, `select public.live_hand_on($1) as on`, [id])).toEqual([
      { on: true }
    ]);
    await t.owner(
      `insert into public.module_sub_values (sub, level, organisation_id, is_on, reason)
       values ('live_sessions.hand_raise', 'organisation', $1, false, 'Q&A only this term')`,
      [org]
    );
    expect(await asLearner(sipho, `select public.live_hand_on($1) as on`, [id])).toEqual([
      { on: false }
    ]);
    await expect(asLearner(sipho, `select public.live_hand($1, true)`, [id])).rejects.toThrow(
      /raising a hand is switched off/
    );
    expect(await t.as(TEACHER, `select * from public.live_hands($1)`, [id])).toEqual([]);
    await t.owner(`update public.live_people set hand_changed_at = now() - interval '1 minute'`);
    await asLearner(thandi, `select public.live_hand($1, false)`, [id]);
    expect(await asLearner(thandi, `select public.live_my_hand($1) as up`, [id])).toEqual([
      { up: false }
    ]);
    await t.owner(`delete from public.module_sub_values where sub = 'live_sessions.hand_raise'`);
    await asLearner(sipho, `select public.live_hand($1, true)`, [id]);
    expect(
      await t.as<{ name: string }>(TEACHER, `select name from public.live_hands($1)`, [id])
    ).toEqual([{ name: 'Sipho M' }]);
  });

  it('shows questions to the coach, and to the group only once shown, without the asker', async () => {
    const { id } = await start();
    await t.as(TEACHER, `select public.live_admit($1, null)`, [id]);
    const { q } = await one(ask(thandi, id, '  Why does   the motor stop? '));
    expect(
      await t.as(TEACHER, `select name, body, shown from public.live_questions_for($1)`, [id])
    ).toEqual([{ name: 'Thandi R', body: 'Why does the motor stop?', shown: false }]);
    expect(await asLearner(sipho, `select * from public.live_questions_for($1)`, [id])).toEqual([]);
    await t.as(TEACHER, `select public.live_question_set($1, $2, 'show')`, [id, q]);
    expect(
      await asLearner(sipho, `select asker, name, body, mine from public.live_questions_for($1)`, [
        id
      ])
    ).toEqual([{ asker: null, name: null, body: 'Why does the motor stop?', mine: false }]);
    expect(
      await asLearner(thandi, `select mine, shown from public.live_questions_for($1)`, [id])
    ).toEqual([{ mine: true, shown: true }]);
    await t.as(TEACHER, `select public.live_question_set($1, $2, 'hide')`, [id, q]);
    expect(await asLearner(sipho, `select * from public.live_questions_for($1)`, [id])).toEqual([]);
  });

  it('holds back contact details and other apps, never showing them to the coach', async () => {
    const { id } = await start();
    await t.as(TEACHER, `select public.live_admit($1, null)`, [id]);
    for (const text of [
      'my number is 082 555 1234',
      'email me at kid@example.org',
      'add me on WhatsApp',
      'see www.example.com'
    ]) {
      await ask(thandi, id, text);
      await age(id);
    }
    await ask(thandi, id, 'Which way does gear 2 turn?');
    expect(
      await t.as<{ body: string }>(TEACHER, `select body from public.live_questions_for($1)`, [id])
    ).toEqual([{ body: 'Which way does gear 2 turn?' }]);
    expect(
      await t.owner<{ flag: string }>(
        `select flag from public.live_questions where session_id = $1 and flag is not null order by id`,
        [id]
      )
    ).toEqual([
      { flag: 'contact' },
      { flag: 'contact' },
      { flag: 'other_app' },
      { flag: 'contact' }
    ]);
    expect(
      await asLearner(thandi, `select count(*)::int as n from public.live_questions_for($1)`, [id])
    ).toEqual([{ n: 5 }]);
    await expect(
      t.as(
        TEACHER,
        `select public.live_question_set($1, (select min(id) from public.live_questions), 'show')`,
        [id]
      )
    ).rejects.toThrow(/No such question|permission/);
    expect(
      await t.owner<{ n: number }>(
        `select count(*)::int as n from public.live_log where session_id = $1 and action = 'flagged'`,
        [id]
      )
    ).toEqual([{ n: 4 }]);
  });

  it('limits questions to one every 20 seconds and 10 a session, 1 to 280 characters', async () => {
    const { id } = await start();
    await t.as(TEACHER, `select public.live_admit($1, null)`, [id]);
    await expect(ask(thandi, id, '   ')).rejects.toThrow(/1 to 280/);
    await expect(ask(thandi, id, 'x'.repeat(281))).rejects.toThrow(/1 to 280/);
    await ask(thandi, id, 'One');
    await expect(ask(thandi, id, 'Two')).rejects.toThrow(/wait a moment/);
    for (let i = 2; i <= 10; i += 1) {
      await age(id);
      await ask(thandi, id, `Question ${i}`);
    }
    await age(id);
    await expect(ask(thandi, id, 'Eleven')).rejects.toThrow(/most questions/);
  });

  it('flags the usual ways of sharing contact details, and not ordinary questions', async () => {
    const reason = async (text: string) =>
      (await one(t.owner<{ r: string | null }>(`select public.live_flag_reason($1) as r`, [text])))
        .r;
    expect(await reason('+27 82 555 1234')).toBe('contact');
    expect(await reason('find me on tik tok')).toBe('other_app');
    expect(await reason('DM me')).toBe('other_app');
    expect(await reason('Why do 3 gears turn 12 times?')).toBeNull();
    expect(await reason('Is 9 volts too much?')).toBeNull();
  });
});
