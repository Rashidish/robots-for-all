// Who may open the AI Lab camera trainer (migration 0321; AI Lab AI-13, lawyer review §3.8): the
// `ai_lab_camera` legal switch, the module, a teacher's (or family parent's) class switch and a
// parent's consent for children; adults once the switch is on; signed-out people sign in first.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000022';
const OWNER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let cls: string;
let thandi: string;
let family: string;
let lulu: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = async (who: string, sql: string, params: unknown[] = []) =>
  (await one(t.as<{ id: string }>(who, sql, params))).id;

async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  params: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}
const learnerWhy = async (who: string) =>
  (await one(asLearner<{ why: string | null }>(who, `select public.ai_camera_check() as why`))).why;
const adultWhy = async (who: string) =>
  (await one(t.as<{ why: string | null }>(who, `select public.ai_camera_check() as why`))).why;

const switchOn = async () => {
  await t.as(OWNER, `select public.record_legal_signoff('ai_lab_camera', $1)`, [
    'A lawyer confirmed the camera trainer and its consent wording.'
  ]);
  await t.as(OWNER, `select public.set_legal_switch('ai_lab_camera', true)`);
};

beforeEach(async () => {
  t = await TestDb.create({
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org',
    [OWNER]: 'owner@example.org'
  });
  for (const u of [TEACHER, PARENT, STRANGER, OWNER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
  const org = await id(
    TEACHER,
    `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
  );
  cls = await id(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [org]);
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  thandi = await id(
    PARENT,
    `select public.enrol_child($1, 'Thandi', 5, 'robot', 'en', '1.0', 'female') as id`,
    [enrol_token]
  );
  await t.owner(
    `insert into public.class_learners (class_id, learner_id) values ($1, $2) on conflict do nothing`,
    [cls, thandi]
  );
  family = await id(PARENT, `select public.create_family_group('en') as id`);
  lulu = await id(
    PARENT,
    `select public.enrol_into_family('Lulu', 4, 'robot', 'en', '1.0', 'female', '7-9') as id`
  );
});

describe('the camera trainer (migration 0321)', () => {
  it('is closed to everyone while the legal switch is off; consent cannot be given yet', async () => {
    expect(await t.anon(`select public.ai_camera_check() as why`)).toEqual([{ why: 'switch' }]);
    expect(await adultWhy(TEACHER)).toBe('switch');
    expect(await learnerWhy(thandi)).toBe('switch');
    await expect(
      t.as(PARENT, `select public.set_ai_camera_consent($1, true, '1.0')`, [thandi])
    ).rejects.toThrow(/not open yet/);
  });

  it('with the switch on: adults may, signed-out people sign in first', async () => {
    await switchOn();
    expect(await adultWhy(TEACHER)).toBeNull();
    expect(await adultWhy(STRANGER)).toBeNull();
    expect(await t.anon(`select public.ai_camera_check() as why`)).toEqual([{ why: 'sign_in' }]);
  });

  it('a child needs the teacher’s class switch and a parent’s consent, in that order', async () => {
    await switchOn();
    expect(await learnerWhy(thandi)).toBe('teacher');
    // Only the class's staff switch it; audited.
    for (const u of [PARENT, STRANGER])
      await expect(t.as(u, `select public.set_class_ai_camera($1, true)`, [cls])).rejects.toThrow(
        /teachers and coaches/
      );
    await t.as(TEACHER, `select public.set_class_ai_camera($1, true)`, [cls]);
    expect(
      await t.owner(`select after from public.audit_log where action = 'classes.ai_camera'`)
    ).toEqual([{ after: { on: true } }]);
    expect(await learnerWhy(thandi)).toBe('consent');
    // Only the child's parent consents, to the wording in use now.
    await expect(
      t.as(STRANGER, `select public.set_ai_camera_consent($1, true, '1.0')`, [thandi])
    ).rejects.toThrow(/parent or guardian/);
    await expect(
      t.as(PARENT, `select public.set_ai_camera_consent($1, true, '0.9')`, [thandi])
    ).rejects.toThrow(/wording has changed/);
    await t.as(PARENT, `select public.set_ai_camera_consent($1, true, '1.0')`, [thandi]);
    expect(await learnerWhy(thandi)).toBeNull();
    expect(
      await t.as(
        PARENT,
        `select learner_id, camera_on from public.my_children_ai_camera() order by 1`
      )
    ).toEqual(
      [
        { learner_id: thandi, camera_on: true },
        { learner_id: lulu, camera_on: false }
      ].sort((a, b) => a.learner_id.localeCompare(b.learner_id))
    );
    // The parent withdraws; the teacher switches off; the owner switches the whole thing off.
    await t.as(PARENT, `select public.set_ai_camera_consent($1, false, null)`, [thandi]);
    expect(await learnerWhy(thandi)).toBe('consent');
    await t.as(PARENT, `select public.set_ai_camera_consent($1, true, '1.0')`, [thandi]);
    await t.as(TEACHER, `select public.set_class_ai_camera($1, false)`, [cls]);
    expect(await learnerWhy(thandi)).toBe('teacher');
    await t.as(TEACHER, `select public.set_class_ai_camera($1, true)`, [cls]);
    await t.as(OWNER, `select public.set_legal_switch('ai_lab_camera', false)`);
    expect(await learnerWhy(thandi)).toBe('switch');
  });

  it('in a family group the parent switches it on for the group', async () => {
    await switchOn();
    expect(await learnerWhy(lulu)).toBe('teacher');
    await t.as(PARENT, `select public.set_class_ai_camera($1, true)`, [family]);
    await t.as(PARENT, `select public.set_ai_camera_consent($1, true, '1.0')`, [lulu]);
    expect(await learnerWhy(lulu)).toBeNull();
  });

  it('a learner cannot switch their class on or consent for themselves', async () => {
    await switchOn();
    await expect(
      asLearner(thandi, `select public.set_class_ai_camera($1, true)`, [cls])
    ).rejects.toThrow();
    await expect(
      asLearner(thandi, `select public.set_ai_camera_consent($1, true, '1.0')`, [thandi])
    ).rejects.toThrow();
  });
});
