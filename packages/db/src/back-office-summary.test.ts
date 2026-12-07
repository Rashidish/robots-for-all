// The back-office home's summary cards (migration 0113; brand §5b): back-office users only, and
// legal switches and AI spend for owners only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const EDITOR = '00000000-0000-4000-8000-000000000003';
const TEACHER = '00000000-0000-4000-8000-000000000011';
let t: TestDb;

interface Summary {
  waiting_review: number;
  events_this_month: number;
  legal_switches_on: number | null;
  legal_switches_total: number | null;
  ai_spend_cents: number | null;
  ai_budget_cents: number | null;
}
const summary = async (user: string, mfa = true) => {
  const [row] = await t.as<{ s: Summary }>(user, `select public.back_office_summary() as s`, [], {
    mfa
  });
  return row?.s;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [EDITOR]: 'editor@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
  await t.as(TEACHER, `select public.touch_adult()`);
  // Two lessons sent for review; one of them then approved.
  await t.owner(
    `insert into public.content_reviews (content_type, content_id, decision, user_id, at) values
       ('lesson', 'p1-crank-01', 'sent_for_review', $1, now() - interval '2 days'),
       ('lesson', 'p1-crank-01', 'approved', $1, now() - interval '1 day'),
       ('lesson', 'p1-gear-01', 'sent_for_review', $1, now())`,
    [EDITOR]
  );
});

describe('back-office summary', () => {
  it('counts items still waiting for review, for any back-office user', async () => {
    const s = await summary(EDITOR);
    expect(s?.waiting_review).toBe(1);
    expect(s?.events_this_month).toBe(0);
    expect(s?.legal_switches_on).toBeNull();
    expect(s?.ai_spend_cents).toBeNull();
  });

  it('adds legal switches and AI spend for owners', async () => {
    const s = await summary(OWNER);
    expect(s?.legal_switches_on).toBe(0);
    expect(s?.legal_switches_total).toBeGreaterThan(0);
    expect(s?.ai_spend_cents).toBe(0);
    expect(typeof s?.ai_budget_cents).toBe('number');
  });

  it('refuses people outside the back office and back-office users without MFA', async () => {
    await expect(summary(TEACHER)).rejects.toThrow(/only back-office users/);
    await expect(summary(EDITOR, false)).rejects.toThrow(/only back-office users/);
  });
});
