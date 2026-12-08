import { describe, expect, it } from 'vitest';
import { formatEdition, linkOk, monthOk, parseEdition } from './newsletter';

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
