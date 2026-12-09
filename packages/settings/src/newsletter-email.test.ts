import { describe, expect, it } from 'vitest';
import { emailLink, issueEmail, unsubscribeLink } from './newsletter-email';

const words = {
  footer: 'You subscribed at {link}.',
  unsubscribe: 'Unsubscribe with one tap: {link}',
  sponsor: 'With thanks to {text}'
};
const site = 'https://robotsforall.org.za/';

describe('the newsletter as a plain-text email (NL-b2)', () => {
  it('writes every block as text, with full links and the unsubscribe link', () => {
    const leave = unsubscribeLink(site, 'u'.repeat(32));
    const { subject, text } = issueEmail(
      {
        title: 'December news',
        blocks: [
          { type: 'headline', text: 'New lessons' },
          { type: 'text', text: 'Three new crank lessons.' },
          {
            type: 'items',
            items: [
              { title: 'Waving rhino', text: 'Grade 4', href: '/lessons/p1-crank-01/' },
              { text: 'No link here' }
            ]
          },
          { type: 'button', text: 'See the results', href: 'https://example.org/results' },
          { type: 'sponsor', text: 'A sponsor' }
        ]
      },
      site,
      leave,
      words
    );
    expect(subject).toBe('December news');
    expect(text).toContain('https://robotsforall.org.za/lessons/p1-crank-01/');
    expect(text).toContain('- Waving rhino: Grade 4');
    expect(text).toContain('- No link here');
    expect(text).toContain('See the results: https://example.org/results');
    expect(text).toContain('With thanks to A sponsor');
    expect(text).toContain('You subscribed at https://robotsforall.org.za/newsletter/.');
    expect(text.trim().endsWith(`Unsubscribe with one tap: ${leave}`)).toBe(true);
    expect(text).not.toMatch(/<img|<a |\n{3}/);
  });

  it('drops links that are neither on the site nor https', () => {
    expect(emailLink('javascript:alert(1)', site)).toBeNull();
    expect(emailLink('//evil.example', site)).toBeNull();
    expect(emailLink('http://example.org', site)).toBeNull();
    expect(emailLink('/', site)).toBe('https://robotsforall.org.za/');
  });
});
