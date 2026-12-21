// The Build TB-d1 (migration 0327): learners from Grade 3 and signed-in adults read published
// learners' editions; Junior learners and visitors don't; drafts never show.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let enrol: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  args: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, args)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const child = async (name: string, grade: number) =>
  (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, $2, $3, 'robot', 'en', $4, 'female') as id`,
        [enrol, name, grade, NOTICE]
      )
    )
  ).id;
const learners = (line: string) => JSON.stringify({ en: { cover: { line } } });
async function issue(month: string, status: string, line: string | null, special = 0) {
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.newsletter_issues (month, special, status, adult, child, learners, published_at)
       values ($1, $2, $3, '{}'::jsonb, '{}'::jsonb, $4::jsonb, $5) returning id`,
      [
        month,
        special,
        status,
        line ? learners(line) : '{}',
        status === 'published' ? '2026-11-01T08:00:00Z' : null
      ]
    )
  );
  return id;
}

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org', [PARENT]: 'parent@example.org' });
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Mixed', 'mixed', 'en') as id`, [
      org
    ])
  );
  ({ enrol_token: enrol } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  ));
});

describe('reading The Build (TB-10 to TB-12)', () => {
  it('shelves published learners’ editions, numbered, newest first', async () => {
    const jan = await issue('2027-01', 'published', 'Robots on rhino patrol');
    await t.owner(
      `insert into public.newsletter_pictures (issue_id, slot, data_url, face, alt)
       values ($1, 'cover', 'data:image/jpeg;base64,AAAA', false, 'A cardboard robot')`,
      [jan]
    );
    await issue('2027-02', 'published', 'Robots that grow food');
    await issue('2027-02', 'published', 'The final', 1);
    await issue('2027-03', 'draft', 'Not yet');
    await issue('2026-12', 'published', null); // no learners' edition
    const learner = await child('Sipho', 5);
    const shelf = await asLearner<{
      month: string;
      special: number;
      number: number | null;
      cover_line: string;
      cover: string | null;
    }>(learner, `select month, special, number, cover_line, cover from public.build_shelf('en')`);
    expect(shelf.map((s) => [s.month, s.special, s.number, s.cover_line])).toEqual([
      ['2027-02', 1, null, 'The final'],
      ['2027-02', 0, 2, 'Robots that grow food'],
      ['2027-01', 0, 1, 'Robots on rhino patrol']
    ]);
    expect(shelf[2]?.cover).toBe('data:image/jpeg;base64,AAAA');

    const [{ r }] = (await asLearner<{ r: Record<string, unknown> }>(
      learner,
      `select public.build_issue('2027-01', 0, 'zu') as r`
    )) as [{ r: Record<string, unknown> }];
    expect(r).toMatchObject({
      month: '2027-01',
      number: 1,
      lang: 'en',
      learners: { cover: { line: 'Robots on rhino patrol' } },
      pictures: { cover: { src: 'data:image/jpeg;base64,AAAA', alt: 'A cardboard robot' } }
    });
    const draft = await asLearner<{ r: unknown }>(
      learner,
      `select public.build_issue('2027-03', 0, 'en') as r`
    );
    expect(draft[0]?.r).toBeNull();
  });

  it('is for learners from Grade 3 and adults, not Junior or visitors', async () => {
    await issue('2027-01', 'published', 'Robots on rhino patrol');
    const junior = await child('Ayanda', 2);
    await expect(asLearner(junior, `select * from public.build_shelf('en')`)).rejects.toThrow(
      /Grade 3/
    );
    const adult = await t.as<{ month: string }>(
      PARENT,
      `select month from public.build_shelf('en')`
    );
    expect(adult.map((a) => a.month)).toEqual(['2027-01']);
    await t.db.exec('set role anon');
    try {
      await expect(t.db.query(`select public.build_issue('2027-01', 0, 'en')`)).rejects.toThrow();
    } finally {
      await t.db.exec('reset role');
    }
  });
});
