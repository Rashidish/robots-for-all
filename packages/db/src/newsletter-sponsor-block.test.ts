// The Build TB-k1 (migration 0332): one sponsor block per language in the adult edition, one
// short line, and a logo only from our own site under /sponsors/.
import { beforeAll, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

let t: TestDb;
beforeAll(async () => {
  t = await TestDb.create({});
});

const ok = async (blocks: unknown[], child = false) =>
  (
    await t.service<{ ok: boolean }>(`select public.newsletter_edition_ok($1::jsonb, $2) as ok`, [
      JSON.stringify({ en: { title: 'December', blocks } }),
      child
    ])
  )[0]?.ok;

describe('the sponsor block (TB-22)', () => {
  it('takes one sponsor with a link and a logo of ours, in the adult edition only', async () => {
    const sponsor = {
      type: 'sponsor',
      text: 'A local business',
      href: 'https://sponsor.example/',
      logo: '/sponsors/local-business.png'
    };
    expect(await ok([{ type: 'text', text: 'Hi' }, sponsor])).toBe(true);
    expect(await ok([sponsor], true)).toBe(false);
    expect(await ok([sponsor, { ...sponsor, logo: undefined }])).toBe(false);
  });

  it('refuses a long line, a logo from elsewhere, and a logo on other blocks', async () => {
    expect(await ok([{ type: 'sponsor', text: 'x'.repeat(121) }])).toBe(false);
    expect(
      await ok([{ type: 'sponsor', text: 'A', logo: 'https://elsewhere.example/logo.png' }])
    ).toBe(false);
    expect(await ok([{ type: 'sponsor', text: 'A', logo: '/sponsors/../x.png' }])).toBe(false);
    expect(await ok([{ type: 'text', text: 'Hi', logo: '/sponsors/a.png' }])).toBe(false);
  });
});
