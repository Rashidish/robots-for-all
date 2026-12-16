// The board in the lab (electronics lab EL-j2b2, ADR-0030): what each pin of a controller profile
// can do, which on-screen micro:bit pin stands for it, and why some pins are best left alone. The
// lab draws the board from this and the pin picker says it in words.
import { type Ability, CAUTIONS, type ControllerProfile } from './controllers';

export type PinState = 'screen' | 'ok' | 'caution' | 'avoid';

export interface PinFact {
  name: string;
  abilities: Ability[];
  /** The on-screen micro:bit pin (P0, P1, P2) that stands for it in the lab, if any. */
  screen: string | null;
  /** Why to leave it alone (a key of AVOID_REASONS), or null. */
  reason: string | null;
  state: PinState;
}

/**
 * Every pin of the profile in a stable order: the usable pins as the profile lists them, then the
 * pins to avoid that aren't usable at all. A strapping or input-only pin is usable with care.
 */
export function pinFacts(profile: ControllerProfile): PinFact[] {
  const screenOf = new Map(Object.entries(profile.sim?.pins ?? {}).map(([sim, pin]) => [pin, sim]));
  const reasonOf = new Map(profile.avoid.map((a) => [a.pin, a.reason as string]));
  const facts: PinFact[] = profile.pins.map((p) => {
    const screen = screenOf.get(p.name) ?? null;
    const reason = reasonOf.get(p.name) ?? null;
    const state: PinState = screen
      ? 'screen'
      : reason === null
        ? 'ok'
        : CAUTIONS.includes(reason)
          ? 'caution'
          : 'avoid';
    return { name: p.name, abilities: [...p.abilities], screen, reason, state };
  });
  const listed = new Set(facts.map((f) => f.name));
  for (const a of profile.avoid) {
    if (listed.has(a.pin)) continue;
    listed.add(a.pin);
    facts.push({
      name: a.pin,
      abilities: [],
      screen: null,
      reason: a.reason,
      state: CAUTIONS.includes(a.reason) ? 'caution' : 'avoid'
    });
  }
  return facts;
}

/** Pins in two rows for the board picture, like the two edges of a real board. */
export function pinRows(facts: PinFact[]): [PinFact[], PinFact[]] {
  const half = Math.ceil(facts.length / 2);
  return [facts.slice(0, half), facts.slice(half)];
}
