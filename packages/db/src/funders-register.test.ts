// Partners and funders register FR-a (migration 0355): cards, the approval queue, duplicates by
// domain or name, the rule-based priority score with overrides, the pipeline, and access for the
// owner and the fundraising role only, every change audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const EDITOR = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

interface Row {
  id: string;
  name: string;
  card: string;
  stage: string;
  fit: number;
  size: number;
  likelihood: number;
  score: number;
  ready: boolean;
  sources: number;
  next_deadline: string | null;
}

const card = async (name: string, website: string | null, src = 'https://news.example.org/a') =>
  (
    await t.as<{ id: string }>(
      FUND,
      `select public.fr_add_card($1, $2, 'Found in the news', $3) id`,
      [name, website, src]
    )
  )[0]?.id ?? '';
const queue = () =>
  t.as<{ r: Row }>(FUND, `select r from public.fr_queue() r`).then((x) => x.map((y) => y.r));
const register = () =>
  t.as<{ r: Row }>(FUND, `select r from public.fr_register() r`).then((x) => x.map((y) => y.r));
const top = async (): Promise<Row> => {
  const r = (await register())[0];
  if (!r) throw new Error('empty register');
  return r;
};
const save = (id: string, p: Record<string, unknown>) =>
  t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
    id,
    JSON.stringify({
      name: 'Hope Trust',
      website: 'https://hope.example.org',
      kind: 'foundation_trust',
      ...p
    })
  ]);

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

describe('funders register', () => {
  it('is for the owner and the fundraising role only', async () => {
    await expect(t.as(EDITOR, `select * from public.fr_queue()`)).rejects.toThrow(/fundraising/);
    await expect(t.anon(`select * from public.fr_organisations`)).rejects.toThrow();
    await expect(t.as(FUND, `select * from public.fr_organisations`)).rejects.toThrow();
    await expect(
      t.as(FUND, `select * from public.fr_queue()`, [], { mfa: false })
    ).rejects.toThrow();
    expect(await t.as(ROOT, `select * from public.fr_register()`)).toEqual([]);
  });

  it('joins cards for the same domain or name and keeps every source (FR-17)', async () => {
    const a = await card('Hope Trust', 'https://www.Hope.example.org/csi?x=1');
    const b = await card('Another name', 'http://hope.example.org', 'https://feed.example.org/2');
    const c = await card('The Hope Trust (Pty) Ltd', null, 'https://feed.example.org/3');
    expect(b).toBe(a);
    expect(c).toBe(a);
    const q = await queue();
    expect(q).toHaveLength(1);
    expect(q[0]?.sources).toBe(3);
    const other = await card('Bright Futures', 'https://bright.example.org');
    expect(other).not.toBe(a);
    await t.as(FUND, `select public.fr_merge($1, $2)`, [a, other]);
    expect((await queue()).map((r) => r.sources)).toEqual([4]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'funders.%' order by id`
    );
    expect(audit.map((x) => x.action)).toEqual([
      'funders.card_added',
      'funders.card_joined',
      'funders.card_joined',
      'funders.card_added',
      'funders.merged'
    ]);
  });

  it('lists nothing until a person keeps the card; reject needs a reason; snooze hides it (FR-18)', async () => {
    const a = await card('Hope Trust', 'https://hope.example.org');
    const b = await card('Bright Futures', 'https://bright.example.org');
    await expect(
      t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [a])
    ).rejects.toThrow(/kind/);
    await save(a, {});
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [a]);
    await expect(
      t.as(FUND, `select public.fr_decide($1, 'reject', ' ', null)`, [b])
    ).rejects.toThrow(/reason/);
    await t.as(FUND, `select public.fr_decide($1, 'snooze', null, null)`, [b]);
    expect(await queue()).toEqual([]);
    const reg = await register();
    expect(reg.map((r) => [r.name, r.card, r.stage])).toEqual([
      ['Hope Trust', 'kept', 'researched']
    ]);
    await t.owner(`update public.fr_organisations set snoozed_until = current_date where id = $1`, [
      b
    ]);
    expect((await queue()).map((r) => r.name)).toEqual(['Bright Futures']);
  });

  it('scores fit × size × likelihood by rules, each part overridable (FR-10)', async () => {
    const a = await card('Hope Trust', 'https://hope.example.org');
    await save(a, { fit_tags: ['robotics_kits', 'girls_stem'], needs: ['npo'] });
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [a]);
    let r = await top();
    expect([r.fit, r.size, r.likelihood, r.score, r.ready]).toEqual([3, 1, 1, 3, false]);

    await t.as(FUND, `select public.fr_set_have(array['npo','pbo_18a'])`);
    await t.as(FUND, `select public.fr_save_opportunity(null, $1, $2)`, [
      a,
      JSON.stringify({
        title: 'Kits grant',
        amount_min: 100000,
        amount_max: 300000,
        deadline: '2099-03-31'
      })
    ]);
    await t.as(FUND, `select public.fr_add_activity($1, 'email_sent', null, 'First letter')`, [a]);
    r = await top();
    expect([r.fit, r.size, r.likelihood, r.score, r.ready]).toEqual([3, 4, 4, 48, true]);
    expect(r.next_deadline).toBe('2099-03-31');

    await save(a, {
      fit_tags: ['robotics_kits', 'girls_stem'],
      needs: ['npo'],
      gives_to_similar: true,
      fit_set: 5
    });
    r = await top();
    expect([r.fit, r.likelihood, r.score]).toEqual([5, 5, 100]);
    await expect(save(a, { fit_tags: ['knitting'] })).rejects.toThrow(/fit tag/);
    await expect(save(a, { fit_set: 9 })).rejects.toThrow();
  });

  it('moves along the pipeline; Declined needs a reason (FR-9)', async () => {
    const a = await card('Hope Trust', 'https://hope.example.org');
    await expect(
      t.as(FUND, `select public.fr_set_stage($1, 'contacted', null, null)`, [a])
    ).rejects.toThrow(/keep/);
    await save(a, {});
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [a]);
    await t.as(FUND, `select public.fr_set_stage($1, 'contacted', null, null)`, [a]);
    await expect(
      t.as(FUND, `select public.fr_set_stage($1, 'declined', '', null)`, [a])
    ).rejects.toThrow(/reason/);
    await t.as(FUND, `select public.fr_set_stage($1, 'declined', 'Not this year', '2099-01-15')`, [
      a
    ]);
    const o = (
      await t.as<{ o: { stage: string; try_again_on: string } }>(
        FUND,
        `select public.fr_organisation($1) o`,
        [a]
      )
    )[0]?.o;
    expect([o?.stage, o?.try_again_on]).toEqual(['declined', '2099-01-15']);
  });

  it('keeps contacts role-based with an email or a form link (FR-3)', async () => {
    const a = await card('Hope Trust', 'https://hope.example.org');
    await t.as(
      FUND,
      `select public.fr_add_contact($1, 'CSI manager', ' CSI@Hope.example.org ', null)`,
      [a]
    );
    await expect(
      t.as(FUND, `select public.fr_add_contact($1, 'Grants', null, null)`, [a])
    ).rejects.toThrow();
    const o = (
      await t.as<{ o: { contacts: { role: string; email: string }[] } }>(
        FUND,
        `select public.fr_organisation($1) o`,
        [a]
      )
    )[0]?.o;
    expect(o?.contacts.map((c) => [c.role, c.email])).toEqual([
      ['CSI manager', 'csi@hope.example.org']
    ]);
  });
});
