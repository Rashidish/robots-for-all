// Growth engine GE-e (migration 0507): testimonials from adults behind the testimonials legal
// switch, consent per quote and per use, withdrawal taking the quote out of the facts library and
// out of drafts (acceptance 6), and takedown erasing it.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const COMMS = '00000000-0000-4000-8000-000000000003';
const FUND = '00000000-0000-4000-8000-000000000021';
const EDITOR = '00000000-0000-4000-8000-000000000031';
let t: TestDb;

const QUOTE = 'Our Grade 4 class built cranks from cereal boxes and nobody wanted to go home.';
const WORDING =
  'I agree that Robots For All may use this quote, with my name, role and organisation as I have chosen.';

const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const record = (who: string, o: Record<string, unknown> = {}) =>
  one<string>(who, `select public.ge_testimonial_save($1::jsonb) r`, [
    JSON.stringify({
      quote: QUOTE,
      giver: 'Thandi Mokoena',
      giver_kind: 'teacher',
      name_shown: 'Thandi M.',
      role_shown: 'Grade 4 teacher',
      organisation_shown: null,
      uses: ['proposals', 'newsletter'],
      consent_wording: WORDING,
      consent_note: 'Signed form, kept in the consent folder',
      consent_on: '2026-12-20',
      adult: true,
      ...o
    })
  ]);
interface Usable {
  id: string;
  quote: string;
  attribution: string;
  source: string;
}
const usable = (use: string | null) =>
  one<Usable[]>(COMMS, `select public.ge_testimonials_usable($1) r`, [use]);
interface Listed {
  id: string;
  quote: string | null;
  giver: string | null;
  status: string;
  overdue: boolean;
}
const list = () => one<Listed[]>(COMMS, `select public.ge_testimonials_list() r`);
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('testimonials', $1)`, [
    'Testimonial consent wording signed off'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('testimonials', true)`);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [COMMS]: 'comms@example.org',
    [FUND]: 'fund@example.org',
    [EDITOR]: 'editor@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

describe('testimonials (GE-13)', () => {
  it('are refused while the legal switch is off, and usable only while it is on', async () => {
    await expect(record(COMMS)).rejects.toThrow(/switched off/);
    await switchOn();
    const id = await record(COMMS);
    expect((await usable(null)).map((u) => u.id)).toEqual([id]);
    await t.as(ROOT, `select public.set_legal_switch('testimonials', false)`);
    expect(await usable(null)).toEqual([]);
    // The back office still lists it, so a withdrawal can be handled with the switch off.
    expect((await list()).map((l) => l.id)).toEqual([id]);
  });

  it('are kept only by the drafting roles, and only as an adult’s own words', async () => {
    await switchOn();
    await expect(record(EDITOR)).rejects.toThrow(/owner, fundraising or communications/);
    await expect(record(COMMS, { adult: false })).rejects.toThrow(/never a child/);
    await expect(record(COMMS, { giver_kind: 'learner' })).rejects.toThrow();
    await expect(record(COMMS, { uses: [] })).rejects.toThrow(/where the quote may be used/);
    await expect(record(COMMS, { uses: ['billboards'] })).rejects.toThrow();
    await expect(record(COMMS, { consent_on: '2099-01-01' })).rejects.toThrow(/consent/);
    expect(await record(FUND, { giver_kind: 'funder' })).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('are offered only for the uses consented to, shown as the person chose', async () => {
    await switchOn();
    const id = await record(COMMS);
    expect((await usable('proposals')).map((u) => u.id)).toEqual([id]);
    expect(await usable('social')).toEqual([]);
    expect(await usable('website')).toEqual([]);
    const [u] = await usable('newsletter');
    expect(u?.attribution).toBe('Thandi M., Grade 4 teacher');
    expect(u?.attribution).not.toContain('Mokoena');
    expect(u?.source).toMatch(/^Testimonial [0-9a-f]{8}, consent of 2026-12-20$/);
  });

  it('withdrawn, leave the facts library and every draft at once (acceptance 6)', async () => {
    await switchOn();
    const id = await record(COMMS);
    const [u] = await usable(null);
    const body = `Our story.\n\n“${QUOTE}”\n— ${u?.attribution}\n\nThe rest of the issue.`;
    const sources = [
      { fact: QUOTE, source: u?.source },
      { fact: 'Mission', source: 'Facts library' }
    ];
    const save = (b: string, s: unknown[] = sources) =>
      one<string>(
        COMMS,
        `select public.ge_draft_save(null, 'newsletter', 'Issue', $1, null, $2::jsonb, false) r`,
        [b, JSON.stringify(s)]
      );
    const waiting = await save(body);
    const approved = await save(body);
    await t.as(COMMS, `select public.ge_draft_approve($1)`, [approved]);
    const other = await save('Nothing quoted here.', []);

    expect(
      await one<number>(COMMS, `select public.ge_testimonial_withdraw($1, 'privacy@ request') r`, [
        id
      ])
    ).toBe(2);
    expect(await usable(null)).toEqual([]);
    const drafts = await t.owner<{ id: string; body: string; status: string; sources: unknown[] }>(
      `select id, body, status, sources from public.ge_drafts order by created_at`
    );
    for (const d of drafts.filter((x) => x.id !== other)) {
      expect(d.body).not.toContain(QUOTE);
      expect(d.body).not.toContain('Thandi');
      expect(d.body).toContain('Our story.');
      expect(d.body).toContain('The rest of the issue.');
      expect(d.status).toBe('draft');
      expect(d.sources).toEqual([{ fact: 'Mission', source: 'Facts library' }]);
    }
    expect(drafts.find((d) => d.id === waiting)).toBeDefined();
    expect(drafts.find((d) => d.id === other)?.body).toBe('Nothing quoted here.');
    await expect(
      t.as(COMMS, `select public.ge_testimonial_withdraw($1, null)`, [id])
    ).rejects.toThrow(/already withdrawn/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'growth.testimonial%'`
    );
    expect(audit.map((a) => a.action).sort()).toEqual([
      'growth.testimonial',
      'growth.testimonial_out_of_draft',
      'growth.testimonial_out_of_draft',
      'growth.testimonial_withdrawn'
    ]);
  });

  it('can be withdrawn with the switch off, and taking it down erases the quote', async () => {
    await switchOn();
    const id = await record(COMMS);
    await expect(t.as(COMMS, `select public.ge_testimonial_taken_down($1)`, [id])).rejects.toThrow(
      /only a withdrawn/
    );
    await t.as(ROOT, `select public.set_legal_switch('testimonials', false)`);
    await t.as(COMMS, `select public.ge_testimonial_withdraw($1, null)`, [id]);
    let [l] = await list();
    expect(l?.status).toBe('withdrawn');
    expect(l?.overdue).toBe(false);
    await t.owner(
      `update public.ge_testimonials set takedown_due = now() - interval '1 day' where id = $1`,
      [id]
    );
    [l] = await list();
    expect(l?.overdue).toBe(true);
    await t.as(COMMS, `select public.ge_testimonial_taken_down($1)`, [id]);
    [l] = await list();
    expect(l?.status).toBe('taken_down');
    expect(l?.quote).toBeNull();
    expect(l?.giver).toBeNull();
    expect(l?.overdue).toBe(false);
    const [row] = await t.owner<Record<string, unknown>>(
      `select quote, giver, name_shown, role_shown, consent_note, consent_wording
         from public.ge_testimonials where id = $1`,
      [id]
    );
    expect(Object.values(row ?? {}).every((v) => v === null)).toBe(true);
  });
});
