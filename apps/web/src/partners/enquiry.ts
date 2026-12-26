// Foundation page "Talk to us" (foundation page v1.0 §3): sends one enquiry, signed out, to /db/
// on our own domain (submit_partner_enquiry, migration 0315). No cookie, session or tracker; the
// database refuses it while the partner_enquiries legal switch is off and keeps a flood out.

import { hasCardNumber } from '../security/card-numbers';

export const PROVINCES = ['EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC'] as const;
export type Province = (typeof PROVINCES)[number];

/** The version of the notice and consent line shown with the form. */
export const CONSENT_VERSION = '1.0';

export interface Enquiry {
  organisation: string;
  contactName: string;
  contact: string;
  province: string;
  centres: number;
  message: string;
}

export type Outcome = 'sent' | 'closed' | 'limit' | 'bad' | 'card' | 'failed';

/** True when every field the database needs is filled in within its limits. */
export function complete(e: Enquiry): boolean {
  const len = (s: string, lo: number, hi: number) => s.trim().length >= lo && s.trim().length <= hi;
  return (
    len(e.organisation, 2, 120) &&
    len(e.contactName, 2, 80) &&
    len(e.contact, 5, 120) &&
    (PROVINCES as readonly string[]).includes(e.province) &&
    Number.isInteger(e.centres) &&
    e.centres >= 1 &&
    e.centres <= 10000 &&
    e.message.trim().length <= 2000
  );
}

/** Sends the enquiry; the outcome says what to show. */
export async function sendEnquiry(e: Enquiry, post: typeof fetch = fetch): Promise<Outcome> {
  if (!complete(e)) return 'bad';
  // No card numbers in free text (EV-PAY-e1); the database refuses them too (migration 0508).
  if (hasCardNumber(e.message)) return 'card';
  let res: Response;
  try {
    res = await post('/db/rest/v1/rpc/submit_partner_enquiry', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({
        p_organisation: e.organisation.trim(),
        p_contact_name: e.contactName.trim(),
        p_contact: e.contact.trim(),
        p_province: e.province,
        p_centres: e.centres,
        p_message: e.message.trim(),
        p_consent_version: CONSENT_VERSION
      })
    });
  } catch {
    return 'failed';
  }
  if (res.ok) return 'sent';
  let message = '';
  try {
    const body = (await res.json()) as { message?: unknown };
    message = String(body.message ?? '');
  } catch {
    // No body: judged by the status alone.
  }
  if (message.includes('not open')) return 'closed';
  if (message.includes('too many')) return 'limit';
  if (message.includes('no card numbers')) return 'card';
  if (res.status === 400) return 'bad';
  return 'failed';
}
