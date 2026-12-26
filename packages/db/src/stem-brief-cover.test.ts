// Newsletter NL-47 and NL-48 (migration 0491): the STEM Brief cover's fixed lines. The supporting
// line and the cover line belong to the template, not to an issue: only an owner changes them
// (audited, English always kept), and the archive gives them with every month whatever the issue's
// editions hold, so no draft, AI or not, can remove them.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [COMMS]: 'comms@example.org' });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
});

interface Cover {
  supporting: string;
  line: string;
}
const archiveCover = async (lang = 'en') => {
  const [row] = await t.anon<{ a: { cover: Cover } }>(
    `select public.newsletter_archive('2026-12', $1) as a`,
    [lang]
  );
  return row?.a.cover;
};

describe('the STEM Brief cover (NL-47, NL-48)', () => {
  it('gives the template’s lines with every month, whatever the issue holds', async () => {
    const start = {
      supporting: 'Engineers start with cardboard',
      line: 'STEM is poorly delivered. This can be addressed.'
    };
    // A month with no issue yet still has the cover.
    expect(await archiveCover()).toEqual(start);
    // A published STEM Brief whose editions say nothing of the cover, or try to: the lines stay.
    await t.owner(
      `insert into public.newsletter_issues (month, adult, child, partners, status, published_at)
       values ('2026-12', '{"en": {"title": "News", "blocks": []}}',
               '{"en": {"title": "Kids", "blocks": []}}',
               '{"en": {"title": "STEM Brief", "blocks": [
                  {"type": "headline", "text": "Engineers start with paper"}]}}',
               'published', now())`
    );
    expect(await archiveCover()).toEqual(start);
    // A language with no lines of its own falls back to English.
    expect(await archiveCover('zu')).toEqual(start);
  });

  it('lets only an owner change the lines, audited, English always kept', async () => {
    await expect(
      t.as(COMMS, `select public.stem_brief_cover_set('en', 'Start with card', 'A new line here.')`)
    ).rejects.toThrow(/only an owner/);
    await expect(
      t.anon(`select public.stem_brief_cover_set('en', 'Start with card', 'A new line here.')`)
    ).rejects.toThrow();
    // English can't be emptied; lines are one line of plain words, no links.
    await expect(
      t.as(ROOT, `select public.stem_brief_cover_set('en', '', 'A new line here.')`)
    ).rejects.toThrow(/English/);
    for (const bad of ['See https://x.example', 'Two\nlines', '<b>bold</b>', 'x'.repeat(61)])
      await expect(
        t.as(ROOT, `select public.stem_brief_cover_set('en', $1, 'A new line here.')`, [bad])
      ).rejects.toThrow(/plain words/);

    await t.as(
      ROOT,
      `select public.stem_brief_cover_set('zu', 'Onjiniyela baqala ngekhadibhodi', null)`
    );
    expect(await archiveCover('zu')).toEqual({
      supporting: 'Onjiniyela baqala ngekhadibhodi',
      line: 'STEM is poorly delivered. This can be addressed.'
    });
    // Communications reads it for the editor; nobody else.
    const [read] = await t.as<{ supporting_line: Record<string, string> }>(
      COMMS,
      `select * from public.stem_brief_cover_read()`
    );
    expect(read?.supporting_line).toEqual({
      en: 'Engineers start with cardboard',
      zu: 'Onjiniyela baqala ngekhadibhodi'
    });
    await expect(t.anon(`select * from public.stem_brief_cover_read()`)).rejects.toThrow();
    await expect(t.anon(`select * from public.stem_brief_cover`)).rejects.toThrow();
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action = 'newsletter.cover_set'`
    );
    expect(audit).toHaveLength(1);
  });

  it('is approved wording for the claims check (GE-5, migration 0492)', async () => {
    await t.as(
      ROOT,
      `select public.ge_claim_save('start with cardboard', 'planned', 'a test claim')`
    );
    const [quoted] = await t.owner<{ f: unknown[] }>(
      `select public.ge_check('Engineers start with cardboard. Read the STEM Brief.', null,
                             '[]'::jsonb) as f`
    );
    expect(quoted?.f).toEqual([]);
    // The same words outside the cover line are still checked.
    const [other] = await t.owner<{ f: unknown[] }>(
      `select public.ge_check('Schools start with cardboard robots.', null, '[]'::jsonb) as f`
    );
    expect(other?.f).toHaveLength(1);
  });
});
