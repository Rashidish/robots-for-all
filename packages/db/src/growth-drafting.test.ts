// Growth engine GE-a1 (migration 0476): the story versioned and approved by the owner, the drafting
// switches (off, owner only), drafts labelled "AI draft" until a person approves them, final text
// only from an approved draft, and the claims check blocking approval (acceptance 2 and 3).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const FUND = '00000000-0000-4000-8000-000000000021';
const COMMS = '00000000-0000-4000-8000-000000000003';
const EDITOR = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const save = (
  who: string,
  body: string,
  o: { id?: string; kind?: string; org?: string; sources?: unknown[]; ai?: boolean } = {}
) =>
  one<string>(who, `select public.ge_draft_save($1, $2, 'A draft', $3, $4, $5::jsonb, $6) r`, [
    o.id ?? null,
    o.kind ?? 'proposal',
    body,
    o.org ?? null,
    JSON.stringify(o.sources ?? []),
    o.ai ?? false
  ]);
interface Draft {
  status: string;
  label: string | null;
  flags: { kind: string; text: string }[];
}
const draft = (who: string, id: string) => one<Draft>(who, `select public.ge_draft($1) r`, [id]);
const approve = (who: string, id: string) => t.as(who, `select public.ge_draft_approve($1)`, [id]);
const kept = async (name: string) => {
  const id = await one<string>(FUND, `select public.fr_add_card($1, null, 'Found', $2) r`, [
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

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org',
    [EDITOR]: 'editor@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('the story (GE-1)', () => {
  it('is proposed by writers and approved only by the owner, one version at a time', async () => {
    expect(await one(FUND, `select public.ge_story_propose('proof', 'First proof') r`)).toBe(1);
    expect(await one(COMMS, `select public.ge_story_propose('proof', 'Better proof') r`)).toBe(2);
    await expect(t.as(EDITOR, `select public.ge_story_propose('proof', 'No')`)).rejects.toThrow(
      /owner, fundraising or communications/
    );
    await expect(t.as(FUND, `select public.ge_story_approve('proof', 2)`)).rejects.toThrow(
      /only the owner/
    );
    await t.as(OWNER, `select public.ge_story_approve('proof', 1)`);
    const approved = () =>
      t.owner<{ value: string }>(`select value from public.ge_story_approved()`);
    expect((await approved()).map((r) => r.value)).toEqual(['First proof']);
    await t.as(OWNER, `select public.ge_story_approve('proof', 2)`);
    expect((await approved()).map((r) => r.value)).toEqual(['Better proof']);
    const audit = await t.owner(
      `select 1 from public.audit_log where action = 'growth.story_approved'`
    );
    expect(audit).toHaveLength(2);
  });
});

describe('drafting switches (GE-2)', () => {
  it('start off and only the owner turns one on', async () => {
    expect(await one(FUND, `select public.ge_switch_on('proposal') r`)).toBe(false);
    await expect(t.as(COMMS, `select public.ge_switch_set('social_ai', true)`)).rejects.toThrow(
      /only the owner/
    );
    await t.as(OWNER, `select public.ge_switch_set('social_ai', true)`);
    expect(await one(COMMS, `select public.ge_switch_on('social') r`)).toBe(true);
    expect(await one(COMMS, `select public.ge_switch_on('newsletter') r`)).toBe(false);
  });
});

describe('drafts and approval (GE-4, acceptance 2)', () => {
  it('keeps the AI draft label and no final text until a person approves it', async () => {
    const id = await save(FUND, 'We teach robotics with cardboard.', { ai: true });
    expect((await draft(FUND, id)).label).toBe('AI draft');
    await expect(t.as(FUND, `select public.ge_draft_final($1)`, [id])).rejects.toThrow(
      /approves a draft before/
    );
    await approve(FUND, id);
    const d = await draft(FUND, id);
    expect(d.status).toBe('approved');
    expect(d.label).toBeNull();
    expect(await one(FUND, `select public.ge_draft_final($1) r`, [id])).toBe(
      'We teach robotics with cardboard.'
    );
    // Editing takes it back to a draft, and the AI label comes back with it.
    await save(FUND, 'We teach robotics with card.', { id });
    expect((await draft(FUND, id)).label).toBe('AI draft');
    await expect(t.as(FUND, `select public.ge_draft_final($1)`, [id])).rejects.toThrow();
  });

  it('is written only by the roles for its kind', async () => {
    await expect(save(COMMS, 'Hello', { kind: 'proposal' })).rejects.toThrow(/role/);
    await expect(save(FUND, 'Hello', { kind: 'social' })).rejects.toThrow(/role/);
    const id = await save(COMMS, 'Hello', { kind: 'social' });
    await expect(draft(FUND, id)).rejects.toThrow(/role/);
    expect((await draft(OWNER, id)).status).toBe('draft');
  });

  it('needs a source for each fact listed', async () => {
    await expect(save(FUND, 'Hello', { sources: [{ fact: 'x' }] })).rejects.toThrow(/source/);
  });
});

describe('the claims check (GE-5, acceptance 3)', () => {
  it('flags a planned thing described as available and blocks approval until edited', async () => {
    const id = await save(COMMS, 'Schools get live session recording today.', {
      kind: 'newsletter'
    });
    const d = await draft(COMMS, id);
    expect(d.flags.map((f) => f.kind)).toEqual(['claim']);
    await expect(approve(COMMS, id)).rejects.toThrow(/claims check/);
    await save(COMMS, 'Live session recording is planned for later.', { id });
    expect((await draft(COMMS, id)).flags).toEqual([]);
    await approve(COMMS, id);
  });

  it('flags numbers without a source, but not grades, years or sourced numbers', async () => {
    const id = await save(FUND, 'We reached 4 500 learners in Grade 4 since 2026.');
    expect((await draft(FUND, id)).flags).toEqual([
      expect.objectContaining({ kind: 'number', text: expect.stringContaining('4500') })
    ]);
    await save(FUND, 'We reached 4 500 learners in Grade 4 since 2026.', {
      id,
      sources: [{ fact: '4,500 learners', source: 'Impact report, November 2026' }]
    });
    expect((await draft(FUND, id)).flags).toEqual([]);
  });

  it('flags a partner named without permission, except the one written to', async () => {
    const acme = await kept('Acme Trust');
    const other = await kept('Bright Futures Fund');
    const text = 'With Acme Trust and Bright Futures Fund we reach more learners.';
    const id = await save(FUND, text, { org: acme });
    expect((await draft(FUND, id)).flags).toEqual([
      expect.objectContaining({ kind: 'name', text: expect.stringContaining('Bright Futures') })
    ]);
    await t.as(FUND, `select public.fr_set_may_name($1, true)`, [other]);
    // Approval checks again, so permission given since the save counts.
    await approve(FUND, id);
    expect((await draft(FUND, id)).status).toBe('approved');
  });

  it('keeps the claims list for the owner and communications', async () => {
    await expect(
      t.as(FUND, `select public.ge_claim_save('Junior stories', 'planned', '')`)
    ).rejects.toThrow(/owner or communications/);
    await t.as(COMMS, `select public.ge_claim_save('Junior stories', 'built', '')`);
    const id = await save(COMMS, 'Junior stories are here.', { kind: 'social' });
    expect((await draft(COMMS, id)).flags).toEqual([]);
  });
});
