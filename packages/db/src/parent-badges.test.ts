// Parent engagement PE-f part 1 (migration 0067): parent badges earned on trust, shown on the
// parent's account and the child's page, shared on a public page only while the parent wants.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OTHER = '00000000-0000-4000-8000-000000000031';
const ROOT = '00000000-0000-4000-8000-000000000041';
const OWNER = '00000000-0000-4000-8000-000000000042';
let t: TestDb;
let bee: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
type Mine = {
  is_parent: boolean;
  badges: { badge_id: string; share_code: string | null; share_name: string | null }[];
  did_it: number;
  home_builds: number;
  showcase: { went: boolean; enjoyed: boolean | null } | null;
};
const mine = async (who = PARENT) =>
  (await one(t.as<{ m: Mine }>(who, `select public.my_parent_badges() as m`))).m;
const ids = async () => (await mine()).badges.map((b) => b.badge_id);
const question = (at: string) =>
  one(
    t.owner<{ id: string }>(
      `insert into public.parent_messages (user_id, kind, learner_id, lesson_id, body, created_at)
       values ($1, 'question', $2, 'p1-crank-01', 'What did the crank do?', $3::timestamptz)
       returning id`,
      [PARENT, bee, at]
    )
  ).then((r) => r.id);
const reply = (id: string, r: string) =>
  t.owner(
    `update public.parent_messages set reply = $2::public.parent_reply, replied_at = now()
      where id = $1`,
    [id, r]
  );
async function asLearner<T = Record<string, unknown>>(id: string, sql: string) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: id, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OTHER]: 'other@example.org',
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org'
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
  ({ id: bee } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Bee', 4, 'robot', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
  await t.service('select public.bootstrap_super_admin($1)', [ROOT]);
  await t.as(ROOT, "select public.grant_role($1,'owner')", [OWNER]);
});

describe('parent badges (PE-18)', () => {
  it('Curious parent after four *We did it*, with a note in the inbox', async () => {
    for (let i = 0; i < 4; i++) {
      const q = await question(`2027-01-${String(9 + i * 7).padStart(2, '0')}T08:00:00Z`);
      await reply(q, i === 0 ? 'not_yet' : 'did_it');
    }
    expect(await ids()).toEqual([]);
    expect((await mine()).did_it).toBe(3);
    await reply(await question('2027-02-06T08:00:00Z'), 'did_it');
    expect(await ids()).toEqual(['curious-parent']);
    const notes = await t.owner<{ body: string }>(
      `select body from public.parent_messages where kind = 'badge'`
    );
    expect(notes).toEqual([{ body: 'curious-parent' }]);
  });

  it('Family Lookout: "We built it together" on the Family lock box page (cyber CY-13)', async () => {
    expect(
      (
        await one(
          t.as<{ n: string[] }>(PARENT, `select public.parent_home_built('p2-lockbox-01') as n`)
        )
      ).n
    ).toEqual(['family-lookout', 'home-builder']);
    expect((await ids()).sort()).toEqual(['family-lookout', 'home-builder']);
    const notes = await t.owner<{ body: string }>(
      `select body from public.parent_messages where user_id = $1 and kind = 'badge' order by body`,
      [PARENT]
    );
    expect(notes).toEqual([{ body: 'family-lookout' }, { body: 'home-builder' }]);
  });

  it('Home builder and Showcase supporter are ticked by the parent, on trust', async () => {
    expect(
      (
        await one(
          t.as<{ n: string[] }>(PARENT, `select public.parent_home_built('p1-crank-01') as n`)
        )
      ).n
    ).toEqual(['home-builder']);
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    expect((await mine()).home_builds).toBe(1);
    await t.as(PARENT, `select public.parent_showcase(false, true)`);
    expect(await ids()).toEqual(['home-builder']);
    expect((await mine()).showcase).toEqual({ went: false, enjoyed: null });
    await t.as(PARENT, `select public.parent_showcase(true, true)`);
    expect(await ids()).toEqual(['home-builder', 'showcase-supporter']);
    expect((await mine()).showcase).toEqual({ went: true, enjoyed: true });
    // Only parents tick.
    await expect(t.as(OTHER, `select public.parent_home_built('p1-crank-01')`)).rejects.toThrow(
      /only a parent/
    );
    await expect(t.as(OTHER, `select public.parent_showcase(true, null)`)).rejects.toThrow(
      /only a parent/
    );
    expect((await mine(OTHER)).is_parent).toBe(false);
  });

  it('Steady supporter: all but two of a school term’s questions, once the term ends', async () => {
    await expect(
      t.as(PARENT, `select public.school_term_save(2027, 1, '2027-01-14', '2027-03-27')`)
    ).rejects.toThrow(/owner or communications/);
    await t.as(OWNER, `select public.school_term_save(2027, 1, '2027-01-14', '2027-03-27')`);
    await expect(
      t.as(OWNER, `select public.school_term_save(2027, 2, '2027-03-20', '2027-06-20')`)
    ).rejects.toThrow(/overlap/);
    // Seven questions in the term, five answered (Not yet counts as an answer).
    for (let i = 0; i < 7; i++) {
      const day = new Date(Date.UTC(2027, 0, 16 + i * 7, 8)).toISOString();
      const q = await question(day);
      if (i < 5) await reply(q, i % 2 ? 'not_yet' : 'did_it');
    }
    // Pretend the term is over by moving it into the past.
    await t.owner(
      `update public.school_terms set year = year - 3, starts = starts - interval '3 years', ends = ends - interval '3 years'`
    );
    expect(await ids()).not.toContain('steady-supporter');
    await t.owner(`update public.parent_messages set created_at = created_at - interval '3 years'`);
    expect(await ids()).toContain('steady-supporter');
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'terms.save'`
    );
    expect(audit).toHaveLength(1);
  });

  it('not Steady supporter with three missed, or fewer than five questions', async () => {
    await t.as(OWNER, `select public.school_term_save(2024, 1, '2024-01-17', '2024-03-20')`);
    for (let i = 0; i < 6; i++) {
      const q = await question(new Date(Date.UTC(2024, 0, 20 + i * 7, 8)).toISOString());
      if (i < 3) await reply(q, 'did_it');
    }
    expect(await ids()).not.toContain('steady-supporter');
    await t.owner(`delete from public.parent_messages`);
    for (let i = 0; i < 4; i++) {
      await reply(await question(new Date(Date.UTC(2024, 0, 20 + i * 7, 8)).toISOString()), 'help');
    }
    expect(await ids()).not.toContain('steady-supporter');
  });

  it('shares on a public page with the typed name, and stops at once', async () => {
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    await expect(
      t.as(PARENT, `select public.parent_badge_share('curious-parent', null)`)
    ).rejects.toThrow(/not earned/);
    const { code } = await one(
      t.as<{ code: string }>(
        PARENT,
        `select public.parent_badge_share('home-builder', ' Thandi M ') as code`
      )
    );
    expect(code).toMatch(/^[0-9a-f]{16}$/);
    const shared = () =>
      t.anon<{ badge_id: string; share_name: string | null }>(
        `select badge_id, share_name from public.shared_parent_badge($1)`,
        [code]
      );
    expect(await shared()).toEqual([{ badge_id: 'home-builder', share_name: 'Thandi M' }]);
    // Sharing again keeps the link and can drop the name.
    const again = await one(
      t.as<{ code: string }>(PARENT, `select public.parent_badge_share('home-builder', '') as code`)
    );
    expect(again.code).toBe(code);
    expect((await shared())[0]?.share_name).toBeNull();
    await t.as(PARENT, `select public.parent_badge_unshare('home-builder')`);
    expect(await shared()).toEqual([]);
    expect((await mine()).badges[0]).toMatchObject({ share_code: null, share_name: null });
    // Nobody else can share or stop sharing it.
    await expect(
      t.as(OTHER, `select public.parent_badge_share('home-builder', 'X')`)
    ).rejects.toThrow(/not earned/);
  });

  it('shares nothing while the badge sharing sub-switch is off, and deletes nothing (MOD-g4g)', async () => {
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    const { code } = await one(
      t.as<{ code: string }>(
        PARENT,
        `select public.parent_badge_share('home-builder', 'Thandi') as code`
      )
    );
    const shared = () =>
      t.anon<{ badge_id: string }>(`select badge_id from public.shared_parent_badge($1)`, [code]);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('parent_engagement.badge_sharing', 'platform', false, 'Sharing paused for testing')`
    );
    expect(await shared()).toEqual([]);
    await expect(
      t.as(PARENT, `select public.parent_badge_share('home-builder', 'Thandi')`)
    ).rejects.toThrow(/switched off/);
    // The share is kept, and stopping sharing still works.
    expect((await mine()).badges[0]).toMatchObject({ share_code: code });
    await t.owner(
      `delete from public.module_sub_values where sub = 'parent_engagement.badge_sharing'`
    );
    expect(await shared()).toEqual([{ badge_id: 'home-builder' }]);
  });

  it('awards nothing new while parent badges are off, keeps earned ones and catches up (MOD-g4aa)', async () => {
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    expect(await ids()).toEqual(['home-builder']);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('parent_engagement.parent_badges', 'platform', false, 'Badges paused for testing')`
    );
    // The tick is kept, but no badge and no inbox note come of it.
    expect(await t.as(PARENT, `select public.parent_home_built('p2-lockbox-01') as b`)).toEqual([
      { b: [] }
    ]);
    expect(await ids()).toEqual(['home-builder']);
    expect((await mine()).home_builds).toBe(2);
    const notes = () =>
      t.owner<{ body: string }>(
        `select body from public.parent_messages where user_id = $1 and kind = 'badge' order by body`,
        [PARENT]
      );
    expect(await notes()).toEqual([{ body: 'home-builder' }]);
    // On again, the next award gives the badge earned meanwhile.
    await t.owner(
      `delete from public.module_sub_values where sub = 'parent_engagement.parent_badges'`
    );
    await t.as(PARENT, `select public.parent_showcase(false, null)`);
    expect((await ids()).sort()).toEqual(['family-lookout', 'home-builder']);
    expect(await notes()).toEqual([{ body: 'family-lookout' }, { body: 'home-builder' }]);
  });

  it('takes no Home builder tick while Try at home is off, and keeps the badge (MOD-g4j)', async () => {
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('parent_engagement.try_at_home', 'platform', false, 'Try at home paused for testing')`
    );
    await expect(t.as(PARENT, `select public.parent_home_built('p2-lockbox-01')`)).rejects.toThrow(
      /switched off/
    );
    expect((await mine()).home_builds).toBe(1);
    expect(await ids()).toContain('home-builder');
    await t.owner(
      `delete from public.module_sub_values where sub = 'parent_engagement.try_at_home'`
    );
    await t.as(PARENT, `select public.parent_home_built('p2-lockbox-01')`);
    expect((await mine()).home_builds).toBe(2);
  });

  it('the child sees their grown-up’s badges, never a name; tables stay closed', async () => {
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    await t.as(PARENT, `select public.parent_badge_share('home-builder', 'Thandi')`);
    const rows = await asLearner<Record<string, unknown>>(
      bee,
      `select * from public.grown_up_badges()`
    );
    expect(rows.map((r) => r['badge_id'])).toEqual(['home-builder']);
    expect(Object.keys(rows[0] ?? {})).toEqual(['badge_id', 'awarded_at']);
    await expect(t.as(PARENT, `select * from public.parent_badge_awards`)).rejects.toThrow();
    await expect(t.anon(`select * from public.parent_showcases`)).rejects.toThrow();
    await expect(t.anon(`select public.my_parent_badges()`)).rejects.toThrow();
  });
});
