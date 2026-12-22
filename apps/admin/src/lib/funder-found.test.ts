import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  contentText,
  findNames,
  type FoundPlan,
  nameKey,
  patternNames,
  pdfText,
  readable,
  readLink
} from './funder-found';
import { USER_AGENT } from './funder-collect';

const plan: FoundPlan = {
  fit_tags: [
    { id: 'foundation_phase_coding', keywords: ['foundation phase', 'coding'] },
    { id: 'girls_stem', keywords: ['girls'] }
  ],
  kinds: { foundation_trust: ['foundation', 'trust'], government: ['department of', 'seta'] },
  register: [{ id: 'org-1', name: 'Hope Education Trust', card: 'kept' }],
  known: ['Ubuntu Bank CSI', 'hope education trust']
};

/** A small PDF: one page whose content stream is Flate-compressed, plus an image to skip. */
function pdf(content: string, compress = true): Uint8Array {
  const body = compress
    ? deflateSync(Buffer.from(content, 'latin1'))
    : Buffer.from(content, 'latin1');
  const img = Buffer.from([0xff, 0xd8, 0x42, 0x54, 0x20, 0xff]);
  const parts = [
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', 'latin1'),
    Buffer.from(
      `4 0 obj\n<< /Length ${body.length}${compress ? ' /Filter /FlateDecode' : ''} >>\nstream\n`,
      'latin1'
    ),
    body,
    Buffer.from('\nendstream\nendobj\n', 'latin1'),
    Buffer.from(`5 0 obj\n<< /Subtype /Image /Length ${img.length} >>\nstream\n`, 'latin1'),
    img,
    Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1')
  ];
  return new Uint8Array(Buffer.concat(parts));
}

describe('names (FR-15)', () => {
  it('keys names as the database does', () => {
    expect(nameKey('The Hope Trust (Pty) Ltd')).toBe('hopetrust');
    expect(nameKey('Hope-Trust NPC')).toBe('hopetrust');
  });

  it('finds funder-shaped names once each, without a leading "The" or "Thanks to"', () => {
    expect(
      patternNames(
        'Thanks to the Zenzele Learning Foundation and The Zenzele Learning Foundation. ' +
          'Funded by the Department of Science and Innovation and the MICT SETA. A Trust.'
      )
    ).toEqual(['Zenzele Learning Foundation', 'Department of Science and Innovation', 'MICT SETA']);
  });

  it('finds register names, known names and shapes, with their lines and labels', () => {
    const text = [
      'Our partners in 2026',
      'HOPE EDUCATION TRUST funded coding clubs in the foundation phase.',
      'Ubuntu Bank CSI gave laptops to girls in Limpopo.',
      'The Sizwe Maths Foundation ran camps.',
      'Ubuntu Bank CSI again.'
    ].join('\n');
    const found = findNames(text, plan);
    expect(found.map((f) => [f.name, f.id, f.known])).toEqual([
      ['Hope Education Trust', 'org-1', false],
      ['Ubuntu Bank CSI', null, true],
      ['Sizwe Maths Foundation', null, false]
    ]);
    expect(found[0]?.fit_tags).toEqual(['foundation_phase_coding']);
    expect(found[1]?.fit_tags).toEqual(['girls_stem']);
    expect(found[1]?.excerpt).toBe(
      'Ubuntu Bank CSI gave laptops to girls in Limpopo. … Ubuntu Bank CSI again.'
    );
    expect(found[2]?.kind).toBe('foundation_trust');
  });

  it('finds nothing in text without names, and stops at 40', () => {
    expect(findNames('Nothing to see here.', plan)).toEqual([]);
    const many = Array.from({ length: 60 }, (_, i) => `The Fund Number${i}x Trust gave.`).join(
      '\n'
    );
    expect(findNames(many, plan).length).toBe(40);
  });
});

describe('PDFs (FR-15)', () => {
  it('reads shown strings from a compressed content stream, skipping images', async () => {
    const text = await pdfText(
      pdf(
        'BT /F1 12 Tf 72 720 Td (Annual report 2026) Tj 0 -14 Td [(The Sizwe Ma) -20 (ths) -250 (Foundation)] TJ ET\n' +
          'BT 72 600 Td (Thanks to \\(our\\) partners) Tj T* <48656C6C6F20776F726C64> Tj ET'
      )
    );
    expect(text.split('\n')).toEqual([
      'Annual report 2026 The Sizwe Maths Foundation',
      'Thanks to (our) partners',
      'Hello world'
    ]);
  });

  it('reads an uncompressed stream, and nothing from a file that is not a PDF', async () => {
    expect(await pdfText(pdf('BT (Plain words here) Tj ET', false))).toBe('Plain words here');
    expect(await pdfText(new TextEncoder().encode('<html>not a pdf</html>'))).toBe('');
  });

  it('skips two-byte glyph codes it cannot map', () => {
    expect(contentText('BT <00260027> Tj (ok) Tj ET').trim()).toBe('ok');
  });

  it('tells readable words from glyph codes', () => {
    expect(readable('The Sizwe Maths Foundation gave money to coding clubs in many schools.')).toBe(
      true
    );
    expect(readable('')).toBe(false);
    expect(readable('\u00e2\u00c3\u00f0\u00fe'.repeat(30))).toBe(false);
  });
});

describe('reading a link (FR-15)', () => {
  const site =
    (pages: Record<string, { status?: number; body: string | Uint8Array; type?: string }>) =>
    async (url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)['user-agent']).toBe(USER_AGENT);
      expect(init?.credentials).toBe('omit');
      const p = pages[url];
      if (!p) return new Response('', { status: 404 });
      return new Response(p.body as BodyInit, {
        status: p.status ?? 200,
        headers: { 'content-type': p.type ?? 'text/html' }
      });
    };

  it('reads a page and a PDF, following robots rules', async () => {
    const fetcher = site({
      'https://a.example.org/robots.txt': { body: 'User-agent: *\nDisallow: /private/' },
      'https://a.example.org/report': {
        body: '<html><body><p>The Sizwe Maths Foundation</p></body></html>'
      },
      'https://a.example.org/report.pdf': {
        body: pdf('BT (Ubuntu Bank CSI) Tj ET'),
        type: 'application/octet-stream'
      }
    });
    expect(await readLink('https://a.example.org/report', fetcher)).toEqual({
      ok: true,
      pdf: false,
      url: 'https://a.example.org/report',
      text: 'The Sizwe Maths Foundation'
    });
    const p = await readLink('https://a.example.org/report.pdf', fetcher);
    expect(p).toMatchObject({ ok: true, pdf: true, text: 'Ubuntu Bank CSI' });
    expect(await readLink('https://a.example.org/private/x', fetcher)).toMatchObject({
      ok: false,
      why: expect.stringMatching(/robots/)
    });
  });

  it('refuses http, IP addresses, logins and robots errors', async () => {
    const fetcher = site({
      'https://b.example.org/robots.txt': { status: 503, body: '' },
      'https://c.example.org/members': { status: 403, body: '' }
    });
    expect(await readLink('http://a.example.org/', fetcher)).toMatchObject({ ok: false });
    expect(await readLink('https://10.0.0.1/', fetcher)).toMatchObject({ ok: false });
    expect(await readLink('https://b.example.org/x', fetcher)).toMatchObject({
      why: expect.stringMatching(/robots/)
    });
    expect(await readLink('https://c.example.org/members', fetcher)).toMatchObject({
      why: expect.stringMatching(/login/)
    });
  });
});
