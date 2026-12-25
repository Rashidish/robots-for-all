// Growth engine GE-a2 (migration 0477): before any AI draft the database checks the writer's role,
// the drafting switch (acceptance 1), the monthly cap and the platform's helper budget, and gives
// back only the allow-listed inputs: never a contact's email or role, a pilot entry or a learner
// (acceptance 4). The helper service records the cost.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const FUND = '00000000-0000-4000-8000-000000000021';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

interface Take {
  reason: string | null;
  inputs?: Record<string, unknown>;
  organisation?: string | null;
  max_tokens?: number;
}
const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const take = (who: string, kind: string, call: string | null = null) =>
  one<Take>(who, `select public.ge_draft_take($1, $2) r`, [kind, call]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(OWNER, `select public.helper_settings_update('{"enabled": true}'::jsonb)`);
});

describe('taking a draft (GE-2, GE-3)', () => {
  it('says off while the switch is off, and counts nothing (acceptance 1)', async () => {
    expect(await take(FUND, 'proposal')).toEqual({ reason: 'off' });
    expect(await t.owner(`select 1 from public.ge_month`)).toHaveLength(0);
    await expect(take(COMMS, 'proposal')).rejects.toThrow(/role/);
  });

  it('stops at the monthly cap and the platform budget', async () => {
    await t.as(OWNER, `select public.ge_switch_set('social_ai', true)`);
    await t.as(OWNER, `select public.ge_settings_update(300, 200, 1500)`);
    expect((await take(COMMS, 'social')).reason).toBeNull();
    await t.service(`select public.ge_draft_record(150)`);
    expect((await take(COMMS, 'social')).reason).toBe('month_cap');
    await t.as(OWNER, `select public.ge_settings_update(100000, 200, 1500)`);
    await t.as(OWNER, `select public.helper_settings_update('{"month_budget_cents": 100}'::jsonb)`);
    expect((await take(COMMS, 'social')).reason).toBe('budget');
    const [m] = await t.owner<{ spend_cents: number }>(
      `select spend_cents from public.helper_month`
    );
    expect(m?.spend_cents).toBe(150);
    await expect(t.as(COMMS, `select public.ge_draft_record(10)`)).rejects.toThrow();
  });

  it('gives only the allow-listed inputs, never a contact (acceptance 4)', async () => {
    await t.as(OWNER, `select public.ge_switch_set('funders_ai', true)`);
    await t.as(FUND, `select public.ge_story_propose('the_ask', 'Fund 20 school clubs')`);
    await t.as(OWNER, `select public.ge_story_approve('the_ask', 1)`);
    await t.as(FUND, `select public.ge_story_propose('proof', 'Not approved yet')`);
    const org = await one<string>(
      FUND,
      `select public.fr_add_card('Acme Trust', null, 'Found', 'https://acme.example.org') r`
    );
    await t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
      org,
      JSON.stringify({ name: 'Acme Trust', kind: 'foundation_trust' })
    ]);
    await t.as(
      FUND,
      `select public.fr_add_contact($1, 'CSI manager', 'csi.lead@acme.example.org', null)`,
      [org]
    );
    const call = await one<string>(FUND, `select public.fr_save_opportunity(null, $1, $2) r`, [
      org,
      JSON.stringify({ title: 'STEM grant 2027', pays_for: 'Kits for schools' })
    ]);
    const got = await take(FUND, 'proposal', call);
    expect(got.reason).toBeNull();
    expect(got.organisation).toBe(org);
    expect(Object.keys(got.inputs ?? {}).sort()).toEqual([
      'call',
      'facts',
      'kind',
      'live',
      'packages',
      'story'
    ]);
    expect(got.inputs?.story).toEqual({ the_ask: 'Fund 20 school clubs' });
    const text = JSON.stringify(got.inputs);
    expect(text).toContain('STEM grant 2027');
    expect(text).not.toContain('csi.lead');
    expect(text).not.toContain('CSI manager');
    expect(text).not.toContain('@');
  });
});

describe('proposal packs from a funding call (GE-6)', () => {
  it('makes a letter and a proposal to the funder, each sourced and clear of the claims check', async () => {
    await t.as(
      FUND,
      `select public.ge_story_propose('problem', 'Most schools have no robotics kit')`
    );
    await t.as(OWNER, `select public.ge_story_approve('problem', 1)`);
    await t.as(FUND, `select public.fr_save_fact('kit_cost', 'Kit cost per club', 'R350 a club')`);
    const org = await one<string>(
      FUND,
      `select public.fr_add_card('Acme Trust', null, 'Found', 'https://acme.example.org') r`
    );
    await t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
      org,
      JSON.stringify({ name: 'Acme Trust', kind: 'foundation_trust' })
    ]);
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [org]);
    const call = await one<string>(FUND, `select public.fr_save_opportunity(null, $1, $2) r`, [
      org,
      JSON.stringify({
        title: 'STEM grant',
        amount_min: 50000,
        amount_max: 250000,
        deadline: '2027-03-31',
        pays_for: 'Kits for schools'
      })
    ]);
    await expect(t.as(COMMS, `select public.ge_proposal_pack($1)`, [call])).rejects.toThrow(/role/);
    const pack = await one<{ letter: string; proposal: string }>(
      FUND,
      `select public.ge_proposal_pack($1) r`,
      [call]
    );
    interface D {
      kind: string;
      body: string;
      organisation: string;
      ai: boolean;
      flags: unknown[];
      sources: { source: string }[];
    }
    const proposal = await one<D>(FUND, `select public.ge_draft($1) r`, [pack.proposal]);
    expect(proposal.kind).toBe('proposal');
    expect(proposal.organisation).toBe('Acme Trust');
    expect(proposal.ai).toBe(false);
    expect(proposal.body).toContain('Most schools have no robotics kit');
    expect(proposal.body).toContain('Funder-ready programme');
    expect(proposal.body).toContain('A cyber-safe school in one term (planned)');
    expect(proposal.body).toContain('R350 a club');
    expect(proposal.body).toContain('R50000 to R250000');
    expect(proposal.flags).toEqual([]);
    expect(proposal.sources.map((s) => s.source)).toContain('Funding call: STEM grant');
    const letter = await one<D>(FUND, `select public.ge_draft($1) r`, [pack.letter]);
    expect(letter.kind).toBe('letter');
    expect(letter.flags).toEqual([]);
  });
});
