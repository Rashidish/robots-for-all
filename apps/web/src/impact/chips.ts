// The chip check on live connections (impact reporting IR-8c2, IR-40). While a micro:bit sends
// readings to the AI Lab, its sensor sender lists the I2C addresses on the board's pins once. A
// robot profile whose `detect` addresses are all there names the expansion board plugged in, and
// the connection is noted with that profile as *confirmed*. Only published chip-driven profiles
// count; when two fit equally well, nothing is confirmed.
import { countBoard, microbitId, microbitType } from './boards';

export interface ChipProfile {
  id: string;
  detect: number[];
}

const files = import.meta.glob<{ id: string; detect?: number[]; status?: string }>(
  '../../../../content/robots/*.json',
  { eager: true, import: 'default' }
);

/** The published profiles that can be found by their chip. */
export const CHIP_PROFILES: ChipProfile[] = Object.values(files)
  .filter((p) => p.status === 'published' && Array.isArray(p.detect) && p.detect.length > 0)
  .map((p) => ({ id: p.id, detect: p.detect ?? [] }));

/** The profile whose addresses were all found, the most specific one; null if none or a tie. */
export function profileForChips(
  found: readonly number[],
  profiles: readonly ChipProfile[] = CHIP_PROFILES
): string | null {
  const fits = profiles
    .filter((p) => p.detect.length > 0 && p.detect.every((a) => found.includes(a)))
    .sort((a, b) => b.detect.length - a.detect.length);
  const [best, next] = fits;
  if (!best || (next && next.detect.length === best.detect.length)) return null;
  return best.id;
}

/** Notes the connected micro:bit's expansion board when its chip was found (once a connection). */
export function confirmChips(
  found: readonly number[],
  link: unknown,
  profiles: readonly ChipProfile[] = CHIP_PROFILES
): string | null {
  const profile = profileForChips(found, profiles);
  if (!profile) return null;
  countBoard({
    kind: 'connect',
    controller: microbitType(link),
    id: microbitId(link),
    profile,
    confirmed: true
  });
  return profile;
}
