// Evaluation passes (access and profile AP-10, AP-b6a; migrations 0408 and 0409): the link a pass
// holder opens. The secret goes after # so the browser never sends it to a server or a log; the
// site's /evaluate/ page reads it and asks the database.

/** The private link for a pass's secret on the given site (e.g. https://robotsforall.org.za). */
export function passLink(site: string, token: string): string {
  return `${site.replace(/\/+$/, '')}/evaluate/#${token}`;
}

export type PassState = 'active' | 'ended' | 'revoked';

/** Where a pass stands now. */
export function passState(
  p: { expires_at: string; revoked_at: string | null },
  now: number = Date.now()
): PassState {
  if (p.revoked_at) return 'revoked';
  return Date.parse(p.expires_at) > now ? 'active' : 'ended';
}

/** The number of days from the form: whole days from 1 to 90, 30 when left empty. */
export function passDays(raw: unknown): number | null {
  const s = String(raw ?? '').trim();
  if (s === '') return 30;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= 90 ? n : null;
}
