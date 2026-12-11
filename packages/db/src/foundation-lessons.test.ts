// Foundations FO-c1 (migration 0164; docs/specs/foundations.md FO-10 to FO-13, FO-17; ADR-0028):
// foundation lessons stored by the lesson store, signed off by a different person, served to
// the foundation's members only.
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
    [PARENT]: 'parent@example.org',
    [CHECKER]: 'checker@example.org',
    [OUTSIDER]: 'outsider@example.org',
    [MODERATOR]: 'moderator@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, EDITOR, FACILITATOR, TEACHER, PARENT, CHECKER, OUTSIDER])
    await t.as(u, `select public.touch_adult()`);
});

let learner = '';
const CHECKER = '00000000-0000-4000-8000-000000000037';
const OUTSIDER = '00000000-0000-4000-8000-000000000038';
const MODERATOR = '00000000-0000-4000-8000-000000000039';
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

/** The licence, signed and in force, with the foundation's own lessons switched on (FO-e1). */
const license = async (org: string, privateLessons = true) => {
  await t.as(
    ROOT,
    `select public.record_foundation_licence($1, current_date - 30, 'v1.0',
    current_date - 30, null)`,
    [org]
  );
  await t.as(
    ROOT,
    `select public.set_foundation_licence_switches($1, $2, false, 'ring_fenced', null,
       'withdraw', null, 'Licence clause 4 allows own lessons.')`,
    [org, privateLessons]
  );
};

async function setUp() {
  await switchOn();
  const org = await register();
  await verify(org);
  await license(org);
  for (const [user, role] of [
    [EDITOR, 'content_editor'],
    [CHECKER, 'content_checker']
  ] as const) {
    const { token } = await one(
      t.as<{ token: string }>(
        LEAD,
        `select public.create_staff_invitation($1, $2::public.staff_role) as token`,
        [org, role]
      )
    );
    await t.as(user, `select public.accept_staff_invitation($1)`, [token]);
  }
  return { org, ...(await classAndLearner(org)) };
}

async function classAndLearner(org: string) {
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
  return { classId: k.id };
}

const HASH = 'a'.repeat(64);
const FRONT = { title: 'Wind-up turtle', phase: 1, grades: [4, 5], mechanism: 'crank' };
const save = async (user: string, org: string, lesson: string | null, title = 'Wind-up turtle') => {
  const { ticket } = await one(
    t.as<{ ticket: string }>(user, `select public.begin_foundation_lesson_save($1, $2) as ticket`, [
      org,
      lesson
    ])
  );
  const { id } = await one(
    t.service<{ id: string }>(
      `select public.store_foundation_lesson($1, $2::jsonb, $3, $4, false) as id`,
      [ticket, JSON.stringify({ ...FRONT, title }), '## Predict\nWhat will it do?', HASH]
    )
  );
  return id;
};

describe('foundation lessons (FO-c1, migration 0164)', () => {
  it('saves through the lesson store, signs off by another person and serves members only', async () => {
    const { org } = await setUp();
    const id = await save(LEAD, org, null);
    expect(id).toMatch(/^f-[a-z0-9]{10}$/);

    // A draft is nobody's to open yet.
    expect(await asLearner(`select * from public.foundation_lesson_for_me($1)`, [id])).toEqual([]);
    // Nobody signs off their own lesson, and editors don't sign off at all.
    await expect(
      t.as(LEAD, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH])
    ).rejects.toThrow(/someone other than its last editor/);
    await expect(
      t.as(EDITOR, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH])
    ).rejects.toThrow(/content checker/);
    // The checker signs off only the text that was checked.
    await expect(
      t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, 'b'.repeat(64)])
    ).rejects.toThrow(/changed since you read it/);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);

    const [read] = await asLearner<{ foundation: string; front: { title: string }; body: string }>(
      `select * from public.foundation_lesson_for_me($1)`,
      [id]
    );
    expect(read?.foundation).toBe('Ubuntu Robotics Trust');
    expect(read?.front.title).toBe('Wind-up turtle');
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([{ id }]);
    // Staff of the foundation read it too; an adult outside it gets nothing.
    expect(
      await t.as(LEAD, `select id from public.foundation_lesson_for_me($1)`, [id])
    ).toHaveLength(1);
    expect(
      await t.as(OUTSIDER, `select id from public.foundation_lesson_for_me($1)`, [id])
    ).toEqual([]);

    // A change makes it a draft again, off members' phones.
    await save(EDITOR, org, id, 'Wind-up tortoise');
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([]);

    // With the switch off, nothing is served.
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    await t.as(ROOT, `select public.set_legal_switch('foundations', false)`);
    expect(await asLearner(`select * from public.foundation_lesson_for_me($1)`, [id])).toEqual([]);

    const audit = await t.as<{ action: string }>(
      LEAD,
      `select action from public.foundation_audit($1) order by at`,
      [org]
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['foundation.lesson_saved', 'foundation.lesson_signed_off'])
    );
  });

  it('lets only editors with an authenticator app save, and only the service role store', async () => {
    const { org } = await setUp();
    await expect(
      t.as(CHECKER, `select public.begin_foundation_lesson_save($1, null)`, [org])
    ).rejects.toThrow(/admin or a content editor/);
    await expect(
      t.as(EDITOR, `select public.begin_foundation_lesson_save($1, null)`, [org], { mfa: false })
    ).rejects.toThrow(/authenticator app/);
    const { ticket } = await one(
      t.as<{ ticket: string }>(
        EDITOR,
        `select public.begin_foundation_lesson_save($1, null) as ticket`,
        [org]
      )
    );
    await expect(
      t.as(EDITOR, `select public.store_foundation_lesson($1, $2::jsonb, 'x', $3, false)`, [
        ticket,
        JSON.stringify(FRONT),
        HASH
      ])
    ).rejects.toThrow(/permission denied/);
    // A ticket is used once.
    await t.service(`select public.store_foundation_lesson($1, $2::jsonb, 'x', $3, false)`, [
      ticket,
      JSON.stringify(FRONT),
      HASH
    ]);
    await expect(
      t.service(`select public.store_foundation_lesson($1, $2::jsonb, 'x', $3, false)`, [
        ticket,
        JSON.stringify(FRONT),
        HASH
      ])
    ).rejects.toThrow(/ticket has run out/);
  });

  it('removes a lesson (the admin only) and learners in other foundations never see it', async () => {
    const { org } = await setUp();
    const id = await save(EDITOR, org, null);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    await expect(t.as(EDITOR, `select public.remove_foundation_lesson($1)`, [id])).rejects.toThrow(
      /admin/
    );
    await t.as(LEAD, `select public.remove_foundation_lesson($1)`, [id]);
    expect(await t.as(LEAD, `select id from public.foundation_lessons`)).toEqual([]);
  });

  it('puts a published foundation lesson in a programme, and the learner finishes it (FO-c3)', async () => {
    const { org } = await setUp();
    const id = await save(EDITOR, org, null);
    const [c] = await t.as<{ id: string }>(LEAD, `select id from public.classes limit 1`);
    const { id: p } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_foundation_programme($1, null, 'Robotics Year 1', '3-4', 'terms', 4) as id`,
        [org]
      )
    );
    await t.as(LEAD, `select public.set_programme_lessons($1, $2::jsonb)`, [
      p,
      JSON.stringify([{ lesson_id: id }, { lesson_id: 'p1-crank-01' }])
    ]);
    await t.as(LEAD, `select public.assign_programme($1, null, $2)`, [p, c?.id]);

    // A draft has no title for learners and can't be finished.
    let rows = await asLearner<{ lesson_id: string; title: string | null; done: boolean }>(
      `select lesson_id, title, done from public.my_foundation_programme()`
    );
    expect(rows[0]).toEqual({ lesson_id: id, title: null, done: false });
    await expect(asLearner(`select public.finish_foundation_lesson($1)`, [id])).rejects.toThrow(
      /no such lesson/
    );

    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    await asLearner(`select public.finish_foundation_lesson($1)`, [id]);
    await asLearner(`select public.finish_foundation_lesson($1)`, [id]);
    rows = await asLearner(`select lesson_id, title, done from public.my_foundation_programme()`);
    expect(rows).toEqual([
      { lesson_id: id, title: 'Wind-up turtle', done: true },
      { lesson_id: 'p1-crank-01', title: null, done: false }
    ]);
    // Adults don't finish lessons for learners.
    await expect(t.as(LEAD, `select public.finish_foundation_lesson($1)`, [id])).rejects.toThrow(
      /only a learner/
    );
  });

  it('keeps pictures with a ticket, shows them to members and queues removed ones (FO-c4a)', async () => {
    const { org } = await setUp();
    const id = await save(EDITOR, org, null);
    const picture = async (user: string, name: string) => {
      const { ticket } = await one(
        t.as<{ ticket: string }>(
          user,
          `select public.begin_foundation_lesson_save($1, $2) as ticket`,
          [org, id]
        )
      );
      return one(
        t.service<{ key: string }>(
          `select public.store_foundation_picture($1, $2, 1000, $3, 'passed') as key`,
          [ticket, name, 'c'.repeat(64)]
        )
      ).then((r) => r.key);
    };
    expect(await picture(EDITOR, 'turtle-shell.webp')).toBe(`${org}/${id}/turtle-shell.webp`);
    await picture(EDITOR, 'crank.jpg');
    // A new lesson's ticket has no lesson to hang a picture on.
    const { ticket } = await one(
      t.as<{ ticket: string }>(
        EDITOR,
        `select public.begin_foundation_lesson_save($1, null) as ticket`,
        [org]
      )
    );
    await expect(
      t.service(`select public.store_foundation_picture($1, 'a.jpg', 10, $2, 'passed')`, [
        ticket,
        'c'.repeat(64)
      ])
    ).rejects.toThrow(/save the lesson before/);

    // Staff see a draft's pictures, to preview; learners only once it's published.
    expect(
      await t.as(LEAD, `select name from public.foundation_pictures_for_me($1)`, [id])
    ).toEqual([{ name: 'crank.jpg' }, { name: 'turtle-shell.webp' }]);
    expect(await asLearner(`select name from public.foundation_pictures_for_me($1)`, [id])).toEqual(
      []
    );
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    expect(
      await asLearner(`select name from public.foundation_pictures_for_me($1)`, [id])
    ).toHaveLength(2);
    expect(
      await t.as(OUTSIDER, `select name from public.foundation_pictures_for_me($1)`, [id])
    ).toEqual([]);

    // A changed picture makes the lesson a draft again.
    await picture(EDITOR, 'crank.jpg');
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([]);

    // Removed pictures, and those of a removed lesson, wait for the bucket clean-up.
    await expect(
      t.as(CHECKER, `select public.remove_foundation_picture($1, 'crank.jpg')`, [id])
    ).rejects.toThrow(/content editor/);
    await t.as(EDITOR, `select public.remove_foundation_picture($1, 'crank.jpg')`, [id]);
    await t.as(LEAD, `select public.remove_foundation_lesson($1)`, [id]);
    const gone = await t.service<{ key: string }>(
      `select public.foundation_pictures_to_remove(10) as key`
    );
    expect(gone.map((g) => g.key).sort()).toEqual(
      [`${org}/${id}/crank.jpg`, `${org}/${id}/turtle-shell.webp`].sort()
    );
    await t.service(`select public.foundation_pictures_removed($1)`, [gone.map((g) => g.key)]);
    expect(await t.service(`select public.foundation_pictures_to_remove(10)`)).toEqual([]);
    await expect(t.as(EDITOR, `select public.foundation_pictures_to_remove(10)`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('keeps translations, signed off by another person, for members (FO-c4b)', async () => {
    const { org } = await setUp();
    const id = await save(EDITOR, org, null);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    const translate = async (user: string, hash: string, from = HASH) => {
      const { ticket } = await one(
        t.as<{ ticket: string }>(
          user,
          `select public.begin_foundation_lesson_save($1, $2) as ticket`,
          [org, id]
        )
      );
      await t.service(
        `select public.store_foundation_translation($1, 'zu', $2::jsonb, $3, $4, $5, false)`,
        [ticket, JSON.stringify({ title: 'Ufudu' }), '## Bikezela\nKuzokwenzekani?', from, hash]
      );
    };
    await translate(EDITOR, 'd'.repeat(64));
    // A draft translation isn't served; the editor doesn't sign off their own.
    expect(
      await asLearner(`select lang from public.foundation_translations_for_me($1)`, [id])
    ).toEqual([]);
    await expect(
      t.as(EDITOR, `select public.sign_off_foundation_translation($1, 'zu', $2)`, [
        id,
        'd'.repeat(64)
      ])
    ).rejects.toThrow(/content checker/);
    await expect(
      t.as(CHECKER, `select public.sign_off_foundation_translation($1, 'zu', $2)`, [
        id,
        'e'.repeat(64)
      ])
    ).rejects.toThrow(/changed since you read it/);
    await t.as(CHECKER, `select public.sign_off_foundation_translation($1, 'zu', $2)`, [
      id,
      'd'.repeat(64)
    ]);
    expect(
      await asLearner(`select lang, words, stale from public.foundation_translations_for_me($1)`, [
        id
      ])
    ).toEqual([{ lang: 'zu', words: { title: 'Ufudu' }, stale: false }]);
    expect(
      await t.as(OUTSIDER, `select lang from public.foundation_translations_for_me($1)`, [id])
    ).toEqual([]);

    // The English changes and is signed off again: the translation shows as out of date.
    const { ticket } = await one(
      t.as<{ ticket: string }>(
        EDITOR,
        `select public.begin_foundation_lesson_save($1, $2) as ticket`,
        [org, id]
      )
    );
    await t.service(`select public.store_foundation_lesson($1, $2::jsonb, $3, $4, false)`, [
      ticket,
      JSON.stringify(FRONT),
      '## Predict\nWhat now?',
      'f'.repeat(64)
    ]);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, 'f'.repeat(64)]);
    expect(
      await asLearner(`select stale from public.foundation_translations_for_me($1)`, [id])
    ).toEqual([{ stale: true }]);

    // A change makes it a draft again; the editor removes it.
    await translate(EDITOR, 'd'.repeat(64), 'f'.repeat(64));
    expect(
      await asLearner(`select lang from public.foundation_translations_for_me($1)`, [id])
    ).toEqual([]);
    await t.as(EDITOR, `select public.remove_foundation_translation($1, 'zu')`, [id]);
    expect(await t.as(LEAD, `select lang from public.foundation_lesson_translations`)).toEqual([]);
  });
});

describe('takedown and problem reports (FO-d2, migration 0168)', () => {
  it('lets our moderators take any lesson down at once, with a reason the foundation sees', async () => {
    const { org } = await setUp();
    await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MODERATOR]);
    const id = await save(EDITOR, org, null);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([{ id }]);

    // Only our moderators and owners, and only with a reason.
    await expect(
      t.as(LEAD, `select public.take_down_foundation_lesson($1, 'Unsafe step')`, [id])
    ).rejects.toThrow(/moderator or an owner/);
    await expect(
      t.as(MODERATOR, `select public.take_down_foundation_lesson($1, 'no')`, [id])
    ).rejects.toThrow(/say why/);
    await t.as(MODERATOR, `select public.take_down_foundation_lesson($1, $2)`, [
      id,
      'Step 3 uses a 9 V battery.'
    ]);

    // Gone from members at once; the foundation's staff see why.
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([]);
    expect(await asLearner(`select * from public.foundation_lesson_for_me($1)`, [id])).toEqual([]);
    const [mine] = await t.as<{ status: string; taken_down_reason: string }>(
      LEAD,
      `select status, taken_down_reason from public.foundation_lessons where id = $1`,
      [id]
    );
    expect(mine).toEqual({ status: 'draft', taken_down_reason: 'Step 3 uses a 9 V battery.' });

    // The foundation can fix it but not sign it off until we let it back.
    await save(EDITOR, org, id, 'Wind-up turtle, fixed');
    await expect(
      t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH])
    ).rejects.toThrow(/took this lesson down/);
    await t.as(MODERATOR, `select public.restore_foundation_lesson($1)`, [id]);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([{ id }]);

    const audit = await t.as<{ action: string }>(
      LEAD,
      `select action from public.foundation_audit($1) order by at`,
      [org]
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['foundation.lesson_taken_down', 'foundation.lesson_restored'])
    );
  });

  it('takes reports from members to the foundation admin and to us', async () => {
    const { org } = await setUp();
    await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MODERATOR]);
    const id = await save(EDITOR, org, null);
    // A draft can't be reported: nobody can open it.
    await expect(
      asLearner(`select public.report_foundation_lesson($1, 'unsafe', null)`, [id])
    ).rejects.toThrow(/no such lesson/);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);

    // A learner's note is never kept; an adult's is.
    await asLearner(`select public.report_foundation_lesson($1, 'unsafe', 'my name is Thandi')`, [
      id
    ]);
    await t.as(EDITOR, `select public.report_foundation_lesson($1, 'wrong', 'Step 2 is missing')`, [
      id
    ]);
    await expect(
      t.as(OUTSIDER, `select public.report_foundation_lesson($1, 'wrong', null)`, [id])
    ).rejects.toThrow(/no such lesson/);
    await expect(
      asLearner(`select public.report_foundation_lesson($1, 'boring', null)`, [id])
    ).rejects.toThrow(/check/);

    const reports = await t.as<{
      id: string;
      reason: string;
      note: string | null;
      by_learner: boolean;
    }>(
      LEAD,
      `select id, reason, note, by_learner from public.foundation_lesson_reports_for_admin($1)
        order by reason`,
      [org]
    );
    expect(reports.map(({ reason, note, by_learner }) => ({ reason, note, by_learner }))).toEqual([
      { reason: 'unsafe', note: null, by_learner: true },
      { reason: 'wrong', note: 'Step 2 is missing', by_learner: false }
    ]);
    await expect(
      t.as(EDITOR, `select * from public.foundation_lesson_reports_for_admin($1)`, [org])
    ).rejects.toThrow(/admin/);

    // We see them too, with the lesson's text, and either side closes them.
    const [row] = await t.as<{ open_reports: number }>(
      MODERATOR,
      `select open_reports from public.foundation_lessons_for_back_office() where id = $1`,
      [id]
    );
    expect(row?.open_reports).toBe(2);
    const [one_] = await t.as<{ body: string; reports: unknown[] }>(
      MODERATOR,
      `select body, reports from public.foundation_lesson_for_back_office($1)`,
      [id]
    );
    expect(one_?.reports).toHaveLength(2);
    await expect(
      t.as(LEAD, `select * from public.foundation_lessons_for_back_office()`)
    ).rejects.toThrow(/moderator or an owner/);
    await t.as(LEAD, `select public.close_foundation_lesson_report($1)`, [reports[0]?.id]);
    await t.as(MODERATOR, `select public.close_foundation_lesson_report($1)`, [reports[1]?.id]);
    await expect(
      t.as(OUTSIDER, `select public.close_foundation_lesson_report($1)`, [reports[1]?.id])
    ).rejects.toThrow(/admin/);
    const [after] = await t.as<{ open_reports: number }>(
      MODERATOR,
      `select open_reports from public.foundation_lessons_for_back_office() where id = $1`,
      [id]
    );
    expect(after?.open_reports).toBe(0);
  });
});

describe('licence record and switches (FO-e1, migration 0169)', () => {
  it('starts with everything off, set only by owners once the licence is recorded', async () => {
    await switchOn();
    const org = await register();
    await verify(org);
    await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MODERATOR]);

    // No licence: no switches, and no own lessons.
    await expect(
      t.as(
        ROOT,
        `select public.set_foundation_licence_switches($1, true, false, 'ring_fenced', null,
           'withdraw', null, 'Clause 4 allows it.')`,
        [org]
      )
    ).rejects.toThrow(/record the signed licence first/);
    await expect(
      t.as(LEAD, `select public.begin_foundation_lesson_save($1, null)`, [org])
    ).rejects.toThrow(/licence doesn't include your own lessons/);

    // Only owners record it, and only once signed.
    await expect(
      t.as(
        MODERATOR,
        `select public.record_foundation_licence($1, current_date, 'v1.0', current_date, null)`,
        [org]
      )
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.as(
        ROOT,
        `select public.record_foundation_licence($1, current_date + 1, 'v1.0', current_date, null)`,
        [org]
      )
    ).rejects.toThrow(/once it is signed/);
    await t.as(
      ROOT,
      `select public.record_foundation_licence($1, current_date, 'v1.0', current_date, null)`,
      [org]
    );
    const [fresh] = await t.as<Record<string, unknown>>(
      LEAD,
      `select private_lessons, ai_drafting, release_mode, on_end from public.foundation_licences`
    );
    expect(fresh).toEqual({
      private_lessons: false,
      ai_drafting: false,
      release_mode: 'ring_fenced',
      on_end: 'withdraw'
    });

    // The switches need a reason and consistent settings.
    await expect(
      t.as(
        ROOT,
        `select public.set_foundation_licence_switches($1, true, false, 'after_duration', null,
           'withdraw', null, 'Clause 4 allows it.')`,
        [org]
      )
    ).rejects.toThrow(/check/);
    await t.as(
      ROOT,
      `select public.set_foundation_licence_switches($1, true, false, 'after_duration', 24,
         'keep_for_members_until', current_date + 400, 'Clause 4 allows it.')`,
      [org]
    );
    const { ticket } = await one(
      t.as<{ ticket: string }>(
        LEAD,
        `select public.begin_foundation_lesson_save($1, null) as ticket`,
        [org]
      )
    );
    expect(ticket).toMatch(/^[0-9a-f-]{36}$/);

    // A licence not yet started switches nothing on.
    await t.as(
      ROOT,
      `select public.record_foundation_licence($1, current_date, 'v1.1', current_date + 10, null)`,
      [org]
    );
    await expect(
      t.as(LEAD, `select public.begin_foundation_lesson_save($1, null)`, [org])
    ).rejects.toThrow(/licence doesn't include/);

    const [row] = await t.as<{
      foundation: string;
      in_force: boolean;
      release_after_months: number;
    }>(
      ROOT,
      `select foundation, in_force, release_after_months
         from public.foundation_licences_for_back_office()`
    );
    expect(row).toEqual({
      foundation: 'Ubuntu Robotics Trust',
      in_force: false,
      release_after_months: 24
    });
    const audit = await t.as<{ action: string }>(
      LEAD,
      `select action from public.foundation_audit($1) order by at`,
      [org]
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['foundation.licence_recorded', 'foundation.licence_switches'])
    );
  });

  it('hides published lessons from members when own lessons are switched off', async () => {
    const { org } = await setUp();
    const id = await save(EDITOR, org, null);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([{ id }]);
    await license(org, false);
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([]);
    expect(await asLearner(`select * from public.foundation_lesson_for_me($1)`, [id])).toEqual([]);
  });
});

describe('release to the public library and end of agreement (FO-e2, migration 0170)', () => {
  const PR = 'https://github.com/example/robots/pull/7';
  const switches = (org: string, release: string, months: number | null, onEnd = 'withdraw') =>
    t.as(
      ROOT,
      `select public.set_foundation_licence_switches($1, true, false, $2, $3, $4,
         case when $4 = 'keep_for_members_until' then current_date + 30 end, 'Clause 6 says so.')`,
      [org, release, months, onEnd]
    );
  const due = () =>
    t.as<{ id: string; release_pr: string | null; override_state: string | null }>(
      ROOT,
      `select id, release_pr, override_state from public.foundation_releases_for_back_office()`
    );

  it('releases nothing while ring-fenced; an approved early release makes a lesson due', async () => {
    const { org } = await setUp();
    const id = await save(EDITOR, org, null);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    expect(await due()).toEqual([]);
    await expect(
      t.as(ROOT, `select public.record_foundation_lesson_release($1, $2)`, [id, PR])
    ).rejects.toThrow(/not due for release/);

    // The admin asks; editors can't; an owner decides with a reason.
    await expect(
      t.as(EDITOR, `select public.ask_foundation_lesson_override($1, 'early', null)`, [id])
    ).rejects.toThrow(/admin/);
    await t.as(LEAD, `select public.ask_foundation_lesson_override($1, 'early', 'Term 3 launch')`, [
      id
    ]);
    expect(await due()).toEqual([{ id, release_pr: null, override_state: 'asked' }]);
    await expect(
      t.as(MODERATOR, `select public.decide_foundation_lesson_override($1, true, 'Clause 6')`, [id])
    ).rejects.toThrow(/only an owner/);
    await t.as(
      ROOT,
      `select public.decide_foundation_lesson_override($1, true, 'Clause 6 allows')`,
      [id]
    );
    const [state] = await t.as<{ due_at: string | null; override_state: string }>(
      LEAD,
      `select due_at, override_state from public.foundation_lesson_release_state($1)`,
      [org]
    );
    expect(state?.override_state).toBe('approved');
    expect(state?.due_at).not.toBeNull();

    await t.as(ROOT, `select public.record_foundation_lesson_release($1, $2)`, [id, PR]);
    expect(await due()).toEqual([{ id, release_pr: PR, override_state: 'approved' }]);
    // Released once only.
    await expect(
      t.as(ROOT, `select public.record_foundation_lesson_release($1, $2)`, [id, PR])
    ).rejects.toThrow(/not due/);
    const audit = await t.as<{ action: string }>(
      LEAD,
      `select action from public.foundation_audit($1) order by at`,
      [org]
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'foundation.release_override_asked',
        'foundation.release_override_decided',
        'foundation.lesson_released'
      ])
    );
  });

  it('follows the release mode, and keeps a lesson back when asked', async () => {
    const { org } = await setUp();
    await t.as(ROOT, `select public.grant_role($1, 'moderator')`, [MODERATOR]);
    const id = await save(EDITOR, org, null);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    await switches(org, 'after_duration', 6);
    expect(await due()).toEqual([]);
    // Seven months on (set straight in the database, as no function moves time).
    await t.db.query(
      `update public.foundation_lessons set first_published_at = now() - interval '7 months'`
    );
    expect((await due()).map((d) => d.id)).toEqual([id]);
    await t.as(LEAD, `select public.ask_foundation_lesson_override($1, 'keep_back', null)`, [id]);
    await t.as(ROOT, `select public.decide_foundation_lesson_override($1, true, 'Clause 6.2')`, [
      id
    ]);
    expect(await due()).toEqual([]);
    await switches(org, 'public_now', null);
    expect(await due()).toEqual([]);
    // A taken-down lesson is never due.
    await t.as(LEAD, `select public.ask_foundation_lesson_override($1, null, null)`, [id]);
    expect((await due()).map((d) => d.id)).toEqual([id]);
    await t.as(MODERATOR, `select public.take_down_foundation_lesson($1, 'Unsafe step 2')`, [id]);
    expect(await due()).toEqual([]);
  });

  it('at the end of the agreement withdraws, keeps for members until a date, or releases', async () => {
    const { org } = await setUp();
    const id = await save(EDITOR, org, null);
    await t.as(CHECKER, `select public.sign_off_foundation_lesson($1, $2)`, [id, HASH]);
    const endAgreement = () =>
      t.as(
        ROOT,
        `select public.record_foundation_licence($1, current_date - 400, 'v1.0',
           current_date - 400, current_date - 1)`,
        [org]
      );
    await switches(org, 'ring_fenced', null, 'keep_for_members_until');
    await endAgreement();
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([{ id }]);
    await expect(
      t.as(LEAD, `select public.begin_foundation_lesson_save($1, null)`, [org])
    ).rejects.toThrow(/licence/);

    await switches(org, 'ring_fenced', null, 'withdraw');
    expect(await asLearner(`select id from public.my_foundation_lessons()`)).toEqual([]);
    expect(await due()).toEqual([]);

    await switches(org, 'ring_fenced', null, 'public');
    expect((await due()).map((d) => d.id)).toEqual([id]);
  });
});
