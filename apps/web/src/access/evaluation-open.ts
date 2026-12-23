// The cheapest look at an evaluation pass on this phone (access and profile AP-10, AP-b6a), for
// code on every page: the Register free gate and the loader of the Evaluation strip. The full
// check, the strip and the daily recheck live in evaluation.ts and load only when a pass is kept.

export const PASS_KEY = 'rfa-evaluation';

/** Is a pass kept on this phone that has not ended? Without a storage, this phone's own. */
export function passOpen(
  storage?: Pick<Storage, 'getItem'> | null,
  now: number = Date.now()
): boolean {
  try {
    const kept = (storage === undefined ? localStorage : storage)?.getItem(PASS_KEY);
    const p = JSON.parse(kept ?? 'null') as { expiresAt?: unknown } | null;
    return typeof p?.expiresAt === 'string' && Date.parse(p.expiresAt) > now;
  } catch {
    return false;
  }
}
