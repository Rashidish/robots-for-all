// AI checks of lesson hand-ins (SUB-4a1, migration 0223; submissions §6.1): behind the ai_checks
// switch, only with the parent's own consent, under random run ids for the helper service only;
// the verdict is seen by whoever may see the hand-in.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const OTHER_TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let learner: string;
let other: string;
let classToken: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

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

const ID = 'a'.repeat(64);
const SHA = 'f'.repeat(64);
const handIn = (who: string, id = ID, files = 1) =>
  asLearner<{ v: number }>(
    who,
    `select public.hand_in($1, 'p2-mcu-01', now(), $2::jsonb, $3) as v`,
    [
      id,
      JSON.stringify([
        { type: 'notes', prompt: 'made', body: 'A robot that waves.' },
        { type: 'answer_sheet', sheet_code: 'p2-mcu-01-81feed' }
      ]),
      files
    ]
  );
const begin = (who: string, bytes = 1000, id = ID) =>
  asLearner<{ ticket: string }>(
    who,
    `select public.begin_upload($1, 'code', 8, 'application/json', $2, $3,
       '{"runs": true, "source": "editor"}'::jsonb) as ticket`,
    [id, bytes, SHA]
  );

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
    const { id: cls } = await one(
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
        [cls]
      )
    );
    return enrol_token;
  };
  classToken = await tokenFor(TEACHER, 'Sizwe Primary', '500123456');
  learner = await enrol(classToken, 'Thandi R');
  other = await enrol(await tokenFor(OTHER_TEACHER, 'Hope Primary', '500123457'), 'Sipho M');
});

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('ai_checks', $1)`, ['AI checks signed off']);
  await t.as(ROOT, `select public.set_legal_switch('ai_checks', true)`);
};
const consent = (who = PARENT, l = learner, on = true) =>
  t.as(who, `select public.set_ai_checks_consent($1, $2, '1.2')`, [l, on]);
interface Run {
  run_id: string;
  lesson: string;
  runs: boolean | null;
  notes: string[];
  code_key: string | null;
}
const take = () => t.service<Run>(`select * from public.ai_checks_take(5)`);
const record = (run: string, verdict = 'looks_good') =>
  t.service<{ ok: boolean }>(
    `select public.ai_check_record($1, $2, 'none', 'notes_short', 0.8, 'claude-haiku-5-5',
       'check-1') as ok`,
    [run, verdict]
  );

describe('AI checks (SUB-4a1)', () => {
  it('hands out nothing while the switch is off, even with consent', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await consent();
    await handIn(learner);
    expect(await take()).toEqual([]);
  });

  it("hands out nothing without the parent's consent; a withdrawn consent stops it again", async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await switchOn();
    await handIn(learner);
    expect(await take()).toEqual([]);
    await consent();
    await consent(PARENT, learner, false);
    expect(await take()).toEqual([]);
  });

  it('only the parent sets it', async () => {
    await expect(consent(TEACHER)).rejects.toThrow(/parent or guardian/);
    await expect(consent(OTHER_TEACHER)).rejects.toThrow(/parent or guardian/);
    await consent();
    expect(
      await t.as(PARENT, `select * from public.my_children_ai_checks() where learner_id = $1`, [
        learner
      ])
    ).toEqual([{ learner_id: learner, ai_checks_on: true }]);
  });

  it('hands out the work once under a random run id, with no name or learner', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await switchOn();
    await consent();
    await handIn(learner);
    const runs = await take();
    expect(runs).toHaveLength(1);
    const [run] = runs;
    expect(run).toEqual({
      run_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      lesson: 'p2-mcu-01',
      runs: null,
      notes: ['A robot that waves.'],
      code_key: null,
      photo_keys: []
    });
    expect(JSON.stringify(run)).not.toContain(learner);
    expect(JSON.stringify(run)).not.toContain('Thandi');
    // Taken: not handed out again for 15 minutes.
    expect(await take()).toEqual([]);
  });

  it('records the verdict for whoever may see the hand-in, and only once', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await switchOn();
    await consent();
    await handIn(learner);
    const [run] = await take();
    if (!run) throw new Error('no run');
    expect(await record(run.run_id)).toEqual([{ ok: true }]);
    expect(await record(run.run_id)).toEqual([{ ok: false }]);
    expect(await record('00000000-0000-4000-8000-0000000000ff')).toEqual([{ ok: false }]);
    const seen = `select verdict, code_tip, notes_tip from public.submission_ai_checks`;
    const verdict = [{ verdict: 'looks_good', code_tip: 'none', notes_tip: 'notes_short' }];
    expect(await asLearner(learner, seen)).toEqual(verdict);
    expect(await t.as(TEACHER, seen)).toEqual(verdict);
    expect(await t.as(PARENT, seen)).toEqual(verdict);
    expect(await t.as(OTHER_TEACHER, seen)).toEqual([]);
    expect(await asLearner(other, seen)).toEqual([]);
    // Checked: nothing more to hand out until a new version comes in.
    expect(await take()).toEqual([]);
    await handIn(learner, 'b'.repeat(64));
    expect(await take()).toHaveLength(1);
  });

  it('shows the learner their own checks of a lesson, only while the switch is on (SUB-4a2)', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await switchOn();
    await consent();
    await handIn(learner);
    const [run] = await take();
    if (!run) throw new Error('no run');
    await record(run.run_id, 'have_a_look');
    const mine = (who: string) =>
      asLearner(
        who,
        `select version, verdict, code_tip, notes_tip
                        from public.my_hand_in_checks('p2-mcu-01')`
      );
    expect(await mine(learner)).toEqual([
      { version: 1, verdict: 'have_a_look', code_tip: 'none', notes_tip: 'notes_short' }
    ]);
    expect(await mine(other)).toEqual([]);
    await t.as(ROOT, `select public.set_legal_switch('ai_checks', false)`);
    expect(await mine(learner)).toEqual([]);
  });

  it('gives the files service the program of a live run only', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await switchOn();
    await consent();
    await handIn(learner);
    const [{ ticket }] = (await begin(learner)) as [{ ticket: string }];
    const key = `sub/${ID}/${ticket}`;
    await t.service(`select public.finish_upload($1, $2)`, [ticket, key]);
    const [run] = await take();
    if (!run) throw new Error('no run');
    expect(run.code_key).toBe(key);
    expect(run.runs).toBe(true);
    const keys = (r: string) =>
      t.service<{ k: string }>(`select public.ai_check_run_keys($1) as k`, [r]);
    expect(await keys(run.run_id)).toEqual([{ k: key }]);
    await t.as(ROOT, `select public.set_legal_switch('ai_checks', false)`);
    expect(await keys(run.run_id)).toEqual([]);
  });

  it('sends only photos the face check passed or blurred, and records a photo tip (SUB-4b)', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await switchOn();
    await consent();
    await handIn(learner, ID, 3);
    const photo = (position: number, face: string) =>
      asLearner<{ ticket: string }>(
        learner,
        `select public.begin_upload($1, 'photo', $2, 'image/webp', 1000, $3,
           jsonb_build_object('face_check', $4::text, 'description', 'The whole robot')) as ticket`,
        [ID, position, SHA, face]
      );
    // A photo kept as taken needs the face blur switched off (owner, after the lawyer).
    await t.as(ROOT, `select public.record_photo_wording_signoff('Signed 2027-01-10 by counsel')`);
    await t.as(ROOT, `select public.set_face_blur(false, $1)`, [
      'Robotics club photos for the parents evening, consent forms on file'
    ]);
    const keys: Record<string, string> = {};
    for (const [position, face] of [
      [10, 'passed'],
      [11, 'blurred'],
      [12, 'off']
    ] as const) {
      const [{ ticket }] = (await photo(position, face)) as [{ ticket: string }];
      const key = `sub/${ID}/${ticket}`;
      await t.service(`select public.finish_upload($1, $2)`, [ticket, key]);
      keys[face] = key;
    }
    const [run] = (await take()) as unknown as [{ run_id: string; photo_keys: string[] }];
    expect(run.photo_keys).toEqual([keys['passed'], keys['blurred']]);
    const sent = await t.service<{ k: string }>(`select public.ai_check_run_keys($1) as k`, [
      run.run_id
    ]);
    expect(sent.map((r) => r.k).sort()).toEqual([keys['passed'], keys['blurred']].sort());
    expect(
      await t.service(
        `select public.ai_check_record($1, 'have_a_look', 'none', 'none', 0.7,
           'claude-haiku-5-5', 'check-2', 'photo_unclear') as ok`,
        [run.run_id]
      )
    ).toEqual([{ ok: true }]);
    expect(
      await asLearner(learner, `select photo_tip from public.my_hand_in_checks('p2-mcu-01')`)
    ).toEqual([{ photo_tip: 'photo_unclear' }]);
  });

  it('sends a check to the teacher when the learner or parent asks; feedback answers it (SUB-4c)', async () => {
    await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
    await switchOn();
    await consent();
    await handIn(learner);
    const [run] = await take();
    if (!run) throw new Error('no run');
    await record(run.run_id, 'have_a_look');
    const state = () =>
      asLearner(learner, `select appealed, answered from public.my_hand_in_checks('p2-mcu-01')`);
    expect(await state()).toEqual([{ appealed: false, answered: false }]);
    await expect(asLearner(other, `select public.appeal_ai_check($1)`, [ID])).rejects.toThrow(
      /Not your work/
    );
    expect(await asLearner(learner, `select public.appeal_ai_check($1) as ok`, [ID])).toEqual([
      { ok: true }
    ]);
    expect(await state()).toEqual([{ appealed: true, answered: false }]);
    expect(
      await t.as(
        TEACHER,
        `select appealed_at is not null as asked from public.submission_ai_checks`
      )
    ).toEqual([{ asked: true }]);
    await t.as(
      TEACHER,
      `select public.give_feedback($1, 'well_done', 'Looks right to me', false)`,
      [ID]
    );
    expect(await state()).toEqual([{ appealed: true, answered: true }]);
    // Answered: asking again changes nothing.
    expect(await t.as(PARENT, `select public.appeal_ai_check($1) as ok`, [ID])).toEqual([
      { ok: false }
    ]);
  });

  it('is not open to learners or adults', async () => {
    await expect(asLearner(learner, `select * from public.ai_checks_take(5)`)).rejects.toThrow(
      /permission denied/
    );
    await expect(t.as(TEACHER, `select * from public.ai_checks_take(5)`)).rejects.toThrow(
      /permission denied/
    );
    await expect(
      t.as(TEACHER, `select public.ai_check_run_keys('00000000-0000-4000-8000-0000000000ff')`)
    ).rejects.toThrow(/permission denied/);
  });
});
