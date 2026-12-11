// Learner IDs and Staff IDs (migration 0074; assessment spec §4.6, §5.12): one each, for life,
// with a check character, never changed; the class list for the class's own staff only; the new
// Principal and DH roles.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learner: string;
let cls: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function enrol(token: string, name: string): Promise<string> {
  const { id } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, $2, 4, 'rocket', 'en', '1.1', 'female') as id`,
      [token, name]
    )
  );
  return id;
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [OTHER_TEACHER]: 'other@example.org',
    [PARENT]: 'parent@example.org'
  });
  for (const u of [TEACHER, OTHER_TEACHER, PARENT]) await t.as(u, `select public.touch_adult()`);
  const tokenFor = async (teacher: string, school: string, emis: string) => {
    const { id: org } = await one(
      t.as<{ id: string }>(
        teacher,
        `select public.register_organisation('school', $1, 'Limpopo', $2, null) as id`,
        [school, emis]
      )
    );
    const { id: c } = await one(
      t.as<{ id: string }>(
        teacher,
        `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`,
        [org]
      )
    );
    const { enrol_token } = await one(
      t.as<{ enrol_token: string }>(
        teacher,
        `select enrol_token from public.classes where id = $1`,
        [c]
      )
    );
    if (teacher === TEACHER) cls = c;
    return enrol_token;
  };
  learner = await enrol(await tokenFor(TEACHER, 'Sizwe Primary', '500123456'), 'Thandi R');
  await enrol(await tokenFor(OTHER_TEACHER, 'Hope Primary', '500123457'), 'Sipho M');
});

const ID_RE = /^RFA-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]$/;

describe('Learner IDs and Staff IDs (FR-L1, FR-L3)', () => {
  it('gives every learner and adult one well-formed, unique ID', async () => {
    const rows = await t.owner<{ learner_code: string; ok: boolean }>(
      `select learner_code, public.id_ok(learner_code, 'RFA') as ok from public.learners`
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.learner_code).toMatch(ID_RE);
      expect(r.ok).toBe(true);
    }
    expect(new Set(rows.map((r) => r.learner_code)).size).toBe(2);
    const staff = await t.owner<{ staff_code: string }>(`select staff_code from public.adults`);
    expect(staff).toHaveLength(3);
    for (const s of staff) expect(s.staff_code).toMatch(/^RFS-/);
    const mine = await one(
      t.as<{ code: string }>(TEACHER, `select public.my_staff_code() as code`)
    );
    expect(staff.map((s) => s.staff_code)).toContain(mine.code);
  });

  it('checks the check character, and never changes an ID', async () => {
    const [{ code }] = (await t.owner<{ code: string }>(
      `select learner_code as code from public.learners where id = $1`,
      [learner]
    )) as [{ code: string }];
    const wrong = code.slice(0, 5) + (code[5] === 'A' ? 'B' : 'A') + code.slice(6);
    expect(
      await t.owner(`select public.id_ok($1, 'RFA') as a, public.id_ok($2, 'RFA') as b`, [
        code,
        wrong
      ])
    ).toEqual([{ a: true, b: false }]);
    await expect(
      t.owner(`update public.learners set learner_code = $1 where id = $2`, [wrong, learner])
    ).rejects.toThrow();
    await expect(
      t.owner(
        `update public.learners set learner_code = public.new_person_id('RFA') where id = $1`,
        [learner]
      )
    ).rejects.toThrow(/never changes/);
  });
});

describe('the class list of Learner IDs (FR-L2)', () => {
  it('is for the class’s own staff only, with nicknames and no names', async () => {
    const list = await t.as<{ nickname: string; learner_code: string }>(
      TEACHER,
      `select nickname, learner_code from public.class_learner_ids($1)`,
      [cls]
    );
    expect(list).toHaveLength(1);
    expect(list[0]?.nickname).toBe('Thandi R');
    expect(list[0]?.learner_code).toMatch(ID_RE);
    await expect(
      t.as(OTHER_TEACHER, `select * from public.class_learner_ids($1)`, [cls])
    ).rejects.toThrow(/only the class/);
    await expect(
      t.as(PARENT, `select * from public.class_learner_ids($1)`, [cls])
    ).rejects.toThrow();
  });

  it('keeps making new IDs out of reach of app roles', async () => {
    await expect(t.as(TEACHER, `select public.new_person_id('RFA')`)).rejects.toThrow(
      /permission denied/
    );
  });
});

describe('Principal and DH roles (§5.1)', () => {
  it('exist as organisation roles', async () => {
    expect(
      await t.owner<{ r: string[] }>(`select enum_range(null::public.staff_role)::text[] as r`)
    ).toEqual([
      {
        r: [
          'admin',
          'teacher',
          'coach',
          'principal',
          'dh',
          'content_editor',
          'content_checker',
          'facilitator'
        ]
      }
    ]);
  });
});
