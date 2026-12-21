// Lost boards (electronics lab EL-k2b1, migration 0220; EL-l1, migration 0337): board codes, an
// organisation's or an individual's report with a reason, 12 months, the misuse hold, and a board
// seen again showing the month only, never where or by whom.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const MAKER = '00000000-0000-4000-8000-000000000031';
const SUPPORT = '00000000-0000-4000-8000-000000000041';
let t: TestDb;
let learner: string;
let org: string;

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

const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('board_register', $1)`, [
    'Board register signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('board_register', true)`);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [MAKER]: 'maker@example.org',
    [SUPPORT]: 'support@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'support')`, [SUPPORT]);
  for (const u of [TEACHER, PARENT, MAKER]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  learner = (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Zola', 4, 'rocket', 'en', '1.1', 'female') as id`,
        [enrol_token]
      )
    )
  ).id;
});

const seenAsLearner = (id = '9904ABCD') =>
  one(asLearner<{ ok: boolean }>(learner, `select public.board_seen('microbit', $1) as ok`, [id]));

interface Listed {
  id: string;
  code: string;
  model: string;
  reason: string | null;
  expires_on: string | null;
  held: boolean | null;
  seen_again: string | null;
}
const listed = (who = TEACHER) =>
  t.as<Listed>(
    who,
    `select id, code, model, reason, expires_on::text, held, seen_again from public.org_boards($1)`,
    [org]
  );
const today = () => new Date().toISOString().slice(0, 10);
const month = () => today().slice(0, 7);
const inAYear = () => {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
};
const audits = async (action: string) =>
  (
    await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = $1`,
      [action]
    )
  )[0]?.n;

describe('lost boards (EL-k2b1, EL-l1)', () => {
  it("lists the organisation's boards with codes for its admin only, and nothing while the switch is off", async () => {
    expect(await listed()).toEqual([]);
    await switchOn();
    await seenAsLearner();
    const rows = await listed();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.code).toMatch(/^B-[2-9A-HJKMNP-TV-Z]{6}$/);
    expect(rows[0]).toMatchObject({ model: 'microbit', reason: null, seen_again: null });
    await expect(listed(PARENT)).rejects.toThrow(/admin/);
    await expect(
      asLearner(learner, `select * from public.org_boards($1)`, [org])
    ).rejects.toThrow();
  });

  it('reports a board with a reason for 12 months, shows the month it is seen again elsewhere, and ends it', async () => {
    await switchOn();
    await seenAsLearner();
    const [b] = await listed();
    if (b === undefined) throw new Error('no board');
    await expect(
      t.as(PARENT, `select public.report_org_board($1, $2, 'stolen')`, [org, b.id])
    ).rejects.toThrow(/admin/);
    await expect(
      t.as(TEACHER, `select public.report_org_board($1, $2, 'gone')`, [org, b.id])
    ).rejects.toThrow(/lost, stolen or broken/);
    const [r] = await t.as<{ held: boolean }>(
      TEACHER,
      `select public.report_org_board($1, $2, 'stolen') as held`,
      [org, b.id]
    );
    expect(r?.held).toBe(false);
    expect((await listed())[0]).toMatchObject({
      reason: 'stolen',
      expires_on: inAYear(),
      held: false,
      seen_again: null
    });
    expect(await audits('boards.report')).toBe(1);
    await expect(
      t.as(TEACHER, `select public.report_org_board($1, $2, 'lost')`, [org, b.id])
    ).rejects.toThrow(/already reported/);

    // Seen in the school itself: not a sighting.
    await seenAsLearner();
    expect((await listed())[0]?.seen_again).toBeNull();
    // Seen by an adult outside the school: the month, and nothing else.
    await t.as(MAKER, `select public.board_seen('microbit', '9904ABCD')`);
    expect((await listed())[0]?.seen_again).toBe(month());

    await t.as(TEACHER, `select public.update_org_board_report($1, $2, false)`, [org, b.id]);
    expect(await audits('boards.renew')).toBe(1);
    await t.as(TEACHER, `select public.update_org_board_report($1, $2, true)`, [org, b.id]);
    expect((await listed())[0]).toMatchObject({ reason: null, seen_again: null });
    expect(await audits('boards.back')).toBe(1);
    await expect(
      t.as(TEACHER, `select public.update_org_board_report($1, $2, true)`, [org, b.id])
    ).rejects.toThrow(/no open report/);
  });

  it('lets a report lapse after 12 months', async () => {
    await switchOn();
    await seenAsLearner();
    const [b] = await listed();
    await t.as(TEACHER, `select public.report_org_board($1, $2, 'lost')`, [org, b?.id]);
    await t.owner(`update public.board_reports set expires_on = current_date - 1`);
    expect((await listed())[0]?.reason).toBeNull();
    // Reported again: the lapsed report ends first.
    await t.as(TEACHER, `select public.report_org_board($1, $2, 'lost')`, [org, b?.id]);
    const ended = await t.owner<{ ended_why: string | null }>(
      `select ended_why from public.board_reports order by ended_why nulls last`
    );
    expect(ended.map((e) => e.ended_why)).toEqual(['expired', null]);
  });

  it('holds five reports from one organisation in a week for support, who clears or refuses them', async () => {
    await switchOn();
    for (const id of ['A1A1A1A1', 'B2B2B2B2', 'C3C3C3C3', 'D4D4D4D4', 'E5E5E5E5'])
      await seenAsLearner(id);
    const boards = await listed();
    expect(boards).toHaveLength(5);
    const held: boolean[] = [];
    for (const b of boards) {
      const [r] = await t.as<{ held: boolean }>(
        TEACHER,
        `select public.report_org_board($1, $2, 'stolen') as held`,
        [org, b.id]
      );
      held.push(r?.held ?? false);
    }
    expect(held).toEqual([false, false, false, false, true]);
    expect((await listed()).every((b) => b.held)).toBe(true);

    await expect(t.as(TEACHER, `select * from public.held_board_reports()`)).rejects.toThrow(
      /support/
    );
    const queue = await t.as<{ id: string; organisation: string; week_count: number }>(
      SUPPORT,
      `select id, organisation, week_count from public.held_board_reports()`
    );
    expect(queue).toHaveLength(5);
    expect(queue[0]).toMatchObject({ organisation: 'Sizwe Primary', week_count: 5 });
    await expect(
      t.as(SUPPORT, `select public.check_board_reports($1, true, 'ok')`, [[queue[0]?.id]])
    ).rejects.toThrow(/reason/);
    await t.as(SUPPORT, `select public.check_board_reports($1, true, $2)`, [
      [queue[0]?.id, queue[1]?.id],
      'Called the school: a break-in'
    ]);
    const [n] = await t.as<{ n: number }>(
      SUPPORT,
      `select public.check_board_reports($1, false, $2) as n`,
      [queue.slice(2).map((q) => q.id), 'Not their boards']
    );
    expect(n?.n).toBe(3);
    const after = await listed();
    expect(after.filter((b) => b.reason !== null)).toHaveLength(2);
    expect(after.some((b) => b.held)).toBe(false);
    expect(await audits('boards.misuse_cleared')).toBe(1);
    expect(await audits('boards.misuse_refused')).toBe(1);
  });

  it('an adult reports their own board by its code, and sees only the month it turns up in an organisation', async () => {
    await switchOn();
    await t.as(MAKER, `select public.board_seen('microbit', '00C0FFEE')`);
    const [mine] = await t.owner<{ code: string }>(
      `select public.board_code(board_hash) as code from public.boards`
    );
    const code = mine?.code ?? '';
    await expect(
      t.as(MAKER, `select public.report_board_by_code('B-222222', 'lost')`)
    ).rejects.toThrow(/no board with that code/);
    // Written loosely: lower case, no dash.
    await t.as(MAKER, `select public.report_board_by_code($1, 'lost')`, [
      code.replace('-', '').toLowerCase()
    ]);
    const reports = () =>
      t.as<{ id: string; code: string; reason: string; seen_again: string | null }>(
        MAKER,
        `select id, code, reason, seen_again from public.my_board_reports()`
      );
    expect(await reports()).toMatchObject([{ code, reason: 'lost', seen_again: null }]);
    expect(await t.as(PARENT, `select * from public.my_board_reports()`)).toEqual([]);
    const stored = await t.owner<{ organisation_id: string | null; reporter: string }>(
      `select organisation_id, reporter from public.board_reports`
    );
    expect(stored).toEqual([{ organisation_id: null, reporter: MAKER }]);

    // A learner uses it at school: the adult sees the month, never the school.
    await seenAsLearner('00C0FFEE');
    const [r] = await reports();
    expect(r?.seen_again).toBe(month());
    expect(JSON.stringify(r)).not.toContain('Sizwe');

    await expect(
      t.as(PARENT, `select public.update_my_board_report($1, true)`, [r?.id])
    ).rejects.toThrow(/no open report/);
    await t.as(MAKER, `select public.update_my_board_report($1, true)`, [r?.id]);
    expect(await reports()).toEqual([]);
  });

  it("can't report a school's board by its code, and is closed while the switch is off", async () => {
    await switchOn();
    await seenAsLearner();
    const [b] = await listed();
    await expect(
      t.as(MAKER, `select public.report_board_by_code($1, 'stolen')`, [b?.code])
    ).rejects.toThrow(/no board with that code/);
    await t.as(ROOT, `select public.set_legal_switch('board_register', false)`);
    await expect(
      t.as(TEACHER, `select public.report_org_board($1, $2, 'lost')`, [org, b?.id])
    ).rejects.toThrow(/closed/);
    await expect(
      t.as(MAKER, `select public.report_board_by_code($1, 'lost')`, [b?.code])
    ).rejects.toThrow(/closed/);
  });

  it("refuses another organisation's board", async () => {
    await switchOn();
    await t.as(MAKER, `select public.board_seen('microbit', '00C0FFEE')`);
    const [mine] = await t.owner<{ id: string }>(`select id from public.boards`);
    await expect(
      t.as(TEACHER, `select public.report_org_board($1, $2, 'lost')`, [org, mine?.id])
    ).rejects.toThrow(/not a board/);
  });
});
