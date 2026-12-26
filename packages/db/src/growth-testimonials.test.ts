// Growth engine GE-e (GE-13, acceptance 6; migration 0501): adult testimonials with consent per
// quote, behind the testimonials legal switch; withdrawn ones lose their words at once, leave the
// list drafts may use and every draft that used them; a draft may cite one only where the giver
// agreed, and never while the switch is off.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000021';
const COMMS = '00000000-0000-4000-8000-000000000003';
const EDITOR = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const QUOTE = 'Our learners built a crank robot in one lesson and loved it.';
const add = (
  who: string,
  o: { uses?: string[]; noChild?: boolean; showName?: boolean; quote?: string } = {}
) =>
  one<string>(
    who,
    `select public.ge_testimonial_add('Nomsa Dlamini', 'teacher', 'Sizwe Primary', $1, $2, true,
       true, $3::text[], '1.0', current_date - 1, 'email', $4) r`,
    [o.quote ?? QUOTE, o.showName ?? true, o.uses ?? ['proposals'], o.noChild ?? true]
  );
const save = (who: string, body: string, kind: string, sources: unknown[], id?: string) =>
  one<string>(who, `select public.ge_draft_save($1, $2, 'A draft', $3, null, $4::jsonb, false) r`, [
    id ?? null,
    kind,
    body,
    JSON.stringify(sources)
  ]);
interface Draft {
  body: string;
  status: string;
  sources: { fact: string; source: string }[];
  flags: { kind: string; text: string }[];
}
const draft = (who: string, id: string) => one<Draft>(who, `select public.ge_draft($1) r`, [id]);
interface List {
  open: boolean;
  active: { id: string; quote: string; credit: string; source: string }[];
  withdrawn: { id: string; takedown_by: string; taken_down_at: string | null }[];
}
const list = (who: string) => one<List>(who, `select public.ge_testimonials_list() r`);
const switchTo = async (on: boolean) => {
  if (on)
    await t.as(ROOT, `select public.record_legal_signoff('testimonials', $1)`, [
      'Testimonial consent wording signed off'
    ]);
  await t.as(ROOT, `select public.set_legal_switch('testimonials', $1)`, [on]);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org',
    [EDITOR]: 'editor@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('adult testimonials (GE-13)', () => {
  it('are refused while the legal switch is off, and only for our growth roles', async () => {
    await expect(add(FUND)).rejects.toThrow(/legal switch/);
    await switchTo(true);
    await expect(add(EDITOR)).rejects.toThrow(/owner, fundraising or communications/);
    await expect(add(FUND, { noChild: false })).rejects.toThrow(/child/);
    await expect(add(FUND, { uses: ['billboards'] })).rejects.toThrow();
    const id = await add(FUND, { showName: false });
    const { active } = await list(COMMS);
    expect(active).toEqual([
      expect.objectContaining({
        id,
        quote: QUOTE,
        credit: 'Teacher, Sizwe Primary',
        source: `testimonial:${id}`
      })
    ]);
  });

  it('are used in a draft only where the giver agreed, and only while the switch is on', async () => {
    await switchTo(true);
    const id = await add(FUND, { uses: ['proposals'] });
    const source = { fact: `"${QUOTE}" Nomsa Dlamini, Teacher`, source: `testimonial:${id}` };
    const post = await save(COMMS, `"${QUOTE}"`, 'social', [source]);
    expect((await draft(COMMS, post)).flags).toEqual([
      { kind: 'testimonial', text: 'The giver did not agree to this testimonial being used here' }
    ]);
    await expect(t.as(COMMS, `select public.ge_draft_approve($1)`, [post])).rejects.toThrow(
      /testimonial/
    );
    const proposal = await save(FUND, `"${QUOTE}"`, 'proposal', [source]);
    await switchTo(false);
    await expect(t.as(FUND, `select public.ge_draft_approve($1)`, [proposal])).rejects.toThrow(
      /testimonial/
    );
    await switchTo(true);
    await t.as(FUND, `select public.ge_draft_approve($1)`, [proposal]);
    expect((await draft(FUND, proposal)).status).toBe('approved');
  });

  it('withdrawn, leave the list and every draft that used them, at once (acceptance 6)', async () => {
    await switchTo(true);
    const id = await add(FUND, { uses: ['proposals', 'newsletters'] });
    const source = { fact: QUOTE, source: `testimonial:${id}` };
    const other = { fact: '12 schools', source: 'Impact report' };
    const waiting = await save(FUND, `Teachers say: "${QUOTE}" Join us.`, 'proposal', [
      source,
      other
    ]);
    const approved = await save(COMMS, `"${QUOTE}"`, 'newsletter', [source]);
    await t.as(COMMS, `select public.ge_draft_approve($1)`, [approved]);
    // Withdrawal works whatever the switch says.
    await switchTo(false);
    expect(await one<number>(COMMS, `select public.ge_testimonial_withdraw($1) r`, [id])).toBe(2);
    const d = await draft(FUND, waiting);
    expect(d.body).toBe('Teachers say: "[testimonial withdrawn]" Join us.');
    expect(d.sources).toEqual([other]);
    expect(d.flags.map((f) => f.kind)).toContain('testimonial');
    const a = await draft(COMMS, approved);
    expect(a.status).toBe('draft');
    expect(a.body).not.toContain(QUOTE);
    await expect(t.as(COMMS, `select public.ge_draft_final($1)`, [approved])).rejects.toThrow(
      /approves/
    );
    const after = await list(FUND);
    expect(after.active).toEqual([]);
    expect(after.withdrawn).toEqual([
      expect.objectContaining({ id, taken_down_at: null, overdue: false })
    ]);
    // Nothing of the words or the name is kept.
    const row = await t.owner<{ quote: string | null; giver_name: string | null; days: number }>(
      `select quote, giver_name, takedown_by - current_date as days from public.ge_testimonials`
    );
    expect(row).toEqual([{ quote: null, giver_name: null, days: 7 }]);
    await t.as(FUND, `select public.ge_testimonial_taken_down($1)`, [id]);
    await expect(t.as(FUND, `select public.ge_testimonial_taken_down($1)`, [id])).rejects.toThrow(
      /waiting/
    );
    const audit = await t.owner<{ action: string; after: unknown }>(
      `select action, after from public.audit_log where action like 'growth.testimonial%'
        order by at, id`
    );
    expect(audit.map((r) => r.action)).toEqual([
      'growth.testimonial',
      'growth.testimonial_withdrawn',
      'growth.testimonial_taken_down'
    ]);
    expect(JSON.stringify(audit)).not.toContain('crank');
  });
});
