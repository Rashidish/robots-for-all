// Newsletter NL-47a (migrations 0491, 0492): the STEM Brief cover's two fixed lines. Kept in the
// settings, not in an issue, so neither a writer nor an AI draft can remove them; only an owner
// changes them; the archive gives them with every STEM Brief; the claims check treats them as
// approved.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

const ed = (title: string, extra: object = {}) =>
  JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }], ...extra });

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

type Cover = { supporting: string; line: string };
type Arc = { a: { issues: { brief: ({ title: string; cover: Cover } & object) | null }[] } };

async function publish(month: string, withBrief: boolean): Promise<string> {
  const [row] = await t.as<{ id: string }>(
    COMMS,
    `select public.newsletter_issue_save(null, $1, 0, 'en', $2::jsonb, $3::jsonb) as id`,
    [month, ed('News'), ed('For you')]
  );
  const id = row?.id ?? '';
  if (withBrief)
    // A writer (or an AI draft pasted in) trying to bring its own cover lines.
    await t.as(COMMS, `select public.newsletter_partners_save($1, 'en', $2::jsonb)`, [
      id,
      ed('STEM Brief', { cover: { supporting: 'Something else', line: 'Buy now' } })
    ]);
  await t.as(OWNER, `select public.newsletter_issue_publish($1)`, [id]);
  return id;
}

describe('the STEM Brief cover lines (NL-47, NL-48)', () => {
  it('come with every STEM Brief in the archive, whatever the issue holds', async () => {
    await publish('2026-11', true);
    await publish('2026-12', true);
    await publish('2027-01', false);
    for (const month of ['2026-11', '2026-12']) {
      for (const lang of ['en', 'zu']) {
        const [arc] = await t.anon<Arc>(`select public.newsletter_archive($1, $2) as a`, [
          month,
          lang
        ]);
        expect(arc?.a.issues[0]?.brief?.cover).toEqual({
          supporting: 'Engineers start with cardboard',
          line: 'STEM is poorly delivered. This can be addressed.'
        });
      }
    }
    // No STEM Brief, no cover lines.
    const [plain] = await t.anon<Arc>(`select public.newsletter_archive('2027-01', 'en') as a`);
    expect(plain?.a.issues[0]?.brief ?? null).toBeNull();
  });

  it('are changed only by an owner, never emptied, and audited', async () => {
    await expect(
      t.as(COMMS, `select public.newsletter_brief_cover_save('en', 'Hello', 'A line here')`)
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.anon(`select public.newsletter_brief_cover_save('en', 'Hello', 'A line here')`)
    ).rejects.toThrow();
    for (const [s, l] of [
      ['', 'STEM is poorly delivered.'],
      ['Engineers start with cardboard', ''],
      ['See https://x.example', 'A line'],
      ['<b>Bold</b>', 'A line'],
      ['x'.repeat(61), 'A line']
    ]) {
      await expect(
        t.as(OWNER, `select public.newsletter_brief_cover_save('en', $1, $2)`, [s, l])
      ).rejects.toThrow(/required/);
    }
    await t.as(OWNER, `select public.newsletter_brief_cover_save('zu', $1, $2)`, [
      'Onjiniyela baqala ngekhadibhodi',
      'I-STEM ifundiswa kabi. Lokhu kungalungiswa.'
    ]);
    const [read] = await t.as<{ c: Record<string, Cover> }>(
      COMMS,
      `select public.newsletter_brief_cover_read() as c`
    );
    expect(read?.c['zu']?.supporting).toBe('Onjiniyela baqala ngekhadibhodi');
    expect(read?.c['en']?.supporting).toBe('Engineers start with cardboard');
    const [audit] = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'newsletter.brief_cover'`
    );
    expect(audit?.n).toBe(1);
    // English can't be taken away by a direct write either.
    await expect(
      t.owner(`update public.newsletter_settings set brief_cover = '{}'::jsonb`)
    ).rejects.toThrow();
  });

  it('are approved words for the claims check (GE-5)', async () => {
    await t.owner(
      `insert into public.ge_claims (name, status) values ('cardboard', 'planned')
       on conflict do nothing`
    );
    const [flags] = await t.owner<{ f: unknown[] }>(
      `select public.ge_check($1, null, '[]'::jsonb) as f`,
      ['Engineers start with cardboard. STEM is poorly delivered. This can be addressed.']
    );
    expect(flags?.f).toEqual([]);
    // The rest of a draft is still checked.
    const [other] = await t.owner<{ f: { kind: string }[] }>(
      `select public.ge_check($1, null, '[]'::jsonb) as f`,
      ['Engineers start with cardboard. We ship cardboard kits to every school.']
    );
    expect(other?.f.map((f) => f.kind)).toEqual(['claim']);
  });
});
