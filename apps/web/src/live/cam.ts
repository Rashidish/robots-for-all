// The phone camera's page (/live/cam/, live sessions spec FR-6, LS-5b): no sign-in. The code from
// the studio's QR comes after `#`, so it never reaches a server log; the page hands it to the
// session service once and forgets it, then sends its back camera only (no mic, so no echo).
import type { Result } from './learner';

export interface CamJoined {
  url: string;
  token: string;
  name: string;
  viewChoice: boolean;
  adaptive: boolean;
}

/** The code from the address's fragment (`#c=…`), or null. */
export function codeFrom(hash: string): string | null {
  const c = new URLSearchParams(hash.replace(/^#/, '')).get('c');
  return c && /^[0-9a-f]{64}$/.test(c) ? c : null;
}

/** Hands the code to the session service: a token that can only send this camera. */
export async function claim(f: typeof fetch, code: string): Promise<Result<CamJoined>> {
  try {
    const res = await f('/live/api/cam', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code })
    });
    const text = await res.text();
    const body: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      return {
        ok: false,
        error: String((body as { message?: unknown } | null)?.message ?? res.status)
      };
    }
    return { ok: true, value: body as CamJoined };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

/** The words for a refusal. */
export function camError(error: string): string {
  if (error === 'offline') return 'live_offline';
  if (/expired/.test(error)) return 'live_cam_expired';
  if (/ended/.test(error)) return 'live_ended';
  if (/not on/.test(error)) return 'live_closed';
  return 'live_problem';
}
