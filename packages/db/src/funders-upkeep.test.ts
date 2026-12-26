// Partners and funders register FR-c (migration 0378): deadline reminders at 30, 14 and 3 days,
// the pipeline moving on events, re-check flags, the facts library with live counts hidden under
// the minimum group size, templates, and the weekly digest (page or email to the owners).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const EDITOR = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

const one = async <T>(sql: string, args: unknown[] = [], who = FUND): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const kept = async (name: string) => {
  const id = await one<string>(`select public.fr_add_card($1, null, 'Found', $2) r`, [
    name,
    `https://news.example.org/${name.length}`
  ]);
  await t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
    id,
    JSON.stringify({ name, kind: 'foundation_trust' })
  ]);
  await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [id]);
  return id;
};
const stage = (id: string) =>
  t
    .owner<{ stage: string }>(`select stage from public.fr_organisations where id = $1`, [id])
    .then((r) => r[0]?.stage);
const call = (org: string, p: Record<string, unknown>, id: string | null = null) =>
  one<string>(`select public.fr_save_opportunity($1, $2, $3) r`, [
    id,
    org,
    JSON.stringify({ title: 'Grant', ...p })
  ]);
const day = (n: number, from = '2027-03-01') => {
  const d = new Date(`${from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// 2027-03-01 is a Monday; 10:00 in South Africa.
const at = (n: number) => `${day(n)}T08:00:00Z`;
const upkeep = (n: number) =>
  t.service<{ r: { reminders: number; renewals: number; digest: boolean } }>(
    `select public.fr_upkeep($1) r`,
    [at(n)]
  );

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [FUND]: 'fund@example.org',
    [EDITOR]: 'editor@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('funders upkeep', () => {
  it('is for the owner and the fundraising role; the run is the service only', async () => {
    await expect(t.as(EDITOR, `select public.fr_week()`)).rejects.toThrow(/fundraising/);
    await expect(t.as(EDITOR, `select public.fr_library()`)).rejects.toThrow(/fundraising/);
    await expect(t.as(FUND, `select public.fr_upkeep()`)).rejects.toThrow();
    await expect(t.as(FUND, `select * from public.fr_digest_mail_due()`)).rejects.toThrow();
    await expect(t.as(FUND, `select * from public.fr_templates`)).rejects.toThrow();
    await expect(t.as(FUND, `select public.fr_set_digest('email')`)).rejects.toThrow(/owner/);
  });

  it('makes reminders at 30, 14 and 3 days, once each and only the nearest (FR-21)', async () => {
    const org = await kept('Hope Trust');
    await call(org, { deadline: day(40) });
    await upkeep(0);
    expect((await upkeep(10))[0]?.r.reminders).toBe(1); // 30 days left
    expect((await upkeep(11))[0]?.r.reminders).toBe(0);
    expect((await upkeep(26))[0]?.r.reminders).toBe(1); // 14 days left
    expect((await upkeep(38))[0]?.r.reminders).toBe(1); // 2 days left: the 3-day step
    const late = await kept('Late Fund');
    await call(late, { deadline: day(45) });
    expect((await upkeep(40))[0]?.r.reminders).toBe(1); // first seen at 5 days: 14 only
    // Grouped per call, not by made_at: two runs a moment apart can share a timestamp on a slow machine.
    const steps = await t.owner<{ days: number[] }>(
      `select array_agg(days order by days desc) days from public.fr_reminders
        group by opportunity_id order by count(*) desc`
    );
    expect(steps.map((s) => s.days)).toEqual([[30, 14, 3], [14]]);
    // A closed call gets none.
    const shut = await kept('Shut Fund');
    await call(shut, { deadline: day(50), status: 'closed' });
    expect((await upkeep(41))[0]?.r.reminders).toBe(0);
  });

  it('moves the pipeline on events, forward only (FR-22)', async () => {
    const org = await kept('Hope Trust');
    expect(await stage(org)).toBe('researched');
    await t.as(FUND, `select public.fr_add_activity($1, 'proposal_sent', null, 'Sent by hand')`, [
      org
    ]);
    expect(await stage(org)).toBe('proposal_sent');
    const id = await call(org, { amount_max: 100000 });
    await call(org, { amount_max: 100000, received_on: '2027-02-01' }, id);
    expect(await stage(org)).toBe('funded');
    const won = await t.owner<{ status: string }>(
      `select status from public.fr_opportunities where id = $1`,
      [id]
    );
    expect(won[0]?.status).toBe('won');
    await call(org, { received_on: '2027-02-01', report_on: '2027-08-01' }, id);
    expect(await stage(org)).toBe('reporting');
    // A proposal for another round doesn't move it back.
    await t.as(FUND, `select public.fr_add_activity($1, 'proposal_sent', null, '')`, [org]);
    expect(await stage(org)).toBe('reporting');
    // Renewal 60 days before the grant ends, from the run.
    await call(org, { received_on: '2027-02-01', report_on: '2027-08-01', ends_on: day(70) }, id);
    expect((await upkeep(5))[0]?.r.renewals).toBe(0);
    expect((await upkeep(10))[0]?.r.renewals).toBe(1);
    expect(await stage(org)).toBe('renewal');
    const audit = await t.owner<{ why: string }>(
      `select after ->> 'why' why from public.audit_log where action = 'funders.stage_moved'
        order by id`
    );
    expect(audit.map((a) => a.why)).toEqual([
      'proposal sent',
      'money received',
      'report date set',
      'grant ends within 60 days'
    ]);
  });

  it('flags a re-checked source that died or changed, and clears it (FR-20)', async () => {
    const org = await kept('Hope Trust');
    await t.owner(`update public.fr_sources set checked_on = current_date - 91`);
    const plan = await one<{ id: string }[]>(`select public.fr_recheck_plan(10) r`);
    expect(plan).toHaveLength(1);
    const src = plan[0]?.id ?? '';
    const hash = (c: string) => c.repeat(64);
    expect(
      await one<string | null>(`select public.fr_source_checked($1, 'ok', $2) r`, [src, hash('a')])
    ).toBeNull();
    expect(await one<unknown[]>(`select public.fr_recheck_plan(10) r`)).toEqual([]);
    expect(
      await one<string>(`select public.fr_source_checked($1, 'ok', $2) r`, [src, hash('b')])
    ).toBe('changed');
    expect(
      await one<string>(`select public.fr_source_checked($1, 'status 404', null) r`, [src])
    ).toBe('dead');
    const week = await one<{ flags: { flag: string; note: string; organisation_id: string }[] }>(
      `select public.fr_week() r`
    );
    expect(week.flags).toMatchObject([{ flag: 'dead', note: 'status 404', organisation_id: org }]);
    await t.as(FUND, `select public.fr_clear_flag($1)`, [src]);
    expect((await one<{ flags: unknown[] }>(`select public.fr_week() r`)).flags).toEqual([]);
    await expect(t.as(FUND, `select public.fr_clear_flag($1)`, [src])).rejects.toThrow(/flagged/);
  });

  it('keeps facts and templates, and hides live counts under the minimum group', async () => {
    await t.as(FUND, `select public.fr_save_fact('kit_cost', 'Kit cost', 'About R150 a learner')`);
    await expect(
      t.as(FUND, `select public.fr_save_fact('learners_enrolled', 'Learners', '5')`)
    ).rejects.toThrow(/filled in/);
    await t.owner(
      `insert into public.stats_daily (day, measure, value) values
         (current_date, 'learners_enrolled', 25), (current_date - 3, 'badges_awarded', 4)`
    );
    const lib = await one<{
      facts: { key: string }[];
      live: Record<string, unknown>;
      templates: { kind: string }[];
    }>(`select public.fr_library() r`);
    expect(lib.facts.map((f) => f.key)).toEqual(['mission', 'website', 'kit_cost']);
    expect(lib.live).toMatchObject({ learners_enrolled: 25, badges_awarded: null, min_group: 10 });
    expect(lib.templates.map((x) => x.kind)).toEqual(['letter', 'report']);
    const id = await one<string>(
      `select public.fr_save_template(null, 'proposal', 'Kits proposal', 'Dear {{organisation}}') r`
    );
    await t.as(FUND, `select public.fr_remove_template($1)`, [id]);
    await t.as(FUND, `select public.fr_remove_fact('kit_cost')`);
  });

  it('makes the digest on Mondays and emails the owners when they chose email (FR-25)', async () => {
    const org = await kept('Hope Trust');
    await call(org, { deadline: day(20) });
    await one(`select public.fr_add_card('New Fund', null, 'Found', 'https://x.example.org/1') r`);
    expect((await upkeep(0))[0]?.r.digest).toBe(true);
    expect((await upkeep(0))[0]?.r.digest).toBe(false); // once a week
    expect((await upkeep(1))[0]?.r.digest).toBe(false); // Tuesday
    expect(await t.service(`select * from public.fr_digest_mail_due()`)).toEqual([]);
    await t.as(ROOT, `select public.fr_set_digest('email')`);
    await upkeep(7);
    const due = await t.service<{ id: string; email: string; body: Record<string, unknown[]> }>(
      `select * from public.fr_digest_mail_due()`
    );
    expect(due.map((d) => d.email)).toEqual(['root@example.org']);
    // The fundraising role sees the page, the owners get the email.
    expect(due[0]?.body.deadlines).toHaveLength(1);
    await t.service(`select public.fr_digest_mailed($1)`, [due[0]?.id]);
    expect(await t.service(`select * from public.fr_digest_mail_due()`)).toEqual([]);
    await t.as(ROOT, `select public.fr_set_digest('off')`);
    expect((await upkeep(14))[0]?.r.digest).toBe(false);
  });
});
