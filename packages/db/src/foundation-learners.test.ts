// Foundations FO-b2 (migration 0163; docs/specs/foundations.md FO-7): a learner in a foundation's
// class sees the programme the class follows, with the foundation's name and branding and which
// lessons they have sent an answer sheet for; nothing while the legal switch is off.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const PARENT = '00000000-0000-4000-8000-000000000036';
const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const EDITOR = '00000000-0000-4000-8000-000000000032';
const FACILITATOR = '00000000-0000-4000-8000-000000000033';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const TEACHER = '00000000-0000-4000-8000-000000000035';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
};
const register = (opts?: { mfa?: boolean }) =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
         null, 'NPO-987-654', true) as id`,
      [],
      opts
    )
  ).then((r) => r.id);
const verify = (org: string) =>
  t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
const centre = (org: string, name = 'Soweto Centre') =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_foundation_centre($1, null, $2, 'Gauteng', 'township') as id`,
      [org, name]
    )
  ).then((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [EDITOR]: 'editor@example.org',
    [FACILITATOR]: 'facilitator@example.org',
    [VERIFIER]: 'verifier@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, EDITOR, FACILITATOR, TEACHER, PARENT])
    await t.as(u, `select public.touch_adult()`);
});

let learner = '';
async function asLearner<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  const claims = JSON.stringify({
    role: 'authenticated',
    kind: 'learner',
    learner_id: learner,
    sv: 1
  });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
  }
}

async function setUp() {
  await switchOn();
  const org = await register();
  await verify(org);
  const c1 = await centre(org);
  const k = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.create_centre_class($1, 'Saturday robots', '3-4', 'en') as id`,
      [c1]
    )
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(LEAD, `select enrol_token from public.classes where id = $1`, [
      k.id
    ])
  );
  ({ id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 4, 'rocket', 'en', '1.0', 'female') as id`,
      [enrol_token]
    )
  ));
  const p = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_foundation_programme($1, null, 'Robotics Year 1', '3-4', 'terms', 4) as id`,
      [org]
    )
  );
  await t.as(LEAD, `select public.set_programme_lessons($1, $2::jsonb)`, [
    p.id,
    JSON.stringify([
      { lesson_id: 'p1-crank-01', slot: 1, note: 'Facilitators only.' },
      { lesson_id: 'p1-gear-01', slot: 2 }
    ])
  ]);
  await t.as(LEAD, `select public.assign_programme($1, $2, null)`, [p.id, c1]);
  await t.as(LEAD, `select public.set_foundation_branding($1, null, '#005f73', null)`, [org]);
  return org;
}

describe('learners follow the programme (FO-b2, migration 0163)', () => {
  it('shows the class programme, the branding and what the learner has done, without notes', async () => {
    await setUp();
    await asLearner(
      `insert into public.sheet_records (id, learner_id, lesson_id, sheet_code, steps_done, i_can,
         built_working, recorded_at)
       values ($1, $2, 'p1-crank-01', 'p1-crank-01-81feed', 9, array[true, true], true, now())`,
      ['a'.repeat(32), learner]
    );
    const rows = await asLearner(`select * from public.my_foundation_programme()`);
    expect(rows).toEqual([
      {
        foundation: 'Ubuntu Robotics Trust',
        logo: null,
        colour: '#005f73',
        programme: 'Robotics Year 1',
        pacing: 'terms',
        step: 1,
        lesson_id: 'p1-crank-01',
        slot: 1,
        done: true,
        title: null
      },
      {
        foundation: 'Ubuntu Robotics Trust',
        logo: null,
        colour: '#005f73',
        programme: 'Robotics Year 1',
        pacing: 'terms',
        step: 2,
        lesson_id: 'p1-gear-01',
        slot: 2,
        done: false,
        title: null
      }
    ]);
  });

  it('shows nothing while the legal switch is off, or to adults', async () => {
    await setUp();
    await t.as(ROOT, `select public.set_legal_switch('foundations', false)`);
    expect(await asLearner(`select * from public.my_foundation_programme()`)).toEqual([]);
    await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
    expect(await t.as(PARENT, `select * from public.my_foundation_programme()`)).toEqual([]);
  });
});
