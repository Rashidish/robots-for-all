// Live help sessions, safeguarding (LS-7a, migration 0241; spec §8, FR-14, FR-15): coach checks
// and verification, reports, opening the log on request, and keeping logs while a report is open.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const COACH = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const VERIFIER = '00000000-0000-4000-8000-000000000041';
const SUPPORT = '00000000-0000-4000-8000-000000000042';
let t: TestDb;
let cls: string;
let org: string;
let thandi: string;
let roles = false;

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

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [COACH]: 'coach@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org',
    [VERIFIER]: 'verifier@example.org',
    [SUPPORT]: 'support@example.org'
  });
  for (const u of [TEACHER, COACH, PARENT, STRANGER, VERIFIER, SUPPORT])
    await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  const enrol = async (name: string) =>
    (
      await one(
        t.as<{ id: string }>(
          PARENT,
          `select public.enrol_child($1, $2, 5, 'rocket', 'en', '1.1', 'female') as id`,
          [enrol_token, name]
        )
      )
    ).id;
  roles = false;
  thandi = await enrol('Thandi R');
  await enrol('Sipho M');
});

const staff = async () => {
  if (roles) return;
  roles = true;
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(ROOT, `select public.grant_role($1, 'support')`, [SUPPORT]);
};
const switchOn = async () => {
  await staff();
  await t.as(ROOT, `select public.record_legal_signoff('live_sessions', $1)`, [
    'Coaches signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('live_sessions', true)`);
  await t.owner(
    `insert into public.module_org_settings (organisation_id, module, is_on, reason)
     values ($1, 'live_sessions', true, 'Pilot school for live help')`,
    [org]
  );
};
const schedule = (who: string, audience = 'class', starts = 'now()') =>
  t.as<{ id: string }>(
    who,
    `select public.live_schedule('Gears help', '{p1-gear-01}', 5, ${starts}, 45, 30, $1, $2, $3,
       true, true) as id`,
    [audience, audience === 'class' ? cls : null, audience === 'organisation' ? org : null]
  );

const KINDS = ['identity', 'police_clearance', 'nrso', 'child_protection', 'training'];

describe('coach verification (LS-7a)', () => {
  it('an adult applies and agrees; a verifier records each check by date, then verifies', async () => {
    await staff();
    await expect(t.as(COACH, `select public.live_coach_apply(false)`)).rejects.toThrow(
      /code of conduct/
    );
    await expect(asLearner(thandi, `select public.live_coach_apply(true)`)).rejects.toThrow(
      /as an adult/
    );
    await t.as(COACH, `select public.live_coach_apply(true)`);
    const mine = await t.as<{ kind: string; done: boolean; verified: boolean }>(
      COACH,
      `select kind, done, verified from public.live_coach_status()`
    );
    expect(mine.find((r) => r.kind === 'code_of_conduct')?.done).toBe(true);
    expect(mine.filter((r) => r.done)).toHaveLength(1);
    expect(mine.every((r) => !r.verified)).toBe(true);

    // Only verifiers and support see the list; nobody verifies or records for themselves.
    await expect(t.as(STRANGER, `select * from public.live_coach_queue()`)).rejects.toThrow(
      /coach verifier/
    );
    await expect(
      t.as(VERIFIER, `select public.live_coach_record($1, 'identity', current_date)`, [VERIFIER])
    ).rejects.toThrow(/another verifier/);
    await expect(
      t.as(VERIFIER, `select public.live_coach_record($1, 'identity', current_date + 1)`, [COACH])
    ).rejects.toThrow(/last 10 years/);
    await expect(
      t.as(VERIFIER, `select public.live_coach_record($1, 'passport', current_date)`, [COACH])
    ).rejects.toThrow(/no such check/);
    await expect(t.as(VERIFIER, `select public.live_coach_verify($1)`, [COACH])).rejects.toThrow(
      /missing or out of date/
    );
    for (const k of KINDS) {
      await t.as(VERIFIER, `select public.live_coach_record($1, $2, current_date - 30)`, [
        COACH,
        k
      ]);
    }
    const queue = await t.as<{ checks_done: number; checks_needed: number; verified: boolean }>(
      SUPPORT,
      `select * from public.live_coach_queue()`
    );
    expect(queue[0]).toMatchObject({ checks_done: 6, checks_needed: 6, verified: false });
    await t.as(VERIFIER, `select public.live_coach_verify($1)`, [COACH]);
    expect(
      (await one(t.owner<{ v: boolean }>(`select public.live_verified_coach($1) as v`, [COACH]))).v
    ).toBe(true);
    // Dates only: nothing else about a check is kept.
    const cols = await t.owner<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'live_coach_checks' order by 1`
    );
    expect(cols.map((c) => c.column_name)).toEqual([
      'done_on',
      'kind',
      'recorded_at',
      'recorded_by',
      'user_id'
    ]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'live.coach_%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      ...KINDS.map(() => 'live.coach_check'),
      'live.coach_verified'
    ]);
  });

  it('a check that runs out unverifies the coach; revoking cancels their public sessions', async () => {
    await switchOn();
    await t.as(COACH, `select public.live_coach_apply(true)`);
    for (const k of KINDS) {
      await t.as(VERIFIER, `select public.live_coach_record($1, $2, current_date - 400)`, [
        COACH,
        k
      ]);
    }
    await t.as(VERIFIER, `select public.live_coach_verify($1)`, [COACH]);
    const verified = async () =>
      (await one(t.owner<{ v: boolean }>(`select public.live_verified_coach($1) as v`, [COACH]))).v;
    expect(await verified()).toBe(true);
    // The owner sets police clearance to last a year: it ran out a month ago.
    await t.owner(
      `update public.live_check_kinds set valid_months = 12 where key = 'police_clearance'`
    );
    expect(await verified()).toBe(false);
    await expect(t.as(VERIFIER, `select public.live_coach_verify($1)`, [COACH])).rejects.toThrow(
      /out of date/
    );
    await t.as(VERIFIER, `select public.live_coach_record($1, 'police_clearance', current_date)`, [
      COACH
    ]);
    expect(await verified()).toBe(true);

    const { id } = await one(schedule(COACH, 'public', `now() + interval '2 days'`));
    await expect(
      t.as(VERIFIER, `select public.live_coach_revoke($1, 'x')`, [COACH])
    ).rejects.toThrow(/say why/);
    const { n } = await one(
      t.as<{ n: number }>(
        VERIFIER,
        `select public.live_coach_revoke($1, 'Complaint upheld') as n`,
        [COACH]
      )
    );
    expect(n).toBe(1);
    expect(await verified()).toBe(false);
    const s = await one(
      t.owner<{ cancelled: boolean }>(
        `select cancelled_at is not null as cancelled from public.live_sessions where id = $1`,
        [id]
      )
    );
    expect(s.cancelled).toBe(true);
    await expect(t.as(COACH, `select public.live_coach_apply(true)`)).rejects.toThrow(
      /ask support/
    );
  });
});

describe('reports and the log on request (LS-7a)', () => {
  const start = async () => {
    await switchOn();
    const { id } = await one(schedule(TEACHER));
    await t.as(TEACHER, `select * from public.live_join($1)`, [id]);
    await asLearner(thandi, `select * from public.live_join($1)`, [id]);
    return id;
  };

  it('anyone in the session reports (three at most); support sees and closes them', async () => {
    const id = await start();
    await expect(
      t.as(STRANGER, `select public.live_report($1, 'safety', 'Help')`, [id])
    ).rejects.toThrow(/only people in the session/);
    await expect(
      asLearner(thandi, `select public.live_report($1, 'gossip', null)`, [id])
    ).rejects.toThrow(/what kind/);
    for (let i = 0; i < 3; i++) {
      await asLearner(thandi, `select public.live_report($1, 'behaviour', $2)`, [
        id,
        ` Rude ${i} `
      ]);
    }
    await expect(
      asLearner(thandi, `select public.live_report($1, 'behaviour', 'Again')`, [id])
    ).rejects.toThrow(/three times/);
    const log = await t.owner<{ action: string; actor: string }>(
      `select action, actor from public.live_log where session_id = $1 and action = 'reported'`,
      [id]
    );
    expect(log).toHaveLength(3);
    expect(log[0]?.actor).toMatch(/^[0-9a-f]{18}$/);

    await expect(t.as(TEACHER, `select * from public.live_reports_queue(true)`)).rejects.toThrow(
      /only support/
    );
    const open = await t.as<{ id: number; body: string; title: string }>(
      SUPPORT,
      `select * from public.live_reports_queue(true)`
    );
    expect(open).toHaveLength(3);
    expect(open.map((r) => r.body)).toContain('Rude 0');
    await expect(
      t.as(SUPPORT, `select public.live_report_close($1, 'ok')`, [open[0]?.id])
    ).rejects.toThrow(/say what was done/);
    await t.as(SUPPORT, `select public.live_report_close($1, 'Spoke to the coach')`, [open[0]?.id]);
    expect(await t.as(SUPPORT, `select * from public.live_reports_queue(true)`)).toHaveLength(2);
    expect(await t.as(SUPPORT, `select * from public.live_reports_queue(false)`)).toHaveLength(1);
  });

  it('opens the log only for support or the data protection officer, with a reason, audited', async () => {
    const id = await start();
    await asLearner(thandi, `select public.live_report($1, 'safety', 'Worried')`, [id]);
    await expect(
      t.as(VERIFIER, `select public.live_log_open($1, 'Report from a parent about this')`, [id])
    ).rejects.toThrow(/only support or the data protection officer/);
    await expect(t.as(SUPPORT, `select public.live_log_open($1, 'look')`, [id])).rejects.toThrow(
      /say why/
    );
    const { v } = await one(
      t.as<{ v: { people: { name: string; role: string }[]; log: unknown[]; reports: unknown[] } }>(
        SUPPORT,
        `select public.live_log_open($1, 'Report 1: a parent asked us to look') as v`,
        [id]
      )
    );
    expect(v.people.map((p) => p.name)).toContain('Thandi R');
    expect(v.log.length).toBeGreaterThan(2);
    expect(v.reports).toHaveLength(1);
    const audit = await t.owner<{ reason: string }>(
      `select after ->> 'why' as reason from public.audit_log where action = 'live.log_opened'`
    );
    expect(audit[0]?.reason).toBe('Report 1: a parent asked us to look');
  });

  it('keeps a session past its 12 months while a report is open', async () => {
    const id = await start();
    await asLearner(thandi, `select public.live_report($1, 'safety', null)`, [id]);
    await t.owner(
      `update public.live_sessions set starts_at = now() - interval '14 months',
         ended_at = now() - interval '14 months' where id = $1`,
      [id]
    );
    const purge = async () =>
      (await one(t.service<{ n: number }>(`select public.live_purge() as n`))).n;
    expect(await purge()).toBe(0);
    await t.owner(
      `update public.live_reports set status = 'closed', outcome = 'Done', closed_at = now()`
    );
    expect(await purge()).toBe(1);
  });
});
