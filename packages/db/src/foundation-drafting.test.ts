// Foundations FO-f (migration 0171; docs/specs/foundations.md FO-26 to FO-29): AI drafting of a
// foundation's own lessons, behind the licence's switch, within caps, through the helper service.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const EDITOR = '00000000-0000-4000-8000-000000000032';
const FACILITATOR = '00000000-0000-4000-8000-000000000033';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [EDITOR]: 'editor@example.org',
    [FACILITATOR]: 'facilitator@example.org',
    [VERIFIER]: 'verifier@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, EDITOR, FACILITATOR]) await t.as(u, `select public.touch_adult()`);
});

const switches = (org: string, ai: boolean) =>
  t.as(
    ROOT,
    `select public.set_foundation_licence_switches($1, true, $2, 'ring_fenced', null,
       'withdraw', null, 'Licence clause 5 allows AI drafting.')`,
    [org, ai]
  );

async function setUp(ai = true) {
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
         null, 'NPO-987-654', true) as id`
    )
  );
  await t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
  await t.as(
    ROOT,
    `select public.record_foundation_licence($1, current_date - 30, 'v1.0',
       current_date - 30, null)`,
    [org]
  );
  await switches(org, ai);
  for (const [user, role] of [
    [EDITOR, 'content_editor'],
    [FACILITATOR, 'facilitator']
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
  return org;
}

const ask = (user: string, org: string, topic = 'A crank that lifts a bucket') =>
  one(
    t.as<{ id: string }>(
      user,
      `select public.ask_foundation_draft($1, 1, array[4, 5], $2, '2 x straw', 45) as id`,
      [org, topic]
    )
  ).then((r) => r.id);

describe('asking for a draft (FO-26, FO-27)', () => {
  it('editors ask when the licence switches AI drafting on; others and the switch off refuse', async () => {
    const org = await setUp(false);
    await expect(ask(EDITOR, org)).rejects.toThrow(/licence/);
    expect(await t.as(EDITOR, `select * from public.my_foundation_drafts($1)`, [org])).toEqual([]);
    await switches(org, true);
    await expect(ask(FACILITATOR, org)).rejects.toThrow(/admin or a content editor/);
    const id = await ask(EDITOR, org);
    const [row] = await t.as<{ status: string; topic: string }>(
      EDITOR,
      `select status, topic from public.my_foundation_drafts($1)`,
      [org]
    );
    expect(row).toEqual({ status: 'waiting', topic: 'A crank that lifts a bucket' });
    // The audit keeps that a draft was asked for, not its words.
    const audit = await t.db.query<{ after: unknown }>(
      `select after from public.audit_log where action = 'foundation.draft_asked'`
    );
    expect(JSON.stringify(audit.rows)).not.toContain('bucket');
    expect(JSON.stringify(audit.rows)).toContain(id);
  });

  it('refuses outlines outside the limits', async () => {
    const org = await setUp();
    await expect(
      t.as(EDITOR, `select public.ask_foundation_draft($1, 1, array[4], 'ok', '', 45)`, [org])
    ).rejects.toThrow();
    await expect(
      t.as(EDITOR, `select public.ask_foundation_draft($1, 0, array[4], 'Junior crank', '', 45)`, [
        org
      ])
    ).rejects.toThrow();
    await expect(
      t.as(EDITOR, `select public.ask_foundation_draft($1, 1, array[14], 'A crank', '', 45)`, [org])
    ).rejects.toThrow(/grades/);
  });
});

describe('caps and usage (FO-29)', () => {
  it('stops at the day cap and the month cap an owner sets', async () => {
    const org = await setUp();
    await expect(
      t.as(EDITOR, `select public.set_foundation_drafting_caps($1, 2, 3)`, [org])
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.set_foundation_drafting_caps($1, 5, 3)`, [org])
    ).rejects.toThrow(/caps/);
    await t.as(ROOT, `select public.set_foundation_drafting_caps($1, 2, 3)`, [org]);
    await ask(EDITOR, org);
    await ask(LEAD, org);
    await expect(ask(EDITOR, org)).rejects.toThrow(/today/);
    // With the day cap raised, the month cap stops the next one.
    await t.as(ROOT, `select public.set_foundation_drafting_caps($1, 3, 3)`, [org]);
    await ask(EDITOR, org);
    await t.as(ROOT, `select public.set_foundation_drafting_caps($1, 5, 5)`, [org]);
    await t.db.query(`update public.foundation_licences set draft_month_cap = 3`);
    await expect(ask(EDITOR, org)).rejects.toThrow(/month/);
    const usage = await one(
      t.as<{ today: number; month: number; day_cap: number }>(
        LEAD,
        `select today, month, day_cap from public.foundation_drafting_usage($1)`,
        [org]
      )
    );
    expect(usage).toEqual({ today: 3, month: 3, day_cap: 5 });
    const back = await t.as<{ foundation: string; month: number }>(
      ROOT,
      `select foundation, month from public.foundation_drafting_for_back_office()`
    );
    expect(back[0]?.foundation).toBe('Ubuntu Robotics Trust');
    await expect(
      t.as(LEAD, `select * from public.foundation_drafting_for_back_office()`)
    ).rejects.toThrow(/owner/);
  });
});

describe('drafts and rand per month (MOD-g4bf, MOD-g4bg)', () => {
  it('stops at the tightest of the licence cap and the limits, set for one foundation', async () => {
    const org = await setUp();
    await t.as(ROOT, `select public.set_foundation_drafting_caps($1, 10, 10)`, [org]);
    await t.as(
      ROOT,
      `select public.set_module_limit('ai_drafting.drafts_per_month', 'organisation', null, $1,
         null, null, 2, 'Two a month for this foundation')`,
      [org]
    );
    const first = await ask(EDITOR, org);
    await ask(EDITOR, org);
    await expect(ask(EDITOR, org)).rejects.toThrow(/month's AI drafts are used up/);
    const usage = await one(
      t.as<{ month_cap: number; month: number }>(
        LEAD,
        `select month_cap, month from public.foundation_drafting_usage($1)`,
        [org]
      )
    );
    expect(usage).toEqual({ month_cap: 2, month: 2 });
    // The licence cap, lower still, wins.
    await t.as(
      ROOT,
      `select public.set_module_limit('ai_drafting.drafts_per_month', 'organisation', null, $1,
         null, null, 2000, 'No limit for this foundation')`,
      [org]
    );
    await t.as(ROOT, `select public.set_foundation_drafting_caps($1, 1, 1)`, [org]);
    expect(
      (
        await one(
          t.as<{ month_cap: number }>(
            LEAD,
            `select month_cap from public.foundation_drafting_usage($1)`,
            [org]
          )
        )
      ).month_cap
    ).toBe(1);
    // The rand limit: once this month's drafts cost that much, the next ask is refused.
    await t.as(ROOT, `select public.set_foundation_drafting_caps($1, 10, 10)`, [org]);
    await t.service(`select * from public.foundation_draft_take(3)`);
    await t.service(`select public.foundation_draft_record($1, $2, null, 500, 'm')`, [
      first,
      JSON.stringify({ front: { title: 'Bucket crank' }, body: '## Predict' })
    ]);
    await t.as(
      ROOT,
      `select public.set_module_limit('ai_drafting.rand_per_month', 'organisation', null, $1,
         null, null, 500, 'Five rand a month in this test')`,
      [org]
    );
    await expect(ask(EDITOR, org)).rejects.toThrow(/drafting budget is used up/);
    await t.as(
      ROOT,
      `select public.set_module_limit('ai_drafting.rand_per_month', 'organisation', null, $1,
         null, null, 501, 'A little more than five rand')`,
      [org]
    );
    await ask(EDITOR, org);
    await expect(
      t.as(
        ROOT,
        `select public.set_module_limit('ai_drafting.drafts_per_month', 'platform', null, null,
           null, null, 2001, 'Too many drafts a month')`
      )
    ).rejects.toThrow();
  });
});

describe('the helper service (FO-27, FO-28)', () => {
  it('takes waiting outlines and records a draft with its cost', async () => {
    const org = await setUp();
    const id = await ask(EDITOR, org);
    await expect(t.as(EDITOR, `select * from public.foundation_draft_take(3)`)).rejects.toThrow();
    const taken = await t.service<{ id: string; topic: string; parts: string }>(
      `select id, topic, parts from public.foundation_draft_take(3)`
    );
    expect(taken).toEqual([{ id, topic: 'A crank that lifts a bucket', parts: '2 x straw' }]);
    await t.service(`select public.foundation_draft_record($1, $2, null, 4, 'claude-haiku-5-5')`, [
      id,
      JSON.stringify({ front: { title: 'Bucket crank' }, body: '## Predict\n\nWhat happens?' })
    ]);
    const [row] = await t.as<{ status: string; draft: { front: { title: string } } }>(
      EDITOR,
      `select status, draft from public.my_foundation_drafts($1)`,
      [org]
    );
    expect(row?.status).toBe('done');
    expect(row?.draft.front.title).toBe('Bucket crank');
    const usage = await one(
      t.as<{ month_cents: number }>(
        LEAD,
        `select month_cents from public.foundation_drafting_usage($1)`,
        [org]
      )
    );
    expect(usage.month_cents).toBe(4);
  });

  it('records failures, and never sends an outline once the switch is off', async () => {
    const org = await setUp();
    const a = await ask(EDITOR, org);
    await t.service(`select * from public.foundation_draft_take(3)`);
    await t.service(`select public.foundation_draft_record($1, $2, null, 1, 'm')`, [
      a,
      JSON.stringify({ front: 'not an object', body: 'x' })
    ]);
    await ask(EDITOR, org, 'A lever that throws a ball');
    await switches(org, false);
    expect(await t.service(`select * from public.foundation_draft_take(3)`)).toEqual([]);
    const rows = await t.db.query<{ failure: string }>(
      `select failure from public.foundation_drafts order by created_at`
    );
    expect(rows.rows.map((r) => r.failure)).toEqual(['error', 'switched_off']);
  });
});
