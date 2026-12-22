import { describe, expect, it } from 'vitest';
import {
  PER_PAGE,
  countFlip,
  flipPages,
  flipbookHref,
  isFlipbook,
  issueFrom,
  pdfHref
} from './flipbook';
import { monthFrom } from './archive';
import type { NewsBlock } from '../news/news';

const text = (n: number): NewsBlock => ({ type: 'text', text: `Paragraph ${String(n)}` });

describe('the STEM Brief flipbook (NL-20 to NL-26)', () => {
  it('lays an issue out as cover, sections and the three doors', () => {
    const pages = flipPages({
      special: 0,
      title: 'STEM Brief: December 2026',
      published_at: '',
      blocks: [
        text(0),
        { type: 'sponsor', text: 'Supported by a sponsor' },
        { type: 'headline', text: 'New lessons' },
        ...Array.from({ length: PER_PAGE + 1 }, (_, i) => text(i + 1)),
        { type: 'headline', text: 'Events' },
        text(9)
      ]
    });
    expect(pages.map((p) => p.kind)).toEqual([
      'cover',
      'section',
      'section',
      'section',
      'section',
      'doors'
    ]);
    // The contents point at the page each section starts on (1 is the cover).
    expect(pages[0]).toEqual({
      kind: 'cover',
      title: 'STEM Brief: December 2026',
      contents: [
        { title: 'New lessons', page: 3 },
        { title: 'Events', page: 5 }
      ]
    });
    expect(pages[3]).toMatchObject({ heading: 'New lessons', more: true });
    // The sponsor line comes last, after the content.
    const last = pages[4];
    expect(last?.kind === 'section' && last.blocks.map((b) => b.type)).toEqual(['text', 'sponsor']);
  });

  it('reads the address and keeps the PDF on our own site', () => {
    expect(flipbookHref('2026-12', 0, 'en')).toBe('/newsletter/2026-12/flipbook/');
    expect(flipbookHref('2026-12', 2, 'zu')).toBe('/zu/newsletter/2026-12/flipbook/?issue=2');
    expect(isFlipbook('/zu/newsletter/2026-12/flipbook/', '')).toBe(true);
    expect(isFlipbook('/newsletter-issue/', '?m=2026-12&view=flipbook')).toBe(true);
    expect(isFlipbook('/newsletter/2026-12/', '')).toBe(false);
    expect(monthFrom('/newsletter/2026-12/flipbook/', '')).toBe('2026-12');
    expect(issueFrom('?issue=3')).toBe(3);
    expect(issueFrom('?issue=9')).toBe(0);
    expect(pdfHref('/newsletter/pdf/stem-brief-2026-12.pdf')).toBe(
      '/newsletter/pdf/stem-brief-2026-12.pdf'
    );
    expect(pdfHref('https://elsewhere.example/a.pdf')).toBeNull();
    expect(pdfHref(null)).toBeNull();
  });

  it('counts an open with the issue only, and never throws offline', async () => {
    const sent: unknown[] = [];
    await countFlip(
      (async (_url: string, init: RequestInit) => {
        sent.push(JSON.parse(String(init.body)));
        return new Response('true');
      }) as unknown as typeof fetch,
      '2026-12',
      0,
      'open'
    );
    expect(sent).toEqual([{ p_month: '2026-12', p_special: 0, p_what: 'open' }]);
    await expect(
      countFlip(
        (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch,
        '2026-12',
        0,
        'download'
      )
    ).resolves.toBeUndefined();
  });
});
