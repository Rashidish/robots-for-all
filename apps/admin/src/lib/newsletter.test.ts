import { describe, expect, it } from 'vitest';
import {
  appendLines,
  briefDraft,
  formatEdition,
  linkOk,
  monthOk,
  parseEdition,
  widerLines
} from './newsletter';

const SOURCE = `# New this month
Two new lessons
and a challenge.

- Crank rhino | Make its head nod | /lessons/p1-crank-01/
- Gear spinner
[Try this challenge](/code/)`;

describe('parseEdition', () => {
  it('turns lines into blocks and back', () => {
    const { edition, problems } = parseEdition('December', SOURCE, true);
    expect(problems).toEqual([]);
    expect(edition.blocks).toEqual([
      { type: 'headline', text: 'New this month' },
      { type: 'text', text: 'Two new lessons and a challenge.' },
      {
        type: 'items',
        items: [
          { title: 'Crank rhino', text: 'Make its head nod', href: '/lessons/p1-crank-01/' },
          { title: 'Gear spinner' }
        ]
      },
      { type: 'button', text: 'Try this challenge', href: '/code/' }
    ]);
    const again = parseEdition('December', formatEdition(edition), true);
    expect(again.edition).toEqual(edition);
  });

  it('keeps learners inside the site and away from sponsors', () => {
    const { problems } = parseEdition(
      'x',
      '[Shop](https://shop.example.com/)\n~ Thanks to a sponsor',
      true
    );
    expect(problems).toHaveLength(2);
    const adult = parseEdition('x', '[Read](https://www.education.gov.za/)\n~ Thanks to', false);
    expect(adult.problems).toEqual([]);
  });

  it('asks for a title and something to say', () => {
    expect(parseEdition(' ', '', false).problems).toEqual([
      'Adult edition: give it a title.',
      'Adult edition: write something.'
    ]);
  });
});

describe('links and months', () => {
  it('refuses links that leave the site sneakily', () => {
    for (const bad of ['//evil.example/', 'javascript:alert(1)', 'http://x.org/'])
      expect(linkOk(bad, false)).toBe(false);
    expect(linkOk('/news/', true)).toBe(true);
  });
  it('checks the month', () => {
    expect(monthOk('2026-12')).toBe(true);
    expect(monthOk('2026-13')).toBe(false);
  });
});

describe('the sponsor block (The Build TB-22)', () => {
  it('reads words, link and logo, and writes them back', () => {
    const src =
      '# Hi\n~ A local business | https://sponsor.example/ | /sponsors/local-business.png';
    const { edition, problems } = parseEdition('December', src, false);
    expect(problems).toEqual([]);
    expect(edition.blocks[1]).toEqual({
      type: 'sponsor',
      text: 'A local business',
      href: 'https://sponsor.example/',
      logo: '/sponsors/local-business.png'
    });
    expect(formatEdition(edition)).toContain(
      '~ A local business | https://sponsor.example/ | /sponsors/local-business.png'
    );
    expect(formatEdition(parseEdition('A', '~ Just words', false).edition)).toContain(
      '~ Just words'
    );
  });

  it('allows one short line and a logo of ours only', () => {
    expect(parseEdition('A', '~ One\n~ Two', false).problems.join()).toMatch(/one sponsor line/);
    expect(parseEdition('A', `~ ${'x'.repeat(121)}`, false).problems.join()).toMatch(/over 120/);
    expect(
      parseEdition('A', '~ A | | https://elsewhere.example/logo.png', false).problems.join()
    ).toMatch(/under \/sponsors\//);
  });
});

describe('Wider world lines (NL-e1)', () => {
  const base = { status: 'queued' as const, organisation: null };
  const items = [
    {
      ...base,
      id: '1',
      section: 'news' as const,
      headline: 'A centre | opens',
      lines: 'Two\nlines.',
      link: 'https://example.org/c',
      child_safe: true
    },
    {
      ...base,
      id: '2',
      section: 'opportunities' as const,
      headline: 'Grants',
      lines: 'Apply by May.',
      link: 'https://fund.example',
      child_safe: false
    },
    {
      ...base,
      id: '3',
      section: 'community' as const,
      headline: 'A class build',
      lines: 'Grade 5 built a rhino.',
      link: '/projects/',
      child_safe: true
    },
    {
      ...base,
      id: '4',
      section: 'news' as const,
      headline: 'Old',
      lines: 'Used already.',
      link: null,
      child_safe: true,
      status: 'used' as const
    }
  ];
  it('gives the adult edition every queued item in section order', () => {
    expect(widerLines(items, false)).toBe(
      [
        '# Opportunities',
        '- Grants | Apply by May. | https://fund.example',
        '',
        '# In the news',
        '- A centre opens | Two lines. | https://example.org/c',
        '',
        '# From our community',
        '- A class build | Grade 5 built a rhino. | /projects/'
      ].join('\n')
    );
    // The lines parse back into a valid edition.
    const parsed = parseEdition('News', widerLines(items, false), false);
    expect(parsed.problems).toEqual([]);
  });
  it('gives the child edition child-safe items only, without outside links', () => {
    const lines = widerLines(items, true);
    expect(lines).toBe(
      [
        '# In the news',
        '- A centre opens | Two lines.',
        '',
        '# From our community',
        '- A class build | Grade 5 built a rhino. | /projects/'
      ].join('\n')
    );
    expect(parseEdition('News', lines, true).problems).toEqual([]);
    expect(appendLines('Hello.', lines).startsWith('Hello.\n\n# In the news')).toBe(true);
    expect(appendLines('', '')).toBe('');
  });
});

describe('the STEM Brief draft (NL-16)', () => {
  it('starts with From Robots For All and parses as an edition', () => {
    const draft = briefDraft(
      [
        {
          id: '1',
          section: 'news',
          headline: 'A centre',
          lines: 'Opens.',
          link: null,
          child_safe: false,
          status: 'queued',
          organisation: null
        },
        {
          id: '2',
          section: 'thanks',
          headline: 'Thanks',
          lines: 'To a funder.',
          link: null,
          child_safe: false,
          status: 'queued',
          organisation: null
        }
      ],
      true
    );
    expect(draft.startsWith('# From Robots For All')).toBe(true);
    expect(draft).toContain('/impact/');
    expect(draft).toContain('- A centre | Opens.');
    expect(draft).not.toContain('Thanks');
    expect(parseEdition('STEM Brief', draft, false).problems).toEqual([]);
    expect(briefDraft([], false)).not.toContain('/impact/');
  });
});
