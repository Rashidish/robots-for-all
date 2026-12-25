import { describe, expect, it } from 'vitest';
import en from '../../../content/i18n/en.json';
import { type TicketMailDue, ticketEmail, ticketLink } from './ticket-mail';

const w = (key: string) => (en as Record<string, string>)[key] ?? key;
const due: TicketMailDue = {
  id: '00000000-0000-4000-8000-000000000001',
  reference: 'T-2026-ABC234',
  token: '0123456789abcdef0123456789abcdef',
  email: 'sam@example.org',
  name: 'Sam\nBuyer',
  event: 'Rhino Run',
  seats: 2
};

describe('ticket emails', () => {
  it("links to the order's own ticket page", () => {
    expect(ticketLink('https://robotsforall.org.za/', due.reference, due.token)).toBe(
      'https://robotsforall.org.za/competitions/ticket/#T-2026-ABC234.0123456789abcdef0123456789abcdef'
    );
  });

  it('says how many tickets, for which event, with the link and no amounts', () => {
    const mail = ticketEmail(due, 'https://robotsforall.org.za', w);
    expect(mail?.subject).toBe('Your ticket for Rhino Run');
    expect(mail?.text).toContain('Hello Sam Buyer');
    expect(mail?.text).toContain('Here are your 2 tickets for Rhino Run (order T-2026-ABC234).');
    expect(mail?.text).toContain(
      'Open your ticket: https://robotsforall.org.za/competitions/ticket/#T-2026-ABC234.'
    );
    expect(mail?.text).not.toMatch(/R\d|price|paid|cents/);
    const one = ticketEmail({ ...due, seats: 1 }, 'https://robotsforall.org.za', w);
    expect(one?.text).toContain('Here is your ticket for Rhino Run');
  });

  it('skips an order it cannot read', () => {
    expect(ticketEmail({ ...due, token: 'nope' }, 'https://x.org', w)).toBeNull();
    expect(ticketEmail({ ...due, reference: 'T-1' }, 'https://x.org', w)).toBeNull();
    expect(ticketEmail({ ...due, seats: 0 }, 'https://x.org', w)).toBeNull();
  });
});
