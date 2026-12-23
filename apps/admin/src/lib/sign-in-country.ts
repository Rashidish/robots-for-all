// RS-b2b (resilience and security RS-18, acceptance 5): the country Cloudflare gives a back-office
// request, read after the second step (MFA) so a sign-in from a new country raises an alert
// (migration 0394). Only the two-letter code, never the address. Cloudflare sets it on the
// Worker's request (`request.cf.country`) and as the `cf-ipcountry` header; local development
// has neither, so nothing is recorded there.

/** Cloudflare's country for this request ('XX' unknown, 'T1' Tor), or null when there is none. */
export function signInCountry(request: Request): string | null {
  const cf = (request as Request & { cf?: { country?: unknown } }).cf;
  const raw = typeof cf?.country === 'string' ? cf.country : request.headers.get('cf-ipcountry');
  const code = (raw ?? '').trim().toUpperCase();
  return /^[A-Z][A-Z0-9]$/.test(code) ? code : null;
}
