// Parent engagement PE-d (migration 0064): the weekly question. Who is due, the class's plan,
// teachers' swap and switch-off, the school switch, one question per parent per week, counts.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OTHER = '00000000-0000-4000-8000-000000000031';
// Saturday 16 January 2027, 17:00 in South Africa (the default day).
const SATURDAY = '2027-01-16T15:00:00Z';
let t: TestDb;
let org: string;
let cls: string;
let bee: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
type Due = {
  user_id: string;
  learner_id: string;
  class_id: string | null;
  lesson: string | null;
  off: boolean;
  recent_lesson: string | null;
  last_lesson: string | null;
};
const due = (at = SATURDAY) => t.service<Due>(`select * from public.home_due($1)`, [at]);
const write = (learner: string, at = SATURDAY, user = PARENT) =>
  one(
    t.service<{ ok: boolean }>(
      `select public.write_home_question($1, $2, 'p1-crank-01', 'What did the crank do?', 'en', $3) as ok`,
      [user, learner, at]
    )
  );
const plan = () =>
  one(
    t.as<{ p: Record<string, unknown> }>(TEACHER, `select public.class_home_week($1) as p`, [cls])
  ).then((r) => r.p);
const recordSheet = (learner: string, lesson: string, at: string, id: string) =>
  t.owner(
    `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
       built_working, recorded_at)
     values ($1, $2, $3, $3 || '-81feed', 9, array[true], true, $4::timestamptz)`,
    [id, learner, lesson, at]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OTHER]: 'other@example.org'
  });
  for (const u of [TEACHER, PARENT, OTHER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4', '3-4', 'zu') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: bee } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Bee', 4, 'robot', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
});

describe('the weekly question (PE-2, PE-5, PE-6)', () => {
  it('a parent is due on their day, with the class’s plan; not on other days', async () => {
    await recordSheet(bee, 'p1-gear-01', '2027-01-01T08:00:00Z', 'a'.repeat(32));
    await recordSheet(bee, 'p1-crank-01', '2027-01-14T08:00:00Z', 'b'.repeat(32));
    expect(await due()).toEqual([
      expect.objectContaining({
        user_id: PARENT,
        learner_id: bee,
        class_id: cls,
        lesson: null,
        off: false,
        recent_lesson: 'p1-crank-01',
        last_lesson: 'p1-crank-01'
      })
    ]);
    expect(await due('2027-01-15T15:00:00Z')).toEqual([]);
    // A week later nothing was recorded: no recent lesson, the last one is still known.
    expect((await due('2027-01-23T15:00:00Z'))[0]).toMatchObject({
      recent_lesson: null,
      last_lesson: 'p1-crank-01'
    });
    await t.as(PARENT, `select public.save_parent_settings('{inbox}', 4, false, null, '1.0')`);
    expect(await due()).toEqual([]);
    expect(await due('2027-01-14T15:00:00Z')).toHaveLength(1);
  });

  it('one question per parent per week, however often the job runs', async () => {
    expect((await write(bee)).ok).toBe(true);
    expect((await write(bee)).ok).toBe(false);
    expect(await due()).toEqual([]);
    expect((await write(bee, '2027-01-23T15:00:00Z')).ok).toBe(true);
    await expect(write(bee, SATURDAY, OTHER)).rejects.toThrow(/not this parent/);
  });

  it('the teacher sees the plan, swaps the lesson or switches the week off', async () => {
    expect(await plan()).toMatchObject({ lesson: null, off: false, school_off: false, sent: 0 });
    await t.as(TEACHER, `select public.set_class_home_week($1, 'p1-gear-01', false)`, [cls]);
    expect(await plan()).toMatchObject({ lesson: 'p1-gear-01', off: false });
    await t.as(TEACHER, `select public.set_class_home_week($1, null, true)`, [cls]);
    expect(await plan()).toMatchObject({ lesson: null, off: true });
    await t.as(TEACHER, `select public.set_class_home_week($1, null, false)`, [cls]);
    expect(await plan()).toMatchObject({ lesson: null, off: false });
    await expect(t.as(PARENT, `select public.class_home_week($1)`, [cls])).rejects.toThrow(
      /teachers/
    );
    await expect(
      t.as(PARENT, `select public.set_class_home_week($1, null, true)`, [cls])
    ).rejects.toThrow(/teachers/);
  });

  it('a week switched off, or a school switched off, shows as off to the job', async () => {
    const week = await one(t.owner<{ w: string }>(`select public.home_week($1) as w`, [SATURDAY]));
    await t.owner(
      `insert into public.class_home_weeks (class_id, week, off) values ($1, $2, true)`,
      [cls, week.w]
    );
    expect((await due())[0]?.off).toBe(true);
    await t.owner(`delete from public.class_home_weeks`);
    await t.as(TEACHER, `select public.set_home_questions($1, false)`, [org]);
    expect((await due())[0]?.off).toBe(true);
    expect(await plan()).toMatchObject({ school_off: true });
    await expect(t.as(PARENT, `select public.set_home_questions($1, true)`, [org])).rejects.toThrow(
      /admins/
    );
  });

  it('counts replies only from three questions, and passes on Help as a nickname', async () => {
    const week = (await one(t.owner<{ w: string }>(`select public.home_week(now()) as w`))).w;
    const ask = async (user: string, reply: string, told = false) =>
      t.owner(
        `insert into public.parent_messages (user_id, kind, learner_id, lesson_id, week, body, reply,
           replied_at, teacher_told_at)
         values ($5, 'question', $1, 'p1-crank-01', $2, 'Why?', $3::public.parent_reply,
           now(), case when $4 then now() end)`,
        [bee, week, reply, told, user]
      );
    await ask(PARENT, 'did_it');
    await ask(OTHER, 'help', true);
    expect(await plan()).toMatchObject({ sent: 2, replies: null });
    await ask(TEACHER, 'did_it');
    expect(await plan()).toMatchObject({
      sent: 3,
      replies: { did_it: 2, not_yet: 0, help: 1 },
      help: [expect.objectContaining({ nickname: 'Bee', lesson: 'p1-crank-01' })]
    });
  });

  it('only the service role sees who is due and writes questions', async () => {
    await expect(t.as(PARENT, `select * from public.home_due()`)).rejects.toThrow();
    await expect(
      t.as(PARENT, `select public.write_home_question($1, $2, null, 'Hello?', 'en')`, [PARENT, bee])
    ).rejects.toThrow();
  });
});

describe('parent engagement as a module (migration 0181, modules MOD-14)', () => {
  it('a school with parent engagement off shows as off to the job; back on, it is due again', async () => {
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [cls, bee]
    );
    const OWNER_ID = '00000000-0000-4000-8000-000000000041';
    await t.owner(`insert into auth.users (id, email) values ($1, 'owner@example.org')`, [
      OWNER_ID
    ]);
    await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [
      OWNER_ID
    ]);
    const set = (state: string) =>
      t.as(OWNER_ID, `select public.set_module_org_setting($1, 'parent_engagement', $2, $3)`, [
        org,
        state,
        'Not in this school’s package'
      ]);
    expect((await due())[0]?.off).toBe(false);
    await set('off');
    expect((await due())[0]?.off).toBe(true);
    await set('default');
    expect((await due())[0]?.off).toBe(false);
  });
});

describe('the weekly question as a sub-switch (migration 0419, modules MOD-g4i)', () => {
  it('off for the platform or the school, the job sees the child as off; back on, due again', async () => {
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [cls, bee]
    );
    expect((await due())[0]?.off).toBe(false);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('parent_engagement.weekly_question', 'platform', false, 'Paused for testing')`
    );
    expect((await due())[0]?.off).toBe(true);
    await t.owner(
      `delete from public.module_sub_values where sub = 'parent_engagement.weekly_question'`
    );
    expect((await due())[0]?.off).toBe(false);
    await t.owner(
      `insert into public.module_sub_values (sub, level, organisation_id, is_on, reason)
       values ('parent_engagement.weekly_question', 'organisation', $1, false, 'Not for this school')`,
      [org]
    );
    expect((await due())[0]?.off).toBe(true);
  });
});
