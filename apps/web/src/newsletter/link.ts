// The newsletter links (NL-a2a): /newsletter/#confirm=<token> from the confirmation email and
// /newsletter/#unsubscribe=<token> from every newsletter. The token stays in the hash, so it never
// reaches a server log; the page sends it to the database and then clears the hash.

export type NewsletterLink = {
  kind: 'confirm' | 'unsubscribe' | 'stopalerts';
  token: string;
} | null;

export function readLink(hash: string): NewsletterLink {
  const m = /^#(confirm|unsubscribe|stopalerts)=([A-Za-z0-9_-]{16,128})$/.exec(hash);
  return m ? { kind: m[1] as 'confirm' | 'unsubscribe' | 'stopalerts', token: m[2] ?? '' } : null;
}

export const SECTIONS = ['teachers', 'parents', 'schools', 'partners'] as const;

/**
 * The opt-in wording's version, recorded with each consent (newsletter_sub_consent). 0.2 covers
 * the monthly issue and alerts as separate ticks (The Build TB-k2); the lawyer confirms it before
 * the newsletter_subscriptions switch goes on.
 */
export const WORDING_VERSION = '0.2';

/**
 * A WhatsApp number the database will take (newsletter_phone in migration 0136): 0821234567,
 * +27 82 123 4567, 27821234567 or 00<country>… Spaces, brackets, dots and dashes are ignored.
 */
export function goodPhone(phone: string): boolean {
  const v = phone.replace(/[\s().-]/g, '');
  return /^(0[1-9][0-9]{8}|\+[1-9][0-9]{7,14}|00[1-9][0-9]{7,14}|27[1-9][0-9]{8})$/.test(v);
}
