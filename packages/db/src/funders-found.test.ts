// Partners and funders register FR-b2a (migration 0371): links and uploads. The known funder
// names list, the plan the back office reads with, and names a person ticked becoming cards or
// joining the organisation with the same name, keeping where they were found (an upload has no
// address).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const EDITOR = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

const one = async <T>(sql: string, args: unknown[] = []): Promise<T> => {
  const r = (await t.as<{ v: T }>(FUND, sql, args))[0];
  if (!r) throw new Error('no row');
  return r.v;
};
const found = (p: Record<string, unknown>) =>
  one<string>(`select public.fr_collect_found($1) v`, [JSON.stringify(p)]);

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

describe('funders links and uploads', () => {
  it('are for the owner and the fundraising role only', async () => {
    await expect(t.as(EDITOR, `select public.fr_found_plan()`)).rejects.toThrow(/fundraising/);
    await expect(
      t.as(EDITOR, `select public.fr_collect_found($1)`, [JSON.stringify({ name: 'X Trust' })])
    ).rejects.toThrow(/fundraising/);
    await expect(t.as(FUND, `select * from public.fr_known_names`)).rejects.toThrow();
    await expect(t.anon(`select public.fr_known_name_list()`)).rejects.toThrow();
  });

  it('keeps the known names once each, replacing the list', async () => {
    expect(
      await one<number>(`select public.fr_save_known_names($1) v`, [
        ['Ubuntu Bank CSI', ' ubuntu bank csi ', 'The Sizwe Trust', 'ab', '']
      ])
    ).toBe(2);
    const list = await t.as<{ n: string }>(FUND, `select n from public.fr_known_name_list() n`);
    expect(list.map((r) => r.n)).toEqual(['The Sizwe Trust', 'Ubuntu Bank CSI']);
    await t.as(FUND, `select public.fr_save_known_names($1)`, [['Kgotso Fund']]);
    const plan = await one<{ known: string[]; register: unknown[]; fit_tags: unknown[] }>(
      `select public.fr_found_plan() v`
    );
    expect(plan.known).toEqual(['Kgotso Fund']);
    expect(plan.register).toEqual([]);
    expect(plan.fit_tags.length).toBeGreaterThan(0);
  });

  it('makes a card from a link, and joins it by name from an upload with no address', async () => {
    const a = await found({
      name: 'Sizwe Maths Foundation',
      fact: 'Named in the Hope annual report',
      url: 'https://hope.example.org/report.pdf',
      excerpt: 'The Sizwe Maths Foundation ran coding camps.',
      fit_tags: ['foundation_phase_coding', 'not_a_tag'],
      kind: 'foundation_trust'
    });
    const b = await found({
      name: 'The Sizwe Maths Foundation NPC',
      fact: 'Hello World issue 25 (uploaded PDF)',
      fit_tags: ['girls_stem'],
      kind: 'not_a_kind'
    });
    expect(b).toBe(a);
    const org = await one<{
      card: string;
      kind: string;
      fit_tags: string[];
      source_list: { fact: string; url: string | null }[];
      opportunities: unknown[];
    }>(`select public.fr_organisation($1) v`, [a]);
    expect(org.card).toBe('to_check');
    expect(org.kind).toBe('foundation_trust');
    expect(org.fit_tags.sort()).toEqual(['foundation_phase_coding', 'girls_stem']);
    expect(org.source_list.map((s) => [s.fact, s.url]).sort()).toEqual([
      ['Hello World issue 25 (uploaded PDF)', null],
      ['Named in the Hope annual report', 'https://hope.example.org/report.pdf']
    ]);
    const plan = await one<{ register: { id: string; card: string }[] }>(
      `select public.fr_found_plan() v`
    );
    expect(plan.register).toEqual([{ id: a, name: 'Sizwe Maths Foundation', card: 'to_check' }]);
    // A mention makes no funding call.
    expect(org.opportunities).toEqual([]);
  });

  it("keeps a kept card's labels and refuses no name or a plain http link", async () => {
    const a = await found({
      name: 'Kgotso Fund',
      fact: 'Seen',
      fit_tags: [],
      kind: 'foundation_trust'
    });
    await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [a]);
    await found({ name: 'Kgotso Fund', fact: 'Seen again', fit_tags: ['girls_stem'] });
    const org = await one<{ fit_tags: string[] }>(`select public.fr_organisation($1) v`, [a]);
    expect(org.fit_tags).toEqual([]);
    await expect(found({ name: ' ', fact: 'x' })).rejects.toThrow(/name/);
    await expect(
      found({ name: 'Kgotso Fund', fact: 'x', url: 'http://kgotso.example.org' })
    ).rejects.toThrow(/https/);
  });
});
