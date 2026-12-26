// Card payments stay on the provider's page (event builder EV-75, EV-PAY-e1; SAQ A): our pages
// send buyers there by redirect and never embed a provider's form, frame or script, and free
// text is checked for card numbers before it is sent.
import { describe, expect, it } from 'vitest';
import headersFile from '../../public/_headers?raw';
import { hasCardNumber } from './card-number';
import { announcementProblem } from '../competitions/follow';

const sources = import.meta.glob<string>(['../**/*.svelte', '../**/*.astro', '../**/*.ts'], {
  eager: true,
  query: '?raw',
  import: 'default'
});
const code = Object.entries(sources).filter(([path]) => !/\.test\.ts$/.test(path));

describe('card payments by redirect only (EV-75)', () => {
  it('our security headers name no payment provider and allow no outside frames', () => {
    expect(headersFile).not.toMatch(/payfast|paystack|yoco|ozow/i);
    expect(headersFile).not.toMatch(/frame-src|child-src/);
    expect(headersFile).toMatch(/frame-ancestors 'none'/);
    expect(headersFile).toMatch(/form-action 'self'/);
  });

  it('no page loads a script from elsewhere or frames a page that is not our own', () => {
    expect(code.length).toBeGreaterThan(100);
    for (const [path, text] of code) {
      expect(text, path).not.toMatch(/<script[^>]+src=["']?(https?:)?\/\//i);
      for (const m of text.matchAll(/<iframe[^>]*\ssrc=["']([^"']+)["']/gi)) {
        expect(m[1], path).toMatch(/^\//);
      }
    }
  });

  it('no page mentions a provider checkout address: the shop service gives the link', () => {
    for (const [path, text] of code) {
      expect(text, path).not.toMatch(/(payfast\.co\.za|paystack\.co|checkout\.paystack)/i);
    }
  });
});

describe('what looks like a card number (EV-PAY-e1)', () => {
  it('finds 13 to 19 digits with spaces, dashes or dots, as the database does', () => {
    expect(hasCardNumber('Pay with 4111 1111 1111 1111')).toBe(true);
    expect(hasCardNumber('5500.0000.0000.0004')).toBe(true);
    expect(hasCardNumber('3782-822463-10005')).toBe(true);
    expect(hasCardNumber('Call 082 555 1234')).toBe(false);
    expect(hasCardNumber('Opens 2026-12-26 at 10:00')).toBe(false);
    expect(hasCardNumber(null)).toBe(false);
  });

  it('the Follow page uses the same check', () => {
    expect(announcementProblem('Card 5500.0000.0000.0004 please')).toBe('card');
  });
});
