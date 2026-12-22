// Build together voice for adults and families (migration 0258, build together spec BT-B): who may
// talk given who is in the room, the switches, the time cap and Report.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const COLLEAGUE = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OTHER_PARENT = '00000000-0000-4000-8000-000000000022';
const OWNER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let org: string;
let cls: string;
let family: string;
let otherFamily: string;
let lulu: string;
let zola: string;
let thandi: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = async (who: string, sql: string, params: unknown[] = []) =>
  (await one(t.as<{ id: string }>(who, sql, params))).id;
const room = async (who: string, kind: string, circle: string) =>
  (
    await one(
      t.as<{ j: { room: string } }>(who, `select public.room_join($1, $2) as j`, [kind, circle])
    )
  ).j.room;
interface Check {
  allowed: boolean;
  why: string | null;
  max_minutes: number;
  used_minutes: number;
}
const check = async (r: string, learners: string[], adults: string[]) =>
  (
    await one(
      t.service<{ c: Check }>(`select public.room_voice_check($1, $2, $3) as c`, [
        r,
        learners,
        adults
      ])
    )
  ).c;

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [COLLEAGUE]: 'colleague@example.org',
    [PARENT]: 'parent@example.org',
    [OTHER_PARENT]: 'other.parent@example.org',
    [OWNER]: 'owner@example.org'
  });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
  org = await id(
    TEACHER,
    `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'teacher')`,
    [org, COLLEAGUE]
  );
  cls = await id(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [org]);
  family = await id(PARENT, `select public.create_family_group('en') as id`);
  lulu = await id(
    PARENT,
    `select public.enrol_into_family('Lulu', 4, 'robot', 'en', '1.0', 'female', '7-9') as id`
  );
  otherFamily = await id(OTHER_PARENT, `select public.create_family_group('en') as id`);
  zola = await id(
    OTHER_PARENT,
    `select public.enrol_into_family('Zola', 4, 'robot', 'en', '1.0', 'male', '7-9') as id`
  );
  const token = (
    await one(
      t.as<{ enrol_token: string }>(
        TEACHER,
        `select enrol_token from public.classes where id = $1`,
        [cls]
      )
    )
  ).enrol_token;
  thandi = await id(
    PARENT,
    `select public.enrol_child($1, 'Thandi', 5, 'robot', 'en', '1.0', 'female') as id`,
    [token]
  );
  await t.owner(
    `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
    [cls, thandi]
  );
  await t.as(OWNER, `select public.set_build_together(true)`);
  // BT-23 (0375): the class's teacher switches Build together on for it.
  await t.as(TEACHER, `select public.set_build_together_off('class', $1, false)`, [cls]);
});

describe('Build together voice (migration 0258)', () => {
  it('starts off; only an owner switches adults and families, audited', async () => {
    const staff = await room(TEACHER, 'staff', org);
    expect(await check(staff, [], [TEACHER, COLLEAGUE])).toMatchObject({
      allowed: false,
      why: 'switch'
    });
    await expect(
      t.as(TEACHER, `select public.set_build_together_voice(true, true)`)
    ).rejects.toThrow(/only an owner/);
    await t.as(OWNER, `select public.set_build_together_voice(true, null)`);
    expect(await check(staff, [], [TEACHER, COLLEAGUE])).toEqual({
      allowed: true,
      why: null,
      max_minutes: 30,
      used_minutes: 0,
      children: false
    });
    expect(await t.as(TEACHER, `select public.build_together_voice_settings() as s`)).toEqual([
      { s: { adults: true, family: false } }
    ]);
    const audit = await t.owner<{ after: unknown }>(
      `select after from public.audit_log where action = 'rooms.voice_switch'`
    );
    expect(audit).toEqual([{ after: { adults: true, family: false } }]);
    // Only the rooms service asks.
    await expect(
      t.as(TEACHER, `select public.room_voice_check($1, '{}', $2)`, [staff, [TEACHER]])
    ).rejects.toThrow();
  });

  it('a child in a school class room: no voice until BT-C, whoever is there', async () => {
    await t.as(OWNER, `select public.set_build_together_voice(true, true)`);
    const r = await room(TEACHER, 'class', cls);
    expect(await check(r, [], [TEACHER])).toMatchObject({ allowed: true });
    expect(await check(r, [thandi], [TEACHER])).toMatchObject({ allowed: false, why: 'children' });
    expect(await check(r, [thandi], [])).toMatchObject({ allowed: false, why: 'children' });
  });

  it('a parent with their own child in the family group; never with another family’s child', async () => {
    const r = await room(PARENT, 'class', family);
    expect(await check(r, [lulu], [PARENT])).toMatchObject({ allowed: false, why: 'switch' });
    await t.as(OWNER, `select public.set_build_together_voice(false, true)`);
    expect(await check(r, [lulu], [PARENT])).toMatchObject({ allowed: true, why: null });
    // The child alone: no voice (the parent starts or joins).
    expect(await check(r, [lulu], [])).toMatchObject({ allowed: false, why: 'children' });
    // An adult who isn't the guardian of every child present stops it.
    expect(await check(r, [lulu], [PARENT, OTHER_PARENT])).toMatchObject({
      allowed: false,
      why: 'guardian'
    });
    expect(await check(r, [lulu, zola], [PARENT])).toMatchObject({
      allowed: false,
      why: 'guardian'
    });
    const other = await room(OTHER_PARENT, 'class', otherFamily);
    expect(await check(other, [zola], [OTHER_PARENT])).toMatchObject({ allowed: true });
  });

  it('the room’s talking time is capped; the class may set it shorter, not under 5 minutes', async () => {
    await t.as(OWNER, `select public.set_build_together_voice(true, false)`);
    const r = await room(TEACHER, 'class', cls);
    await t.as(
      TEACHER,
      `select public.set_module_limit('build_together_voice.minutes_per_room', 'unit', null, $1, 'class', $2, 10, 'Short talks')`,
      [org, cls]
    );
    await expect(
      t.as(
        TEACHER,
        `select public.set_module_limit('build_together_voice.minutes_per_room', 'unit', null, $1, 'class', $2, 2, 'Too short')`,
        [org, cls]
      )
    ).rejects.toThrow();
    expect(await check(r, [], [TEACHER])).toMatchObject({ allowed: true, max_minutes: 10 });
    await t.service(`select public.room_voice_used($1, 6)`, [r]);
    expect(await check(r, [], [TEACHER])).toMatchObject({ allowed: true, used_minutes: 6 });
    await t.service(`select public.room_voice_used($1, 4)`, [r]);
    expect(await check(r, [], [TEACHER])).toMatchObject({ allowed: false, why: 'time' });
  });

  it('Report ends voice for the room and logs who and when; the module and Build together switches apply', async () => {
    await t.as(OWNER, `select public.set_build_together_voice(true, true)`);
    const r = await room(TEACHER, 'staff', org);
    await expect(t.service(`select public.room_voice_report($1, null, null)`, [r])).rejects.toThrow(
      /one person/
    );
    await t.service(`select public.room_voice_report($1, null, $2)`, [r, COLLEAGUE]);
    expect(await check(r, [], [TEACHER])).toMatchObject({ allowed: false, why: 'reported' });
    const reports = await t.as<{ circle_kind: string; reported_by: string }>(
      OWNER,
      `select circle_kind, reported_by from public.room_voice_reports_list(30)`
    );
    expect(reports).toEqual([{ circle_kind: 'staff', reported_by: 'adult' }]);
    await expect(t.as(TEACHER, `select * from public.room_voice_reports_list(30)`)).rejects.toThrow(
      /only owners/
    );

    const r2 = await room(TEACHER, 'class', cls);
    expect(await check(r2, [], [TEACHER])).toMatchObject({ allowed: true });
    await t.as(
      OWNER,
      `select public.set_module_org_setting($1, 'build_together_voice', 'off', 'The school asked')`,
      [org]
    );
    expect(await check(r2, [], [TEACHER])).toMatchObject({ allowed: false, why: 'module' });
    await t.as(OWNER, `select public.set_build_together(false)`);
    expect(await check(r2, [], [TEACHER])).toMatchObject({ allowed: false, why: 'closed' });

    // Reports go after a year.
    await t.owner(
      `update public.room_voice_reports set reported_at = now() - interval '13 months'`
    );
    expect(await t.service(`select public.forget_old_voice_reports() as n`)).toEqual([{ n: 1 }]);
  });

  it('children in a class room: the legal switch, consent, and their own parent’s yes for the room (0259, BT-D2 0376)', async () => {
    const r = await room(TEACHER, 'class', cls);
    const kids = async () => check(r, [thandi], [TEACHER]);
    const ask = async () =>
      (
        await one(
          t.service<{ a: { state: string } }>(`select public.room_voice_ask($1, $2) as a`, [
            r,
            thandi
          ])
        )
      ).a.state;
    expect(await kids()).toMatchObject({ allowed: false, why: 'children' });
    expect(await ask()).toBe('children');

    // BT-26: the new wording (2.0) needs the lawyer's sign-off before the switch can go on.
    expect(
      await t.owner(
        `select child_voice_notice, child_voice_signed_notice from public.room_settings`
      )
    ).toEqual([{ child_voice_notice: '2.0', child_voice_signed_notice: null }]);
    await expect(
      t.as(OWNER, `select public.set_legal_switch('children_voice', true)`)
    ).rejects.toThrow(/sign-off first/);
    await expect(
      t.as(
        OWNER,
        `select public.record_children_voice_signoff(false, 'A Lawyer', 'Firm Inc', current_date, null)`
      )
    ).rejects.toThrow(/tick/);
    await expect(
      t.as(
        TEACHER,
        `select public.record_children_voice_signoff(true, 'A Lawyer', 'Firm Inc', current_date, null)`
      )
    ).rejects.toThrow(/only the owner/);
    await t.as(
      OWNER,
      `select public.record_children_voice_signoff(true, 'A Lawyer', 'Firm Inc', current_date, 'REF-1')`
    );
    await t.as(OWNER, `select public.set_legal_switch('children_voice', true)`);

    // The room may have voice, but nobody talks yet: no child is approved, and the teacher is
    // never a listener (BT-24). Thandi has no parent consent, so her ask goes nowhere.
    expect(await kids()).toEqual({
      allowed: true,
      why: null,
      max_minutes: 30,
      used_minutes: 0,
      children: true,
      approved: []
    });
    expect(await ask()).toBe('consent');
    await expect(
      t.as(PARENT, `select public.set_build_voice_consent($1, true, '1.0')`, [thandi])
    ).rejects.toThrow(/wording has changed/);
    await expect(
      t.as(TEACHER, `select public.set_build_voice_consent($1, true, '2.0')`, [thandi])
    ).rejects.toThrow(/parent or guardian/);
    await t.as(PARENT, `select public.set_build_voice_consent($1, true, '2.0')`, [thandi]);

    // Ask to talk: her parent gets an inbox message with Yes and No; asking again changes nothing.
    expect(await ask()).toBe('waiting');
    expect(await ask()).toBe('waiting');
    expect(
      await t.owner(
        `select user_id, learner_id from public.parent_messages where kind = 'room_voice'`
      )
    ).toEqual([{ user_id: PARENT, learner_id: thandi }]);
    expect(
      await t.as(PARENT, `select room, nickname, yes from public.my_room_voice_asks()`)
    ).toEqual([{ room: r, nickname: 'Thandi', yes: null }]);
    expect(await t.as(OTHER_PARENT, `select room from public.my_room_voice_asks()`)).toEqual([]);
    await expect(
      t.as(TEACHER, `select public.answer_room_voice_ask($1, $2, true)`, [r, thandi])
    ).rejects.toThrow(/parent or guardian/);
    await expect(
      t.as(OTHER_PARENT, `select public.answer_room_voice_ask($1, $2, true)`, [r, thandi])
    ).rejects.toThrow(/parent or guardian/);

    // Unanswered for 30 minutes: it expires, and asking again tells the parent again.
    await t.owner(`update public.room_voice_asks set expires_at = now() - interval '1 second'`);
    await expect(
      t.as(PARENT, `select public.answer_room_voice_ask($1, $2, true)`, [r, thandi])
    ).rejects.toThrow(/expired/);
    expect(await ask()).toBe('waiting');
    expect(
      await t.owner(
        `select count(*)::int as n from public.parent_messages where kind = 'room_voice'`
      )
    ).toEqual([{ n: 2 }]);

    await t.as(PARENT, `select public.answer_room_voice_ask($1, $2, true)`, [r, thandi]);
    expect(await ask()).toBe('yes');
    await expect(
      t.as(PARENT, `select public.answer_room_voice_ask($1, $2, false)`, [r, thandi])
    ).rejects.toThrow(/already answered/);
    expect(await kids()).toMatchObject({ allowed: true, approved: [thandi] });
    // Her parent may listen (muted) in rooms of her group; another parent and the teacher may not.
    expect(await t.as(PARENT, `select public.room_voice_listen($1) as l`, [r])).toEqual([
      { l: { user: PARENT, children: [thandi] } }
    ]);
    await expect(t.as(OTHER_PARENT, `select public.room_voice_listen($1)`, [r])).rejects.toThrow(
      /your own child/
    );
    await expect(t.as(TEACHER, `select public.room_voice_listen($1)`, [r])).rejects.toThrow(
      /your own child/
    );

    // The daily cap per child: she is no longer approved, the room carries on.
    for (let i = 0; i < 30; i += 1)
      await t.service(`select public.room_voice_minute($1, $2)`, [r, [thandi]]);
    expect(await kids()).toMatchObject({ approved: [] });
    await t.owner(`delete from public.room_voice_child_days`);
    await t.owner(`update public.room_log set voice_minutes = 0 where id = $1`, [r]);
    expect(await kids()).toMatchObject({ approved: [thandi] });

    // BT-28: the school's admin switches children's voice off; never a teacher.
    await expect(
      t.as(COLLEAGUE, `select public.set_children_voice_off($1, true)`, [org])
    ).rejects.toThrow(/admin/);
    await t.as(TEACHER, `select public.set_children_voice_off($1, true)`, [org]);
    expect(await kids()).toMatchObject({ allowed: false, why: 'school' });
    expect(await ask()).toBe('school');
    await expect(t.as(PARENT, `select public.room_voice_listen($1)`, [r])).rejects.toThrow(
      /can't listen/
    );
    await t.as(TEACHER, `select public.set_children_voice_off($1, false)`, [org]);
    expect(await kids()).toMatchObject({ allowed: true, approved: [thandi] });

    // A new consent wording turns children's voice off and old consents stop counting.
    await t.as(OWNER, `select public.set_children_voice_notice('2.1')`);
    expect(await kids()).toMatchObject({ allowed: false, why: 'children' });
    await t.as(
      OWNER,
      `select public.record_children_voice_signoff(true, 'A Lawyer', 'Firm Inc', current_date, null)`
    );
    await t.as(OWNER, `select public.set_legal_switch('children_voice', true)`);
    expect(await kids()).toMatchObject({ allowed: true, approved: [] });

    // The room closes: every request for it goes, and the parent's inbox has nothing to answer.
    await t.service(`select public.room_closed($1, 2, 10, 0)`, [r]);
    expect(await t.owner(`select * from public.room_voice_asks`)).toEqual([]);
    expect(await t.as(PARENT, `select room from public.my_room_voice_asks()`)).toEqual([]);
    expect(await ask()).toBe('closed');

    const audit = await t.owner<{ action: string }>(
      `select distinct action from public.audit_log where action in ('rooms.voice_ask', 'rooms.children_voice_off', 'rooms.child_voice_notice', 'legal.signoff') order by 1`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'legal.signoff',
      'rooms.child_voice_notice',
      'rooms.children_voice_off',
      'rooms.voice_ask'
    ]);
  });

  it('the teacher’s room voice switch is gone (BT-24)', async () => {
    expect(
      await t.owner(
        `select proname from pg_proc where proname in ('set_room_voice', 'class_room_voice')`
      )
    ).toEqual([]);
  });

  it('a report goes to the parents of the children in the room and to the safeguarding address (BT-27, 0377)', async () => {
    const r = await room(TEACHER, 'class', cls);
    // Thandi reports; the rooms service says Lulu and Zola are present too, but they aren't in
    // the class, so their parents aren't messaged.
    await t.service(`select public.room_voice_report($1, $2, null, $3)`, [
      r,
      thandi,
      [thandi, lulu, zola]
    ]);
    expect(await check(r, [], [TEACHER])).toMatchObject({ allowed: false, why: 'reported' });
    const messages = async (who: string) =>
      t.owner<{ kind: string; learner_id: string; body: string }>(
        `select kind::text, learner_id, body from public.parent_messages
          where user_id = $1 and kind::text = 'room_report'`,
        [who]
      );
    expect(await messages(PARENT)).toEqual([
      { kind: 'room_report', learner_id: thandi, body: 'Build together' }
    ]);
    expect(await messages(OTHER_PARENT)).toEqual([]);
    expect(await t.owner(`select parents_told from public.room_voice_reports`)).toEqual([
      { parents_told: 1 }
    ]);

    // Nothing is emailed until an owner sets where reports go; the back office says how many wait.
    expect(await t.service(`select * from public.room_report_mail_due()`)).toEqual([]);
    expect(await t.as(OWNER, `select public.room_safeguarding_settings() as s`)).toEqual([
      { s: { email: null, waiting: 1 } }
    ]);
    await expect(
      t.as(TEACHER, `select public.set_room_safeguarding_email('me@example.org')`)
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(OWNER, `select public.set_room_safeguarding_email('not an address')`)
    ).rejects.toThrow(/check/);
    await t.as(OWNER, `select public.set_room_safeguarding_email(' Safeguarding@Example.org ')`);
    const due = await t.service<{
      id: string;
      email: string;
      circle_kind: string;
      organisation: string;
      reported_by: string;
      parents_told: number;
    }>(
      `select id, email, circle_kind, organisation, reported_by, parents_told
         from public.room_report_mail_due()`
    );
    expect(due).toEqual([
      {
        id: expect.any(String),
        email: 'safeguarding@example.org',
        circle_kind: 'class',
        organisation: 'Sizwe Primary',
        reported_by: 'learner',
        parents_told: 1
      }
    ]);
    await t.service(`select public.room_report_mailed($1)`, [due[0]?.id]);
    expect(await t.service(`select * from public.room_report_mail_due()`)).toEqual([]);
    expect(
      await t.owner(
        `select before, after from public.audit_log
          where action = 'rooms.safeguarding_email'`
      )
    ).toEqual([{ before: { set: false }, after: { set: true } }]);
    await expect(t.as(TEACHER, `select public.room_safeguarding_settings()`)).rejects.toThrow(
      /only owners/
    );
  });
});
