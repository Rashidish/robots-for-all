// Newsletter NL-c2 (migration 0139): AI wording counted like a helper question, "AI drafted"
// until a person edits it, and the sponsor slot switch (off at first, owner only).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const PARENT = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

const ed = (title: string, blocks: unknown[] = [{ type: 'text', text: 'Hi' }]) =>
  JSON.stringify({ title, blocks });
const SPONSORED = ed('For adults', [
  { type: 'text', text: 'Hi' },
  { type: 'sponsor', text: 'Rhino Run is sponsored by a friend' }
]);
const save = (who: string, adult = ed('For adults')) =>
  t
    .as<{ id: string }>(
      who,
      `select public.newsletter_issue_save(null, '2026-12', 0, 'en', $1::jsonb, $2::jsonb) as id`,
      [adult, ed('For you')]
    )
    .then((r) => r[0]?.id ?? '');
const take = (who: string) =>
  t.as<{ r: string | null }>(who, `select public.newsletter_ai_take() as r`).then((x) => x[0]?.r);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

describe('AI wording for the newsletter (NL-5)', () => {
  it('is for the owner or communications, while the helper is on and within its caps', async () => {
    await expect(take(PARENT)).rejects.toThrow(/owner or communications/);
    expect(await take(COMMS)).toBe('off');
    await t.as(
      OWNER,
      `select public.helper_settings_update('{"enabled": true, "adult_daily": 2}'::jsonb)`
    );
    expect(await take(COMMS)).toBeNull();
    expect(await take(COMMS)).toBeNull();
    expect(await take(COMMS)).toBe('daily_cap');
    const [m] = await t.owner<{ questions: number }>(`select questions from public.helper_month`);
    expect(m?.questions).toBe(2);
  });

  it('keeps an issue "AI drafted" from approval until a person edits it', async () => {
    const id = await save(COMMS);
    await t.as(COMMS, `select public.newsletter_issue_mark_ai($1, true)`, [id]);
    await expect(t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id])).rejects.toThrow(
      /AI drafted/
    );
    await t.as(COMMS, `select public.newsletter_issue_mark_ai($1, false)`, [id]);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    const [row] = await t.owner<{ status: string; ai_drafted: boolean }>(
      `select status, ai_drafted from public.newsletter_issues`
    );
    expect(row).toEqual({ status: 'published', ai_drafted: false });
  });
});

describe('the sponsor slot (NL-11)', () => {
  it('is off at first: no sponsor line is saved, and only the owner switches it', async () => {
    await expect(save(COMMS, SPONSORED)).rejects.toThrow(/sponsor slot is switched off/);
    await expect(t.as(COMMS, `select public.newsletter_sponsor_switch(true)`)).rejects.toThrow(
      /only the owner/
    );
    await t.as(OWNER, `select public.newsletter_sponsor_switch(true)`);
    const [s] = await t.as<{ sponsor_slot: boolean }>(
      COMMS,
      `select * from public.newsletter_settings_read()`
    );
    expect(s?.sponsor_slot).toBe(true);
    expect(await save(COMMS, SPONSORED)).toMatch(/-/);
  });

  it('switching it off takes every sponsor line out', async () => {
    await t.as(OWNER, `select public.newsletter_sponsor_switch(true)`);
    const id = await save(COMMS, SPONSORED);
    await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
    await t.as(OWNER, `select public.newsletter_sponsor_switch(false)`);
    const [row] = await t.owner<{ types: string[] }>(
      `select array(select b ->> 'type' from jsonb_array_elements(adult -> 'en' -> 'blocks') b)
         as types from public.newsletter_issues`
    );
    expect(row?.types).toEqual(['text']);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'newsletter.sponsor_slot'`
    );
    expect(audit).toHaveLength(2);
  });
});
