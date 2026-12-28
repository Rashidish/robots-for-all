// M5 step 8b (migration 0023): who may print which certificate, and when the name comes with it.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
const NAME = Buffer.from([1, 2, 3]);
let t: TestDb;
let cls: string;
let learner: string;
let award: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const forAward = (by: string) =>
  t.service<{ badge_id: string; certificate_name: Buffer | null }>(
    `select badge_id, certificate_name from public.certificates_for($1, $2)`,
    [by, award]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT, STRANGER])
    await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', null, '500123456', null) as id`
    )
  );
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'zu') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 4, 'robot', 'zu', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
  ({ id: award } = await one(
    t.service<{ id: string }>(`select public.award_badge($1, 'first-build', '1') as id`, [learner])
  ));
});

describe('certificates for (migration 0023)', () => {
  it('the parent and the class’s teacher may print; others get nothing', async () => {
    expect((await forAward(PARENT)).map((r) => r.badge_id)).toEqual(['first-build']);
    expect((await forAward(TEACHER)).map((r) => r.badge_id)).toEqual(['first-build']);
    expect(await forAward(STRANGER)).toEqual([]);
    expect(await forAward(OTHER_TEACHER)).toEqual([]);
  });

  it('the encrypted name comes only with the name consent', async () => {
    expect((await forAward(PARENT))[0]?.certificate_name).toBeNull();
    await t.service(`select public.set_certificate_name($1, $2, $3, 1, '1.0')`, [
      learner,
      PARENT,
      NAME
    ]);
    expect([...((await forAward(PARENT))[0]?.certificate_name ?? [])]).toEqual([1, 2, 3]);
    await t.as(PARENT, `select public.withdraw_consent($1, 'name')`, [learner]);
    expect((await forAward(PARENT))[0]?.certificate_name).toBeNull();
  });

  it('a class batch is for its own staff, one badge or all; revoked badges never', async () => {
    const batch = (by: string, badge: string | null = null) =>
      t.service<{ badge_id: string; language: string }>(
        `select badge_id, language from public.certificates_for($1, null, $2, $3)`,
        [by, cls, badge]
      );
    expect(await batch(TEACHER)).toEqual([{ badge_id: 'first-build', language: 'zu' }]);
    expect(await batch(TEACHER, 'lever-master')).toEqual([]);
    await expect(batch(OTHER_TEACHER)).rejects.toThrow(/only the class/);
    await t.as(TEACHER, `select public.revoke_badge($1)`, [award]);
    expect(await batch(TEACHER)).toEqual([]);
    await expect(
      t.as(TEACHER, `select * from public.certificates_for($1, $2)`, [TEACHER, award])
    ).rejects.toThrow(/permission denied/);
  });
});

describe('certificates as a module (migration 0182, modules MOD-14, MOD-15)', () => {
  it('no new certificate while off; one already issued can be printed again', async () => {
    const OWNER = '00000000-0000-4000-8000-000000000041';
    await t.owner(`insert into auth.users (id, email) values ($1, 'owner@example.org')`, [OWNER]);
    await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [cls, learner]
    );
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.classes where id = $1`, [
        cls
      ])
    );
    const set = (state: string) =>
      t.as(OWNER, `select public.set_module_org_setting($1, 'certificates', $2, $3)`, [
        org,
        state,
        'Not in this school’s package'
      ]);
    await set('off');
    expect(await forAward(PARENT)).toEqual([]);
    await expect(
      t.service(`select public.issue_certificate_code($1, 'Sizwe Primary')`, [award])
    ).rejects.toThrow(/not switched on/);
    await set('default');
    await t.service(`select public.issue_certificate_code($1, 'Sizwe Primary')`, [award]);
    await set('off');
    expect((await forAward(PARENT)).map((r) => r.badge_id)).toEqual(['first-build']);
  });
});

describe('names on certificates as a sub-switch (migration 0452, modules MOD-g4ad)', () => {
  it('prints without the name while names are off, for the platform or the school, and keeps it', async () => {
    await t.service(`select public.set_certificate_name($1, $2, $3, 1, '1.0')`, [
      learner,
      PARENT,
      NAME
    ]);
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [cls, learner]
    );
    const named = async () => (await forAward(PARENT))[0]?.certificate_name ?? null;
    expect(await named()).not.toBeNull();
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('certificates.names', 'platform', false, 'Names paused for testing')`
    );
    // The certificate still prints, with the blank name line.
    expect((await forAward(PARENT)).map((r) => r.badge_id)).toEqual(['first-build']);
    expect(await named()).toBeNull();
    await t.owner(`delete from public.module_sub_values where sub = 'certificates.names'`);
    expect([...((await named()) ?? [])]).toEqual([1, 2, 3]);
    // Off for this school only.
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.classes where id = $1`, [
        cls
      ])
    );
    await t.owner(
      `insert into public.module_sub_values (sub, level, organisation_id, is_on, reason)
       values ('certificates.names', 'organisation', $1, false, 'This school prints without names')`,
      [org]
    );
    expect(await named()).toBeNull();
    // The stored name is kept.
    expect(
      await t.owner<{ kept: boolean }>(
        `select certificate_name is not null as kept from public.learners where id = $1`,
        [learner]
      )
    ).toEqual([{ kept: true }]);
  });
});

describe('certificates per day per organisation (migration 0548, modules MOD-g4bn)', () => {
  it('past the school’s day a new code is refused; the badge stays and other schools and families go on', async () => {
    const OWNER = '00000000-0000-4000-8000-000000000041';
    await t.owner(`insert into auth.users (id, email) values ($1, 'owner@example.org')`, [OWNER]);
    await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
    await t.owner(
      `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
      [cls, learner]
    );
    const { org } = await one(
      t.owner<{ org: string }>(`select organisation_id as org from public.classes where id = $1`, [
        cls
      ])
    );
    const setLimit = (level: string, o: string | null, value: number) =>
      t.as(
        OWNER,
        `select public.set_module_limit('certificates.per_day', $1, null, $2, null, null, $3,
           'Testing certificates per day')`,
        [level, o, value]
      );
    const issue = (a: string) =>
      t.service(`select public.issue_certificate_code($1, 'Sizwe Primary')`, [a]);
    const another = async (badge: string, who = learner) =>
      (
        await one(
          t.service<{ id: string }>(`select public.award_badge($1, $2, '1') as id`, [who, badge])
        )
      ).id;

    // The default changes nothing.
    await issue(award);
    await setLimit('organisation', org, 2);
    const second = await another('lever-master');
    await issue(second);
    const third = await another('robot-coder');
    await expect(issue(third)).rejects.toThrow(/2 new certificates for today/);
    // The badge is still awarded; the code already made still prints.
    expect((await forAward(PARENT)).map((r) => r.badge_id)).toEqual(['first-build']);

    // A learner with no school or club is never limited, even with the platform at 0.
    await setLimit('platform', null, 0);
    const { enrol_token } = await one(
      t.as<{ enrol_token: string }>(
        TEACHER,
        `select enrol_token from public.classes where id = $1`,
        [cls]
      )
    );
    const { id: other } = await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Sipho M', 4, 'robot', 'zu', '1.0', 'male') as id`,
        [enrol_token]
      )
    );
    // Out of every class, Sipho learns with the family only.
    await t.owner(`delete from public.class_learners where learner_id = $1`, [other]);
    await issue(await another('first-build', other));

    // Back above the day's count, the school's next certificate is made.
    await setLimit('platform', null, 10000);
    await setLimit('organisation', org, 3);
    await issue(third);
  });

  it('is declared in the register with its bounds', async () => {
    const [row] = await t.owner<{ dflt: string; floor: string; ceiling: string; win: string }>(
      `select dflt, floor, ceiling, win from public.module_limits where id = 'certificates.per_day'`
    );
    expect(row).toMatchObject({ win: 'day' });
    expect([Number(row?.dflt), Number(row?.floor), Number(row?.ceiling)]).toEqual([
      10000, 0, 10000
    ]);
  });
});
