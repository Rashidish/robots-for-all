// Newsletter NL-a1 (migration 0124): the News page reads published issues only, a learner gets
// the child edition only, and the child edition can't carry a sponsor or a link off the site.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const NOTICE = '1.0';
let t: TestDb;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
async function asLearner<T = Record<string, unknown>>(who: string, sql: string) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const edition = (title: string, blocks: unknown[]) => JSON.stringify({ en: { title, blocks } });
async function issue(
  month: string,
  status: string,
  adult: string,
  child: string,
  published = status === 'published' ? '2026-12-01T08:00:00Z' : null
) {
  await t.owner(
    `insert into public.newsletter_issues (month, status, adult, child, published_at)
     values ($1, $2, $3::jsonb, $4::jsonb, $5)`,
    [month, status, adult, child, published]
  );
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
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi', 5, 'robot', 'en', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  ));
});

describe('the News page (NL-0)', () => {
  it('gives adults the adult edition and learners the child edition, published issues only', async () => {
    await issue(
      '2026-12',
      'published',
      edition('December for teachers', [{ type: 'text', text: 'Courses open' }]),
      edition('December for you', [{ type: 'button', text: 'Try it', href: '/code/' }])
    );
    await issue('2027-01', 'approved', edition('Not yet', []), edition('Not yet', []));
    const adult = await t.as<{ title: string; edition: string }>(
      PARENT,
      `select title, edition from public.news_issues('en')`
    );
    expect(adult).toEqual([{ title: 'December for teachers', edition: 'adult' }]);
    const child = await asLearner<{ title: string; edition: string; blocks: unknown[] }>(
      learner,
      `select title, edition, blocks from public.news_issues('zu')`
    );
    expect(child).toEqual([
      {
        title: 'December for you',
        edition: 'child',
        blocks: [{ type: 'button', text: 'Try it', href: '/code/' }]
      }
    ]);
    const latest = await asLearner<{ at: string }>(learner, `select public.news_latest() as at`);
    expect(latest[0]?.at).toBeTruthy();
  });

  it('gives learners nothing while the child edition is switched off (MOD-g4q)', async () => {
    await issue(
      '2026-12',
      'published',
      edition('December for teachers', []),
      edition('December for you', [])
    );
    await t.owner(
      `insert into public.module_sub_values (sub, level, is_on, reason)
       values ('newsletter.child_edition', 'platform', false, 'Paused for testing')`
    );
    expect(await asLearner(learner, `select title from public.news_issues('en')`)).toEqual([]);
    const latest = await asLearner<{ at: string | null }>(
      learner,
      `select public.news_latest() as at`
    );
    expect(latest[0]?.at).toBeNull();
    expect(await t.as(PARENT, `select title from public.news_issues('en')`)).toEqual([
      { title: 'December for teachers' }
    ]);
    await t.owner(`delete from public.module_sub_values where sub = 'newsletter.child_edition'`);
    expect(await asLearner(learner, `select title from public.news_issues('en')`)).toEqual([
      { title: 'December for you' }
    ]);
  });

  it('is for signed-in people only, and nobody reads the table directly', async () => {
    await expect(t.anon(`select * from public.news_issues('en')`)).rejects.toThrow();
    await expect(t.as(PARENT, `select * from public.newsletter_issues`)).rejects.toThrow();
  });

  it('keeps sponsors and links off the site out of the child edition', async () => {
    const bad = [
      [{ type: 'sponsor', text: 'Brought to you by' }],
      [{ type: 'button', text: 'Shop', href: 'https://shop.example.com/' }],
      [{ type: 'items', items: [{ text: 'x', href: '//example.com/' }] }],
      [{ type: 'picture', src: '/a.png' }]
    ];
    for (const blocks of bad) {
      await expect(
        issue('2026-11', 'draft', edition('ok', []), edition('child', blocks))
      ).rejects.toThrow(/newsletter_child_ok/);
    }
    // Adults may follow a link elsewhere and see a sponsor line (the switch comes with NL-c).
    await issue(
      '2026-11',
      'draft',
      edition('adult', [
        { type: 'sponsor', text: 'Thanks to' },
        { type: 'button', text: 'Read', href: 'https://www.education.gov.za/' }
      ]),
      edition('child', [])
    );
  });
});
