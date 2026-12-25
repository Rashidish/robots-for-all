// Growth engine GE-9 and GE-10 (migrations 0482 and 0483): How you heard about us is an optional
// word on the pilot form, counted only; owners move each entry through the pilot stages, every
// change audited and counted as a contact; counts by stage, kind and how they heard.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
let t: TestDb;

const send = (email: string, kind = 'school', heard: string | null = null) =>
  t.anon(
    `select public.submit_pilot_interest(p_name => 'Thandi', p_organisation => 'Sizwe Primary',
       p_role => 'Deputy principal', p_email => $1, p_kind => $2, p_pilot => 'both',
       p_province => 'GP', p_country => null, p_consent_version => '1.0', p_heard => $3)`,
    [email, kind, heard]
  );
const entry = async (email: string) =>
  (
    await t.owner<{ id: string; stage: string; heard: string | null }>(
      `select id, stage, heard from public.pilot_interest where email = $1`,
      [email]
    )
  )[0];

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [TEACHER]: 'teacher@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.record_legal_signoff('pilot_interest', $1)`, [
    'Pilot consent tick signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('pilot_interest', true)`);
});

describe('how you heard about us (GE-9)', () => {
  it('is optional, one of six words, and the old call still works', async () => {
    await send('a@example.org', 'school', 'linkedin');
    await send('b@example.org');
    await t.anon(
      `select public.submit_pilot_interest('Sipho', 'Ubuntu Club', 'Coach', 'c@example.org',
         'club', 'lessons', 'WC', null, '1.0', '')`
    );
    expect((await entry('a@example.org'))?.heard).toBe('linkedin');
    expect((await entry('b@example.org'))?.heard).toBeNull();
    expect((await entry('c@example.org'))?.heard).toBeNull();
    await expect(
      send('d@example.org', 'school', 'https://example.org/?utm_source=x')
    ).rejects.toThrow();
  });
});

describe('the pilot tracker (GE-10)', () => {
  it('starts new; owners move it along, audited, and each move counts as a contact', async () => {
    await send('a@example.org');
    const e = await entry('a@example.org');
    expect(e?.stage).toBe('new');
    await t.owner(
      `update public.pilot_interest set last_contact_at = now() - interval '11 months'
        where id = $1`,
      [e?.id]
    );
    await expect(
      t.as(TEACHER, `select public.set_pilot_interest_stage($1, 'live')`, [e?.id])
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.set_pilot_interest_stage($1, 'won')`, [e?.id])
    ).rejects.toThrow(/no such stage/);
    await t.as(ROOT, `select public.set_pilot_interest_stage($1, 'setting_up')`, [e?.id]);
    await t.as(ROOT, `select public.set_pilot_interest_stage($1, 'setting_up')`, [e?.id]);
    await t.as(ROOT, `select public.set_pilot_interest_stage($1, 'live')`, [e?.id]);
    const [row] = await t.owner<{ stage: string; recent: boolean }>(
      `select stage, last_contact_at > now() - interval '1 minute' as recent
         from public.pilot_interest where id = $1`,
      [e?.id]
    );
    expect(row).toEqual({ stage: 'live', recent: true });
    const audit = await t.owner<{ before: unknown; after: unknown }>(
      `select before, after from public.audit_log where action = 'pilot.stage' order by id`
    );
    expect(audit).toEqual([
      { before: { stage: 'new' }, after: { stage: 'setting_up' } },
      { before: { stage: 'setting_up' }, after: { stage: 'live' } }
    ]);
    // Mark contacted leaves a later stage as it is.
    await t.as(ROOT, `select public.set_pilot_interest_contacted($1)`, [e?.id]);
    expect((await entry('a@example.org'))?.stage).toBe('live');
  });

  it('keeps the 12-month rule whatever the stage', async () => {
    await send('a@example.org');
    const e = await entry('a@example.org');
    await t.as(ROOT, `select public.set_pilot_interest_stage($1, 'testimonial')`, [e?.id]);
    await t.owner(
      `update public.pilot_interest set last_contact_at = now() - interval '13 months'
        where id = $1`,
      [e?.id]
    );
    await t.service(`select public.forget_old_pilot_interest()`);
    expect(await entry('a@example.org')).toBeUndefined();
  });

  it('counts by stage, kind and how they heard, for owners only', async () => {
    await send('a@example.org', 'school', 'talk');
    await send('b@example.org', 'school', 'talk');
    await send('c@example.org', 'foundation');
    const c = await entry('c@example.org');
    await t.as(ROOT, `select public.set_pilot_interest_stage($1, 'contacted')`, [c?.id]);
    await expect(t.as(TEACHER, `select * from public.pilot_interest_counts()`)).rejects.toThrow(
      /owner/
    );
    expect(await t.as(ROOT, `select * from public.pilot_interest_counts()`)).toEqual([
      { stage: 'contacted', kind: 'foundation', heard: null, n: 1 },
      { stage: 'new', kind: 'school', heard: 'talk', n: 2 }
    ]);
  });
});
