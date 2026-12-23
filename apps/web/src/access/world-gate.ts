// The World list's gate (access and profile AP-4, AP-a2b3), loaded by the simulator's Robot view
// only when the gate may run: while nobody is registered on this phone, the worlds past the first
// TRY_LIMIT of the list ask to register. Read from the phone only; nothing is kept or sent.
import { gateLocks } from './gate-start';
import { TRY_LIMIT, worldsPastTries } from './tiers';

/** The worlds that ask to register on this phone, with the limit; null while the gate is open. */
export async function lockedWorlds(
  switchOn: boolean,
  drafts: boolean,
  groups: readonly { worlds: readonly { id: string }[] }[]
): Promise<{ limit: number; past: ReadonlySet<string> } | null> {
  if (!(await gateLocks(switchOn, drafts))) return null;
  return { limit: TRY_LIMIT, past: worldsPastTries(groups) };
}
