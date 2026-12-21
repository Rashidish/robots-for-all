// Returning a lost board (electronics lab EL-l2, migration 0338): only the finder's adult admin
// sees that a board is listed as lost; the owner answers without a reason; emails are exchanged
// only when both chose to share them, otherwise support arranges it; a no tells nothing more.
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
let club: string;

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
  ({ id: club } = await one(
    t.as<{ id: string }>(
      MAKER,
      `select public.register_organisation('club', 'Bright Sparks', 'Gauteng', null, null) as id`
    )
  ));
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

interface Row {
  id: string;
  lost_elsewhere: boolean;
  finding: string | null;
  return_id: string | null;
  return_status: string | null;
}
const boardsOf = (who: string, o: string) =>
  t.as<Row>(
    who,
    `select id, lost_elsewhere, finding, return_id, return_status from public.org_boards($1)`,
    [o]
  );
const audits = async (action: string) =>
  (
    await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = $1`,
      [action]
    )
  )[0]?.n;

/** The school reports its board stolen; then it turns up at the club. */
async function lostAtSchoolFoundAtClub() {
  await switchOn();
  await seenAsLearner();
  const [b] = await boardsOf(TEACHER, org);
  await t.as(TEACHER, `select public.report_org_board($1, $2, 'stolen')`, [org, b?.id]);
  await t.as(MAKER, `select public.board_seen('microbit', '9904ABCD')`);
  const [found] = await boardsOf(MAKER, club);
  if (found === undefined) throw new Error('no board at the club');
  return { school: b?.id ?? '', found };
}

describe('returning a lost board (EL-l2)', () => {
  it("shows the finder's admin only that the board is listed as lost", async () => {
    const { found } = await lostAtSchoolFoundAtClub();
    expect(found).toMatchObject({ lost_elsewhere: true, finding: null, return_id: null });
    expect(JSON.stringify(found)).not.toContain('Sizwe');
    // The owner's own list doesn't call its own board lost elsewhere.
    expect((await boardsOf(TEACHER, org))[0]?.lost_elsewhere).toBe(false);
    await expect(boardsOf(PARENT, club)).rejects.toThrow(/admin/);
    await expect(
      asLearner(learner, `select * from public.org_boards($1)`, [club])
    ).rejects.toThrow();
  });

  it('exchanges email addresses only when both sides share them', async () => {
    const { found } = await lostAtSchoolFoundAtClub();
    await t.as(MAKER, `select public.ask_board_return($1, $2, true)`, [club, found.id]);
    await expect(
      t.as(MAKER, `select public.ask_board_return($1, $2, true)`, [club, found.id])
    ).rejects.toThrow(/already asked/);
    expect((await boardsOf(MAKER, club))[0]?.finding).toBe('asked');
    const [mine] = await boardsOf(TEACHER, org);
    expect(mine?.return_status).toBe('asked');
    await expect(
      t.as(PARENT, `select public.answer_board_return($1, true, true)`, [mine?.return_id])
    ).rejects.toThrow(/owner/);
    const [a] = await t.as<{ s: string }>(
      TEACHER,
      `select public.answer_board_return($1, true, true) as s`,
      [mine?.return_id]
    );
    expect(a?.s).toBe('contacts');
    const toOwner = await t.as(TEACHER, `select name, email from public.board_return_contact($1)`, [
      mine?.return_id
    ]);
    expect(toOwner).toEqual([{ name: expect.any(String), email: 'maker@example.org' }]);
    const [rid] = await t.as<{ id: string }>(MAKER, `select public.board_return_id($1, $2) as id`, [
      club,
      found.id
    ]);
    const toFinder = await t.as(MAKER, `select email from public.board_return_contact($1)`, [
      rid?.id
    ]);
    expect(toFinder).toEqual([{ email: 'teacher@example.org' }]);
    expect(await t.as(PARENT, `select * from public.board_return_contact($1)`, [rid?.id])).toEqual(
      []
    );
    // Back with its owner: the return is done and the note goes.
    await t.as(TEACHER, `select public.update_org_board_report($1, $2, true)`, [org, mine?.id]);
    expect((await boardsOf(MAKER, club))[0]).toMatchObject({
      lost_elsewhere: false,
      finding: null
    });
    const [stored] = await t.owner<{ status: string }>(`select status from public.board_returns`);
    expect(stored?.status).toBe('done');
    expect(await audits('boards.return_asked')).toBe(1);
    expect(await audits('boards.return_answered')).toBe(1);
  });

  it('goes through support when only one side shares, and a no tells nothing more', async () => {
    const { found } = await lostAtSchoolFoundAtClub();
    await t.as(MAKER, `select public.ask_board_return($1, $2, false)`, [club, found.id]);
    const [mine] = await boardsOf(TEACHER, org);
    const [a] = await t.as<{ s: string }>(
      TEACHER,
      `select public.answer_board_return($1, true, true) as s`,
      [mine?.return_id]
    );
    expect(a?.s).toBe('courier');
    expect(
      await t.as(TEACHER, `select * from public.board_return_contact($1)`, [mine?.return_id])
    ).toEqual([]);
    await expect(t.as(TEACHER, `select * from public.courier_board_returns()`)).rejects.toThrow(
      /support/
    );
    const queue = await t.as<{ id: string; finder: string; owner: string; owner_email: string }>(
      SUPPORT,
      `select id, finder, owner, owner_email from public.courier_board_returns()`
    );
    expect(queue).toEqual([
      {
        id: mine?.return_id,
        finder: 'Bright Sparks',
        owner: 'Sizwe Primary',
        owner_email: 'teacher@example.org'
      }
    ]);
    await t.as(SUPPORT, `select public.close_board_return($1, $2)`, [
      mine?.return_id,
      'Courier booked and delivered'
    ]);
    expect(await t.as(SUPPORT, `select * from public.courier_board_returns()`)).toEqual([]);
    expect(await audits('boards.return_closed')).toBe(1);

    // Asked again later, and the owner says no: the finder sees only that it was declined.
    await t.as(MAKER, `select public.ask_board_return($1, $2, true)`, [club, found.id]);
    const [again] = await boardsOf(TEACHER, org);
    await t.as(TEACHER, `select public.answer_board_return($1, false, false)`, [again?.return_id]);
    expect((await boardsOf(MAKER, club))[0]?.finding).toBe('declined');
    await expect(
      t.as(TEACHER, `select public.answer_board_return($1, true, true)`, [again?.return_id])
    ).rejects.toThrow(/already answered/);
  });

  it("lets a person's own board come home, and the finder withdraw", async () => {
    await switchOn();
    await t.as(PARENT, `select public.board_seen('microbit', '00C0FFEE')`);
    const [b] = await t.owner<{ code: string }>(
      `select public.board_code(board_hash) as code from public.boards`
    );
    await t.as(PARENT, `select public.report_board_by_code($1, 'lost')`, [b?.code]);
    await t.as(MAKER, `select public.board_seen('microbit', '00C0FFEE')`);
    const [found] = await boardsOf(MAKER, club);
    expect(found?.lost_elsewhere).toBe(true);
    await t.as(MAKER, `select public.ask_board_return($1, $2, true)`, [club, found?.id]);
    const mine = () =>
      t.as<{ return_id: string | null; return_status: string | null }>(
        PARENT,
        `select return_id, return_status from public.my_board_reports()`
      );
    expect((await mine())[0]?.return_status).toBe('asked');
    await t.as(MAKER, `select public.withdraw_board_return($1, $2)`, [club, found?.id]);
    expect(await mine()).toEqual([{ return_id: null, return_status: null }]);
    expect(await audits('boards.return_withdrawn')).toBe(1);
  });

  it('says nothing about held reports, a board not listed, or while the switch is off', async () => {
    const { found } = await lostAtSchoolFoundAtClub();
    await t.owner(`update public.board_reports set held = true`);
    expect((await boardsOf(MAKER, club))[0]?.lost_elsewhere).toBe(false);
    await expect(
      t.as(MAKER, `select public.ask_board_return($1, $2, true)`, [club, found.id])
    ).rejects.toThrow(/not listed as lost/);
    await t.owner(`update public.board_reports set held = false`);
    await t.as(ROOT, `select public.set_legal_switch('board_register', false)`);
    await expect(
      t.as(MAKER, `select public.ask_board_return($1, $2, true)`, [club, found.id])
    ).rejects.toThrow(/closed/);
    expect(await boardsOf(MAKER, club)).toEqual([]);
  });
});
