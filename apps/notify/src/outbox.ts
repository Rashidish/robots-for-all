// The Outbox (outbox spec OB-3, migration 0482): emails a person pressed Send on in the back
// office, sent from the address the owner chose for their kind. The text goes exactly as the
// person approved it: plain text, nothing added, no tracking pixel, no rewritten link.

export interface OutboxDue {
  id: string;
  recipient: string;
  from_address: string;
  from_name: string;
  subject: string;
  body: string;
}

/** Why an email must not go (the database checks this too), or null. */
export function outboxTracking(text: string): string | null {
  if (/<\s*(img|a|iframe|script|link)\b|\bsrc\s*=/i.test(text)) return 'html';
  for (const [u] of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    if (
      /[?&#](utm_[a-z]+|mc_cid|mc_eid|fbclid|gclid|msclkid|_hsenc|_hsmi|mkt_tok|trk|ref)=/i.test(u)
    )
      return 'tracking';
    if (/^https?:\/\/[^/]+\/.*https?(:|%3a)(\/\/|%2f%2f)/i.test(u)) return 'redirect';
  }
  return null;
}

/** The email as sent: the person's own words, from the kind's address, replies to it. */
export function outboxEmail(d: OutboxDue) {
  return {
    to: d.recipient,
    subject: d.subject,
    text: d.body,
    from: { address: d.from_address, name: d.from_name },
    headers: { 'Reply-To': d.from_address }
  };
}
