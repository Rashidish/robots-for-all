// The newsletter links (NL-a2a): /newsletter/#confirm=<token> from the confirmation email and
// /newsletter/#unsubscribe=<token> from every newsletter. The token stays in the hash, so it never
// reaches a server log; the page sends it to the database and then clears the hash.

export type NewsletterLink = { kind: 'confirm' | 'unsubscribe'; token: string } | null;

export function readLink(hash: string): NewsletterLink {
  const m = /^#(confirm|unsubscribe)=([A-Za-z0-9_-]{16,128})$/.exec(hash);
  return m ? { kind: m[1] as 'confirm' | 'unsubscribe', token: m[2] ?? '' } : null;
}

export const SECTIONS = ['teachers', 'parents', 'schools', 'partners'] as const;

/** The opt-in wording's version, recorded with each consent (newsletter_sub_consent). */
export const WORDING_VERSION = '0.1';
