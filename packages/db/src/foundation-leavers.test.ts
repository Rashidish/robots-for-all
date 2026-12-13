// Foundations FO-j1 (migration 0194; docs/specs/foundations.md §6.10, FO-43 to FO-47; owner
// answers 2026-12-13): leaving a foundation removes only its link and tells its admins; when the
// agreement ends the family chooses keep or delete, with reminders at 30, 40 and 50 days, and no
// answer in 60 days puts an unused profile on the data protection officer's list.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const PARENT = '00000000-0000-4000-8000-000000000036';
const DPO = '00000000-0000-4000-8000-000000000037';
let t: TestDb;
let org = '';
let cls = '';
let learner = '';

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const sha = async (s: string) =>
  (
    await one(
      t.owner<{ h: string }>(`select encode(sha256(convert_to($1, 'UTF8')), 'hex') as h`, [s])
    )
  ).h;
const exits = () =>
  t.owner<Record<string, unknown>>(`select * from public.foundation_exit_choices`);
const endAgreement = async () => {
  await t.owner(
    `update public.foundation_licences set ends_on = current_date - 1,
                   starts_on = current_date - 400 where organisation_id = $1`,
    [org]
  );
  return one(t.service<{ n: number }>(`select public.foundation_agreements_end() as n`));
};
const age = (days: number) =>
  t.owner(
    `update public.foundation_exit_choices set asked_at = now() - make_interval(days => $1)`,
    [days]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [VERIFIER]: 'verifier@example.org',
    [PARENT]: 'parent@example.org',
    [DPO]: 'dpo@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(ROOT, `select public.grant_role($1, 'data_protection_officer')`, [DPO]);
  for (const u of [LEAD, PARENT]) await t.as(u, `select public.touch_adult()`);
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
  org = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
           null, 'NPO-987-654', true) as id`,
        [],
        { mfa: true }
      )
    )
  ).id;
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  await t.as(
    ROOT,
    `select public.record_foundation_licence($1, current_date - 30, 'v1.0', current_date - 30, null)`,
    [org]
  );
  const c1 = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_foundation_centre($1, null, 'Soweto Centre', 'Gauteng', 'township') as id`,
        [org],
        { mfa: true }
      )
    )
  ).id;
  cls = (
    await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.create_centre_class($1, 'Saturday robots', '3-4', 'en') as id`,
        [c1],
        { mfa: true }
      )
    )
  ).id;
  const { enrol_token } = await one(
    t.owner<{ enrol_token: string }>(`select enrol_token from public.classes where id = $1`, [cls])
  );
  learner = (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female') as id`,
        [enrol_token]
      )
    )
  ).id;
});

describe('leaving during the agreement (owner answer 2026-12-13)', () => {
  it("removes only the foundation's link and tells its admins by nickname", async () => {
    await t.as(PARENT, `select public.remove_from_class($1, $2)`, [cls, learner]);
    expect(
      await t.owner(`select count(*)::int as n from public.learners where id = $1`, [learner])
    ).toEqual([{ n: 1 }]);
    expect(
      await t.as(LEAD, `select nickname, reason from public.foundation_leavers($1)`, [org], {
        mfa: true
      })
    ).toEqual([{ nickname: 'Thandi R', reason: 'left' }]);
    expect(await exits()).toEqual([]);
    await expect(
      t.as(PARENT, `select * from public.foundation_leavers($1)`, [org])
    ).rejects.toThrow(/only the foundation/);
  });
});

describe('a foundation class ending', () => {
  it('tells the foundation that its learners left, and keeps their profiles', async () => {
    await t.as(LEAD, `select public.end_class($1)`, [cls], { mfa: true });
    expect(
      await t.as(LEAD, `select nickname from public.foundation_leavers($1)`, [org], { mfa: true })
    ).toEqual([{ nickname: 'Thandi R' }]);
    expect(
      await t.owner(`select count(*)::int as n from public.learners where id = $1`, [learner])
    ).toEqual([{ n: 1 }]);
  });
});

describe('when the agreement ends (FO-45)', () => {
  it('takes learners out of its classes and asks the family by inbox and email', async () => {
    expect((await endAgreement()).n).toBe(1);
    expect(
      await t.owner(`select count(*)::int as n from public.class_learners where class_id = $1`, [
        cls
      ])
    ).toEqual([{ n: 0 }]);
    expect(
      await t.as(LEAD, `select reason from public.foundation_leavers($1)`, [org], { mfa: true })
    ).toEqual([{ reason: 'agreement_end' }]);
    const inbox = await t.owner<{ body: string }>(
      `select body from public.parent_messages where user_id = $1 and kind = 'notice'`,
      [PARENT]
    );
    expect(inbox[0]?.body).toMatch(/Ubuntu Robotics Trust has ended/);
    expect(
      await t.as(PARENT, `select nickname, foundation_name from public.my_foundation_exits()`)
    ).toEqual([{ nickname: 'Thandi R', foundation_name: 'Ubuntu Robotics Trust' }]);
    // Once only.
    expect(
      (await one(t.service<{ n: number }>(`select public.foundation_agreements_end() as n`))).n
    ).toBe(0);
  });

  it('emails at once, then reminds at 30, 40 and 50 days', async () => {
    await endAgreement();
    const due = () =>
      t.service<{ id: string; reminder: boolean }>(
        `select id, reminder from public.foundation_exit_emails_due()`
      );
    const sent = async (id: string, n: number) =>
      t.service(`select public.foundation_exit_email_sent($1, $2)`, [id, await sha(`secret-${n}`)]);
    const [first] = await due();
    expect(first?.reminder).toBe(false);
    await sent(String(first?.id), 0);
    expect(await due()).toEqual([]);
    for (const [days, n] of [
      [29, 0],
      [30, 1],
      [40, 1],
      [50, 1]
    ] as const) {
      await age(days);
      const rows = await due();
      expect(rows.length).toBe(n);
      if (rows[0]) await sent(rows[0].id, days);
    }
    await age(70);
    expect(await due()).toEqual([]);
    const reminders = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.parent_messages where body like 'Reminder:%'`
    );
    expect(reminders).toEqual([{ n: 3 }]);
  });

  it('keeps by the email link, which cannot delete', async () => {
    await endAgreement();
    const [row] = await t.service<{ id: string }>(
      `select id from public.foundation_exit_emails_due()`
    );
    await t.service(`select public.foundation_exit_email_sent($1, $2)`, [
      row?.id,
      await sha('s3cret')
    ]);
    expect(await t.anon(`select nickname from public.foundation_exit_by_token('s3cret')`)).toEqual([
      { nickname: 'Thandi R' }
    ]);
    expect(await t.anon(`select public.keep_foundation_exit_by_token('wrong') as ok`)).toEqual([
      { ok: false }
    ]);
    expect(await t.anon(`select public.keep_foundation_exit_by_token('s3cret') as ok`)).toEqual([
      { ok: true }
    ]);
    expect(await t.as(PARENT, `select * from public.my_foundation_exits()`)).toEqual([]);
    expect(await t.anon(`select public.keep_foundation_exit_by_token('s3cret') as ok`)).toEqual([
      { ok: false }
    ]);
  });

  it('deletes at once when the parent chooses delete, and certificate codes still check', async () => {
    await endAgreement();
    await t.owner(
      `with a as (insert into public.badge_awards (learner_id, badge_id, rule_version)
                  values ($1, 'first-build', '1') returning id)
       insert into public.certificate_codes (code, badge_award_id, badge_id, issued_by_label)
       select 'RFA-TEST-22', a.id, 'first-build', 'Robots For All' from a`,
      [learner]
    );
    await t.as(PARENT, `select public.answer_foundation_exit($1, 'delete')`, [learner]);
    expect(
      await t.owner(`select count(*)::int as n from public.learners where id = $1`, [learner])
    ).toEqual([{ n: 0 }]);
    expect(await t.anon(`select valid from public.verify_certificate('RFA-TEST-22')`)).toEqual([
      { valid: true }
    ]);
  });

  it('no answer in 60 days: kept while in use, else listed for the data protection officer', async () => {
    await endAgreement();
    await age(61);
    // The parent signed in since we asked: in use.
    await t.owner(`update public.adults set last_seen_at = now() where user_id = $1`, [PARENT]);
    expect(
      (await one(t.service<{ n: number }>(`select public.foundation_exit_expire() as n`))).n
    ).toBe(1);
    expect((await exits())[0]).toMatchObject({ outcome: 'kept_in_use' });

    await t.owner(`update public.foundation_exit_choices set outcome = null, closed_at = null`);
    await t.owner(
      `update public.adults set last_seen_at = now() - interval '90 days' where user_id = $1`,
      [PARENT]
    );
    await t.service(`select public.foundation_exit_expire()`);
    expect((await exits())[0]).toMatchObject({ outcome: 'listed' });
    await expect(
      t.as(PARENT, `select * from public.foundation_exit_deletions_due()`)
    ).rejects.toThrow(/data protection officer/);
    const [due] = await t.as<{ id: string; nickname: string }>(
      DPO,
      `select id, nickname from public.foundation_exit_deletions_due()`
    );
    expect(due?.nickname).toBe('Thandi R');
    // Still nothing deleted until confirmed.
    expect(
      await t.owner(`select count(*)::int as n from public.learners where id = $1`, [learner])
    ).toEqual([{ n: 1 }]);
    expect(
      (
        await one(
          t.as<{ n: number }>(DPO, `select public.confirm_foundation_exit_deletions($1) as n`, [
            [due?.id]
          ])
        )
      ).n
    ).toBe(1);
    expect(
      await t.owner(`select count(*)::int as n from public.learners where id = $1`, [learner])
    ).toEqual([{ n: 0 }]);
  });
});

describe("what's kept for the programme (FO-j3, migration 0195)", () => {
  const LESSON = 'f-abcde12345';
  const addLesson = async () => {
    await t.owner(
      `insert into public.foundation_lessons (id, organisation_id, title, phase, grades, front,
         body, checked_hash, status, last_edited_by, reviewed_by)
       values ($1, $2, 'Bottle-top wheels', 1, '{4}', '{}', '## Predict', repeat('a', 64),
         'published', $3, $3)`,
      [LESSON, org, LEAD]
    );
    await t.owner(
      `insert into public.foundation_lessons_done (learner_id, lesson_id) values ($1, $2)`,
      [learner, LESSON]
    );
  };
  const done = () =>
    t.owner<{ n: number }>(`select count(*)::int as n from public.foundation_lessons_done`);
  const counts = () =>
    t.owner<{ lesson_id: string; times: number }>(
      `select lesson_id, times from public.foundation_lessons_done_counts`
    );
  const report = async () =>
    (
      await one(
        t.owner<{ r: { own_lessons: Record<string, unknown> } }>(
          `select public.foundation_performance_for($1, current_date - 1, current_date + 1) as r`,
          [org]
        )
      )
    ).r.own_lessons;

  it('keeps only a count once the learner leaves, and the report shows it', async () => {
    await addLesson();
    expect(await report()).toMatchObject({ done_by_leavers: 0 });
    await t.as(PARENT, `select public.remove_from_class($1, $2)`, [cls, learner]);
    expect(await done()).toEqual([{ n: 0 }]);
    expect(await counts()).toEqual([{ lesson_id: LESSON, times: 1 }]);
    // One time is fewer than 10: shown as "fewer than 10".
    expect(await report()).toMatchObject({ done_by_leavers: null });
    // Only for the whole foundation: the counts carry no class or centre.
    const centre = await one(
      t.owner<{ id: string }>(`select centre_id as id from public.classes where id = $1`, [cls])
    );
    const part = await one(
      t.owner<{ r: { own_lessons: Record<string, unknown> } }>(
        `select public.foundation_performance_for($1, current_date - 1, current_date + 1, $2) as r`,
        [org, centre.id]
      )
    );
    expect(part.r.own_lessons['done_by_leavers']).toBeNull();
  });

  it('keeps the rows while the learner is still in another class of the foundation', async () => {
    await addLesson();
    const centre = await one(
      t.owner<{ id: string }>(`select centre_id as id from public.classes where id = $1`, [cls])
    );
    const other = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.create_centre_class($1, 'Sunday robots', '3-4', 'en') as id`,
        [centre.id],
        { mfa: true }
      )
    );
    await t.owner(`insert into public.class_learners (class_id, learner_id) values ($1, $2)`, [
      other.id,
      learner
    ]);
    await t.as(PARENT, `select public.remove_from_class($1, $2)`, [cls, learner]);
    expect(await done()).toEqual([{ n: 1 }]);
    expect(await counts()).toEqual([]);
  });

  it('folds the rows when the class ends', async () => {
    await addLesson();
    await t.as(LEAD, `select public.end_class($1)`, [cls], { mfa: true });
    expect(await done()).toEqual([{ n: 0 }]);
    expect(await counts()).toEqual([{ lesson_id: LESSON, times: 1 }]);
  });

  it('folds them at the end of the agreement too, and the learner keeps the profile', async () => {
    await addLesson();
    await endAgreement();
    expect(await done()).toEqual([{ n: 0 }]);
    expect(await counts()).toEqual([{ lesson_id: LESSON, times: 1 }]);
    expect(
      await t.owner(`select count(*)::int as n from public.learners where id = $1`, [learner])
    ).toEqual([{ n: 1 }]);
  });
});
