// Modules MOD-27: how close a class is to a limit, for the organisation admin's Modules page.
// The same thresholds as the back office: 80% is near, at or over the cap is full; a cap of 0
// means the thing is off for the class, which is not a warning.
export type LimitUseState = 'ok' | 'near' | 'full';

export function limitUse(
  used: number | null,
  cap: number | null
): { state: LimitUseState; share: number } | null {
  if (used === null || cap === null || cap <= 0) return null;
  const share = used / cap;
  return { state: share >= 1 ? 'full' : share >= 0.8 ? 'near' : 'ok', share };
}
