import { describe, expect, it } from 'vitest';
import {
  alertEmail,
  archiveLink,
  deadlineText,
  emailLink,
  issueEmail,
  stopAlertsLink,
  unsubscribeLink
} from './newsletter-email';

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
          { type: 'sponsor', text: 'A sponsor', href: 'https://sponsor.example/' },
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
          { type: 'sponsor', text: 'A second sponsor' }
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
    expect(text).toContain('With thanks to A sponsor\nhttps://sponsor.example/');
    expect(text).not.toContain('A second sponsor');
    expect(text.indexOf('With thanks to')).toBeGreaterThan(text.indexOf('See the results'));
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

describe('the link to the archive (NL-d2)', () => {
  it("opens the email with the issue in the reader's language, when the words have it", () => {
    expect(archiveLink(site, '2026-12')).toBe('https://robotsforall.org.za/newsletter/2026-12/');
    expect(archiveLink(site, '2026-12', 'zu')).toBe(
      'https://robotsforall.org.za/zu/newsletter/2026-12/'
    );
    const edition = { title: 'December news', blocks: [] };
    const leave = unsubscribeLink(site, 'u'.repeat(32));
    const online = { ...words, online: 'Read it on the site: {link}' };
    const withLink = issueEmail(edition, site, leave, online, { month: '2026-12', language: 'en' });
    expect(withLink.text.split('\n\n')[2]).toBe(
      'Read it on the site: https://robotsforall.org.za/newsletter/2026-12/'
    );
    expect(
      issueEmail(edition, site, leave, words, { month: '2026-12', language: 'en' }).text
    ).not.toContain('Read it');
    expect(
      issueEmail(edition, site, leave, online, { month: 'x', language: 'en' }).text
    ).not.toContain('Read it');
  });
});

describe('single alerts as plain-text email (The Build TB-k3)', () => {
  const alertWords = {
    subject: 'Alert: {title}',
    deadline: 'Deadline: {date}',
    stop: 'Stop alerts: {link}',
    leave: 'Leave the list: {link}',
    footer: 'You asked for alerts at {link}.'
  };
  const alert = {
    title: 'Entries close Friday',
    body: 'The challenge closes on Friday at five.',
    link: '/competitions/',
    deadline: '2026-12-31'
  };

  it('puts the deadline chip first, then the body, link and both ways out', () => {
    const m = alertEmail(alert, site, 'tok', alertWords);
    expect(m.subject).toBe('Alert: Entries close Friday');
    const lines = m.text.split('\n\n');
    expect(lines[0]).toBe('Entries close Friday');
    expect(lines[2]).toBe(`[ Deadline: ${deadlineText('2026-12-31')} ]`);
    expect(lines[3]).toBe(alert.body);
    expect(lines[4]).toBe('https://robotsforall.org.za/competitions/');
    expect(m.text).toContain(`Stop alerts: ${stopAlertsLink(site, 'tok')}`);
    expect(m.text).toContain(`Leave the list: ${unsubscribeLink(site, 'tok')}`);
  });

  it('leaves the link out when there is none, and writes the date in words', () => {
    const m = alertEmail({ ...alert, link: null }, site, 'tok', alertWords);
    expect(m.text).not.toContain('/competitions/');
    expect(deadlineText('2026-12-31')).toMatch(/31 December 2026/);
    expect(stopAlertsLink(site, 'tok')).toBe(
      'https://robotsforall.org.za/newsletter/#stopalerts=tok'
    );
  });
});
