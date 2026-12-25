// Partner trainers OP-a3 (migration 0473; docs/specs/outcome-packages.md §5a.1): verified and
// listed like coaches, with the same safeguarding checks and training on our material.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TRAINER = '00000000-0000-4000-8000-000000000012';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const VERIFIER = '00000000-0000-4000-8000-000000000041';
const SUPPORT = '00000000-0000-4000-8000-000000000042';
let t: TestDb;

const KINDS = [
  'identity',
  'police_clearance',
  'nrso',
  'child_protection',
  'code_of_conduct',
  'training'
];
const today = () => new Date().toISOString().slice(0, 10);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TRAINER]: 'trainer@example.org',
    [STRANGER]: 'stranger@example.org',
    [VERIFIER]: 'verifier@example.org',
    [SUPPORT]: 'support@example.org'
  });
  for (const u of [TRAINER, STRANGER, VERIFIER, SUPPORT])
    await t.as(u, `select public.touch_adult()`);
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  await t.as(ROOT, `select public.grant_role($1, 'support')`, [SUPPORT]);
});

const add = (who = VERIFIER, email = 'Trainer@Example.org', offers = ['talks', 'training_days']) =>
  t.as(who, `select public.partner_trainer_add($1, 'Lookout Training', $2::text[])`, [
    email,
    offers
  ]);
const record = (kind: string, who = VERIFIER, done = today()) =>
  t.as(who, `select public.partner_trainer_record($1, $2, $3::date)`, [TRAINER, kind, done]);
const trained = (offer: string, who = VERIFIER) =>
  t.as(who, `select public.partner_trainer_trained($1, $2, $3::date)`, [TRAINER, offer, today()]);
const verified = async () =>
  (await t.owner<{ v: boolean }>(`select public.partner_trainer_verified($1) as v`, [TRAINER]))[0]
    ?.v;

describe('partner trainers', () => {
  it('only coach verifiers and support add and list them', async () => {
    await expect(add(STRANGER)).rejects.toThrow(/coach verifier or support/);
    await expect(t.as(STRANGER, `select * from public.partner_trainer_list()`)).rejects.toThrow(
      /coach verifier or support/
    );
    await add();
    const list = await t.as<{ partner: string; offers: string[]; ready: boolean }>(
      SUPPORT,
      `select partner, offers, ready from public.partner_trainer_list()`
    );
    expect(list).toEqual([
      { partner: 'Lookout Training', offers: ['talks', 'training_days'], ready: false }
    ]);
    await expect(add(VERIFIER, 'nobody@example.org')).rejects.toThrow(/no adult account/);
    await expect(add(VERIFIER, 'trainer@example.org', ['coding'])).rejects.toThrow(
      /training days, talks or both/
    );
    await expect(add(VERIFIER, 'verifier@example.org')).rejects.toThrow(/another verifier/);
  });

  it('are verified only after every check and their training, never by themselves', async () => {
    await add();
    await expect(
      t.as(VERIFIER, `select public.partner_trainer_verify($1)`, [TRAINER])
    ).rejects.toThrow(/every required check/);
    for (const k of KINDS) await record(k);
    await trained('talks');
    await expect(
      t.as(VERIFIER, `select public.partner_trainer_verify($1)`, [TRAINER])
    ).rejects.toThrow(/every required check/);
    await trained('training_days');
    await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [TRAINER]);
    await expect(
      t.as(TRAINER, `select public.partner_trainer_verify($1)`, [TRAINER])
    ).rejects.toThrow(/another verifier/);
    await expect(record('identity', TRAINER)).rejects.toThrow(/another verifier/);
    await t.as(VERIFIER, `select public.partner_trainer_verify($1)`, [TRAINER]);
    expect(await verified()).toBe(true);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'partners.%' order by id`
    );
    expect(audit.map((a) => a.action)).toContain('partners.trainer_verified');
  });

  it('lapse when a check runs out, and stop with a reason', async () => {
    await add(VERIFIER, 'trainer@example.org', ['talks']);
    for (const k of KINDS) await record(k);
    await trained('talks');
    await t.as(VERIFIER, `select public.partner_trainer_verify($1)`, [TRAINER]);
    await t.owner(
      `update public.live_check_kinds set valid_months = 12 where key = 'police_clearance'`
    );
    await record('police_clearance', VERIFIER, '2020-01-01');
    expect(await verified()).toBe(false);
    await record('police_clearance');
    expect(await verified()).toBe(true);
    await expect(
      t.as(SUPPORT, `select public.partner_trainer_revoke($1, 'x')`, [TRAINER])
    ).rejects.toThrow(/say why/);
    await t.as(SUPPORT, `select public.partner_trainer_revoke($1, 'Left the partner')`, [TRAINER]);
    expect(await verified()).toBe(false);
    await expect(add(VERIFIER, 'trainer@example.org', ['talks'])).rejects.toThrow(/was stopped/);
  });

  it('show the coach checks and the training for what they deliver', async () => {
    await add(VERIFIER, 'trainer@example.org', ['talks']);
    const rows = await t.as<{ kind: string }>(
      VERIFIER,
      `select kind from public.partner_trainer_checks_of($1)`,
      [TRAINER]
    );
    expect(rows.map((r) => r.kind)).toEqual([...KINDS, 'material:talks']);
    await expect(trained('training_days')).rejects.toThrow(/don't deliver that/);
  });

  it('never make anyone a live coach', async () => {
    await add();
    const [c] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.live_coaches where user_id = $1`,
      [TRAINER]
    );
    expect(c?.n).toBe(0);
  });
});
