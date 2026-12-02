// Junior step 7b (migration 0031): Grade R learners, an R–2 class band, and teachers'
// observations against CAPS codes, readable by the class's teachers and the child's guardians.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const OTHER_PARENT = '00000000-0000-4000-8000-000000000022';
const NOTICE = '1.0';

let t: TestDb;
const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function gradeRClass() {
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.create_class($1, 'Grade R Bees', 'R-2', 'zu') as id`,
      [org]
    )
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  const { id: learner } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Bee', 0, 'robot', 'zu', $2, 'female') as id`,
      [enrol_token, NOTICE]
    )
  );
  return { cls, learner };
}

const observe = (
  who: string,
  cls: string,
  learner: string,
  over: { id?: string; code?: string; seen?: boolean; level?: number | null; on?: string } = {}
) =>
  t.as(who, `select public.record_observation($1, $2, $3, $4, $5, $6, $7::date)`, [
    over.id ?? 'a'.repeat(64),
    cls,
    learner,
    over.code ?? 'C.3',
    over.seen ?? true,
    over.level ?? null,
    over.on ?? new Date().toISOString().slice(0, 10)
  ]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other.teacher@example.org',
    [PARENT]: 'parent@example.org',
    [OTHER_PARENT]: 'other.parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
});

describe('Junior observations (migration 0031)', () => {
  it('a Grade R learner can be enrolled in an R–2 class', async () => {
    const { learner } = await gradeRClass();
    const [row] = await t.owner<{ grade: number }>(
      `select grade from public.learners where id = $1`,
      [learner]
    );
    expect(row?.grade).toBe(0);
  });

  it('the class teacher records "seen", with an optional level; repeats are harmless', async () => {
    const { cls, learner } = await gradeRClass();
    await observe(TEACHER, cls, learner, { level: 5 });
    await observe(TEACHER, cls, learner, { level: 5 }); // the same id again: nothing new
    await observe(TEACHER, cls, learner, { id: 'b'.repeat(64), code: 'C.4', seen: false });
    const rows = await t.as<{ code: string; seen: boolean; level: number | null }>(
      TEACHER,
      `select code, seen, level from public.junior_observations order by code`
    );
    expect(rows).toEqual([
      { code: 'C.3', seen: true, level: 5 },
      { code: 'C.4', seen: false, level: null }
    ]);
  });

  it('refuses other teachers, learners outside the class, bad levels and future dates', async () => {
    const { cls, learner } = await gradeRClass();
    await expect(observe(OTHER_TEACHER, cls, learner)).rejects.toThrow(/class's teacher/);
    await expect(observe(TEACHER, cls, '00000000-0000-4000-8000-0000000000ff')).rejects.toThrow(
      /not in this class/
    );
    await expect(observe(TEACHER, cls, learner, { level: 9 })).rejects.toThrow(/1 to 7/);
    await expect(observe(TEACHER, cls, learner, { seen: false, level: 3 })).rejects.toThrow(
      /only for something seen/
    );
    await expect(observe(TEACHER, cls, learner, { on: '2999-01-01' })).rejects.toThrow(
      /not the future/
    );
    await expect(observe(TEACHER, cls, learner, { code: 'X.1' })).rejects.toThrow();
  });

  it("the child's guardian reads them; another parent and another teacher see nothing", async () => {
    const { cls, learner } = await gradeRClass();
    await observe(TEACHER, cls, learner);
    expect(await t.as(PARENT, `select code from public.junior_observations`)).toHaveLength(1);
    expect(await t.as(OTHER_PARENT, `select code from public.junior_observations`)).toHaveLength(0);
    expect(await t.as(OTHER_TEACHER, `select code from public.junior_observations`)).toHaveLength(
      0
    );
  });

  it('withdrawing the class consent stops new observations; withdrawing the record consent deletes them', async () => {
    const { cls, learner } = await gradeRClass();
    await observe(TEACHER, cls, learner);
    await t.as(PARENT, `select public.withdraw_consent($1, 'class', $2)`, [learner, cls]);
    await expect(observe(TEACHER, cls, learner, { id: 'c'.repeat(64) })).rejects.toThrow(
      /not in this class/
    );
    // The record consent withdrawn: the learner and everything recorded about them goes.
    await t.as(PARENT, `select public.withdraw_consent($1, 'record', null)`, [learner]);
    expect(await t.owner(`select id from public.junior_observations`)).toHaveLength(0);
  });
});
