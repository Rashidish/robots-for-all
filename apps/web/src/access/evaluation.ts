// Evaluation passes (access and profile AP-10, AP-b6a; migrations 0408 and 0409). A funder or
// evaluator opens the private link the back office gave them (/evaluate/#<secret>); the database
// says whether the pass is good and counts the opening. While it is, this phone keeps the pass:
// every page shows the Evaluation marker and the Register free gate stays open, read-only. No
// account; the pass gives the phone only the "registered" cookie (ADR-0032) until it ends; it is
// asked about again once a day when online, so a revoked pass
// stops on this phone within a day, and an ended one at once.

import { PASS_KEY } from './evaluation-open';

export { PASS_KEY };
const RECHECK_MS = 24 * 3600_000;

export interface KeptPass {
  token: string;
  holder: string;
  organisation: string;
  /** When the pass ends (ISO). */
  expiresAt: string;
  /** When the database last said the pass is good (ms). */
  checkedAt: number;
}

/** The pass kept on this phone, when it has not ended; null otherwise. */
export function keptPass(
  storage: Pick<Storage, 'getItem'> | null,
  now: number = Date.now()
): KeptPass | null {
  try {
    const raw = storage?.getItem(PASS_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<KeptPass>;
    if (
      typeof p.token !== 'string' ||
      !/^[0-9a-f]{64}$/.test(p.token) ||
      typeof p.holder !== 'string' ||
      typeof p.organisation !== 'string' ||
      typeof p.expiresAt !== 'string' ||
      typeof p.checkedAt !== 'number'
    )
      return null;
    const ends = Date.parse(p.expiresAt);
    return Number.isFinite(ends) && ends > now ? (p as KeptPass) : null;
  } catch {
    return null;
  }
}

/** The secret from the link's fragment (#<64 hex>), or null. */
export function tokenFromHash(hash: string): string | null {
  const t = hash.replace(/^#/, '').trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(t) ? t : null;
}

export type OpenOutcome =
  { kind: 'open'; pass: KeptPass } | { kind: 'refused' } | { kind: 'failed' };

/** Asks the database about a pass (and so counts an opening). */
export async function openPass(
  token: string,
  post: typeof fetch = fetch,
  now: number = Date.now()
): Promise<OpenOutcome> {
  let res: Response;
  try {
    res = await post('/db/rest/v1/rpc/open_evaluation_pass', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // Same-origin: an open pass gives this phone the registered cookie (ADR-0032).
      credentials: 'same-origin',
      body: JSON.stringify({ p_token: token })
    });
  } catch {
    return { kind: 'failed' };
  }
  if (!res.ok) return { kind: 'failed' };
  let rows: unknown;
  try {
    rows = await res.json();
  } catch {
    return { kind: 'failed' };
  }
  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
  if (!row) return { kind: 'refused' };
  const holder = String(row['holder'] ?? '');
  const organisation = String(row['organisation'] ?? '');
  const expiresAt = String(row['expires_at'] ?? '');
  if (!holder || !Number.isFinite(Date.parse(expiresAt))) return { kind: 'failed' };
  return { kind: 'open', pass: { token, holder, organisation, expiresAt, checkedAt: now } };
}

export function keepPass(storage: Pick<Storage, 'setItem'>, pass: KeptPass): void {
  storage.setItem(PASS_KEY, JSON.stringify(pass));
}

export function endPass(storage: Pick<Storage, 'removeItem'>): void {
  storage.removeItem(PASS_KEY);
}

/** Is the kept pass due to be asked about again? */
export const recheckDue = (pass: KeptPass, now: number = Date.now()): boolean =>
  now - pass.checkedAt >= RECHECK_MS;

/**
 * Asks about the kept pass again when due: refused ends it on this phone; a failure (offline)
 * keeps it until it ends. Returns the pass still kept, or null.
 */
export async function recheckPass(
  storage: Storage,
  post: typeof fetch = fetch,
  now: number = Date.now()
): Promise<KeptPass | null> {
  const pass = keptPass(storage, now);
  if (!pass || !recheckDue(pass, now)) return pass;
  const out = await openPass(pass.token, post, now);
  if (out.kind === 'refused') {
    endPass(storage);
    return null;
  }
  if (out.kind === 'open') {
    keepPass(storage, out.pass);
    return out.pass;
  }
  return pass;
}
