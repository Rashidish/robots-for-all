// Pilot interest page (docs/specs/pilot-interest.md PI-2 to PI-4): sends one adult's details,
// signed out, to /db/ on our own domain (submit_pilot_interest, migration 0428). No cookie,
// session, tracker or third-party captcha; the database refuses it while the pilot_interest legal
// switch is off, drops a filled honeypot and keeps a flood out.

export const PROVINCES = ['EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC'] as const;
export const KINDS = ['school', 'club', 'foundation', 'event_organiser', 'other'] as const;
export const PILOTS = ['lessons', 'events', 'both'] as const;
/** How you heard about us (growth engine GE-9): optional, counts only, never a tracking link. */
export const HEARD = ['talk', 'event', 'linkedin', 'newsletter', 'friend', 'other'] as const;

/** The version of the notice and consent tick shown with the form. */
export const CONSENT_VERSION = '1.0';

export interface Interest {
  name: string;
  organisation: string;
  role: string;
  email: string;
  kind: string;
  pilot: string;
  /** One of PROVINCES, or 'outside' with a country. */
  province: string;
  country: string;
  /** How they heard about us: one of HEARD, or '' when they didn't say (GE-9). */
  heard?: string;
  /** The honeypot: hidden from people, so only a bot fills it. */
  website: string;
}

export type Outcome = 'sent' | 'closed' | 'limit' | 'bad' | 'failed';

const len = (s: string, lo: number, hi: number) => s.trim().length >= lo && s.trim().length <= hi;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** True when every field the database needs is filled in within its limits. */
export function complete(e: Interest): boolean {
  const outside = e.province === 'outside';
  return (
    len(e.name, 2, 80) &&
    len(e.organisation, 2, 120) &&
    len(e.role, 2, 80) &&
    len(e.email, 5, 120) &&
    EMAIL.test(e.email.trim()) &&
    (KINDS as readonly string[]).includes(e.kind) &&
    (PILOTS as readonly string[]).includes(e.pilot) &&
    (outside || (PROVINCES as readonly string[]).includes(e.province)) &&
    (!outside || len(e.country, 2, 60)) &&
    (!e.heard || (HEARD as readonly string[]).includes(e.heard))
  );
}

/** Sends the details; the outcome says what to show. */
export async function sendInterest(e: Interest, post: typeof fetch = fetch): Promise<Outcome> {
  if (!complete(e)) return 'bad';
  let res: Response;
  try {
    res = await post('/db/rest/v1/rpc/submit_pilot_interest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify({
        p_name: e.name.trim(),
        p_organisation: e.organisation.trim(),
        p_role: e.role.trim(),
        p_email: e.email.trim(),
        p_kind: e.kind,
        p_pilot: e.pilot,
        p_province: e.province,
        p_country: e.province === 'outside' ? e.country.trim() : null,
        p_consent_version: CONSENT_VERSION,
        p_website: e.website,
        p_heard: e.heard || null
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
  if (res.status === 400) return 'bad';
  return 'failed';
}
