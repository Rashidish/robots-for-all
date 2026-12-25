// Ticket emails (event builder EV-41; migration 0480): once a ticket order is paid, the buyer gets
// the order's own link by email, once, as plain text. The link is the ticket: its page shows each
// seat's QR pass and *Add to the app*. No amounts and no receipt wording (EV-78 waits for the
// lawyer); the words are in content/i18n.

export interface TicketMailDue {
  id: string;
  reference: string;
  token: string;
  email: string;
  name: string;
  event: string;
  seats: number;
}

type Words = (key: string) => string;

/** One line with no line breaks or control characters. */
const line = (s: string) =>
  Array.from(s, (c) => {
    const n = c.charCodeAt(0);
    return n < 32 || n === 127 ? ' ' : c;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

const fill = (w: Words, key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), w(key));

const REFERENCE = /^T-\d{4}-[A-HJ-NP-Z2-9]{6}$/;
const TOKEN = /^[0-9a-f]{32}$/;

/** The order's link, the same one the ticket page keeps: /competitions/ticket/#<ref>.<token>. */
export const ticketLink = (site: string, reference: string, token: string) =>
  `${site.replace(/\/$/, '')}/competitions/ticket/#${reference}.${token}`;

/** The subject and body of one order's ticket email, or null when the order can't be read. */
export function ticketEmail(
  d: TicketMailDue,
  site: string,
  w: Words
): { subject: string; text: string } | null {
  if (!REFERENCE.test(d.reference) || !TOKEN.test(d.token)) return null;
  if (!Number.isInteger(d.seats) || d.seats < 1) return null;
  const event = line(d.event).slice(0, 80);
  const name = line(d.name).slice(0, 80);
  const lines = [
    fill(w, 'ticket_email_hello', { name }),
    fill(w, d.seats === 1 ? 'ticket_email_one' : 'ticket_email_many', {
      event,
      seats: d.seats,
      reference: d.reference
    }),
    `${w('ticket_email_link')}: ${ticketLink(site, d.reference, d.token)}`,
    w('ticket_email_keep'),
    w('ticket_email_footer')
  ];
  return {
    subject: fill(w, 'ticket_email_subject', { event: event.slice(0, 50) }),
    text: lines.join('\n\n')
  };
}
