// Parent engagement PE-f3 (migration 0069, spec PE-20): parent statistics into impact reporting.
// Counts only; the Try at home counter is anonymous.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const ROOT = '00000000-0000-4000-8000-000000000041';
const ANALYST = '00000000-0000-4000-8000-000000000043';
let t: TestDb;
let bee: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
type Row = {
  measure: string;
  item: string | null;
  kind: string | null;
  grade: number | null;
  value: number;
};
const rows = (measure: string) =>
  t.owner<Row>(
    `select measure, item, kind, grade, value::int as value from public.stats_daily
      where measure = $1 order by item nulls first, kind nulls first`,
    [measure]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [ROOT]: 'root@example.org',
    [ANALYST]: 'analyst@example.org'
  });
  for (const u of [TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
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
  await t.as(ROOT, `select public.grant_role($1, 'reports')`, [ANALYST]);
});

describe('parent statistics (PE-20)', () => {
  it('counts Try at home pages opened, anonymously, and refuses nonsense', async () => {
    for (let i = 0; i < 3; i++) {
      await t.anon(`select public.count_home_view('p1-crank-01', 'en')`);
    }
    await t.anon(`select public.count_home_view('p1-crank-01', 'zu')`);
    const bad = await one(
      t.anon<{ ok: boolean }>(`select public.count_home_view('../etc', 'en') as ok`)
    );
    expect(bad.ok).toBe(false);
    await expect(t.anon(`select * from public.home_views`)).rejects.toThrow();
    await t.service(`select public.build_stats()`);
    const views = await t.owner<{ language: string; value: number }>(
      `select language, value::int as value from public.stats_daily
        where measure = 'home_views' order by language`
    );
    expect(views).toEqual([
      { language: 'en', value: 3 },
      { language: 'zu', value: 1 }
    ]);
  });

  it('counts messages, replies, deliveries, badges, Showcase answers, opt-outs and channels', async () => {
    await t.as(
      PARENT,
      `select public.save_parent_settings(array['whatsapp','inbox']::public.parent_channel[], 6, false, '+27821234567', '1.0')`
    );
    await t.as(
      PARENT,
      `select public.save_parent_settings(array['inbox']::public.parent_channel[], 6, false, null, '1.0')`
    );
    const { id: q } = await one(
      t.owner<{ id: string }>(
        `insert into public.parent_messages (user_id, kind, learner_id, lesson_id, body)
         values ($1, 'question', $2, 'p1-crank-01', 'What did the crank do?') returning id`,
        [PARENT, bee]
      )
    );
    await t.owner(
      `insert into public.parent_deliveries (message_id, channel, status, sent_at)
       values ($1, 'whatsapp', 'delivered', now())`,
      [q]
    );
    await t.as(PARENT, `select public.reply_parent_message($1, 'did_it')`, [q]);
    await t.as(PARENT, `select public.parent_home_built('p1-crank-01')`);
    await t.as(PARENT, `select public.parent_showcase(true, false)`);
    await t.service(`select public.build_stats()`);
    // Built twice in a day: the same counts, not double.
    await t.service(`select public.build_stats()`);

    const messages = await rows('parent_messages');
    expect(messages.map((r) => [r.kind, r.grade, r.value])).toEqual(
      expect.arrayContaining([['question', 4, 1]])
    );
    expect((await rows('parent_replies')).map((r) => [r.kind, r.grade, r.value])).toEqual([
      ['did_it', 4, 1]
    ]);
    expect((await rows('parent_deliveries')).map((r) => [r.item, r.kind, r.value])).toEqual([
      ['delivered', 'whatsapp', 1]
    ]);
    expect((await rows('parent_badges')).map((r) => [r.item, r.value])).toEqual([
      ['home-builder', 1],
      ['showcase-supporter', 1]
    ]);
    expect((await rows('parent_showcases')).map((r) => [r.kind, r.value])).toEqual([
      ['not_enjoyed', 1]
    ]);
    expect((await rows('parent_opt_outs')).map((r) => [r.kind, r.value])).toEqual([
      ['whatsapp', 1]
    ]);
    expect((await rows('parents_opted_in')).map((r) => [r.kind, r.value])).toEqual([['inbox', 1]]);
    expect((await rows('parents_reached')).map((r) => r.value)).toEqual([1]);
    // Never a person: no user or learner column, and the parent's facts only.
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'stats_daily'`
    );
    expect(cols.map((c) => c.column_name)).not.toContain('user_id');

    // Reports: people reached per whole month; channels as a snapshot; small groups hidden.
    const month = new Date().toISOString().slice(0, 7);
    await expect(
      t.as(
        ANALYST,
        `select * from public.stats_cells('parents_reached', $1::date + 1, $1::date + 3)`,
        [`${month}-01`]
      )
    ).rejects.toThrow(/whole month/);
    const cells = await t.as<{ value: number | null; suppressed: boolean }>(
      ANALYST,
      `select value, suppressed from public.stats_cells('parents_opted_in', current_date - 30, current_date)`
    );
    expect(cells).toEqual([{ value: null, suppressed: true }]);
  });
});
