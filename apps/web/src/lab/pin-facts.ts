// Pin facts (electronics lab EL-25): what each micro:bit pin can do, and what else on the board
// uses it. Each fact is a translation key; the lab shows them when a pin is tapped.
export type Can = 'digital' | 'analogue' | 'touch' | 'servo';

export interface PinFact {
  can: Can[];
  /** What else on the board uses the pin, as a translation key; null when nothing. */
  shared:
    | 'lab_pin_shared_display'
    | 'lab_pin_shared_button_a'
    | 'lab_pin_shared_button_b'
    | 'lab_pin_shared_sensors'
    | null;
  /** A power pin's own fact, as a translation key. */
  power?: 'lab_pin_fact_power' | 'lab_pin_fact_gnd';
}

const RING: PinFact = { can: ['digital', 'analogue', 'touch', 'servo'], shared: null };

export const PIN_FACTS: Record<string, PinFact> = {
  P0: RING,
  P1: RING,
  P2: RING,
  '3V': { can: [], shared: null, power: 'lab_pin_fact_power' },
  GND: { can: [], shared: null, power: 'lab_pin_fact_gnd' },
  P3: { can: ['digital', 'analogue'], shared: 'lab_pin_shared_display' },
  P4: { can: ['digital', 'analogue'], shared: 'lab_pin_shared_display' },
  P5: { can: ['digital'], shared: 'lab_pin_shared_button_a' },
  P6: { can: ['digital'], shared: 'lab_pin_shared_display' },
  P7: { can: ['digital'], shared: 'lab_pin_shared_display' },
  P8: { can: ['digital'], shared: null },
  P9: { can: ['digital'], shared: 'lab_pin_shared_display' },
  P10: { can: ['digital', 'analogue'], shared: 'lab_pin_shared_display' },
  P11: { can: ['digital'], shared: 'lab_pin_shared_button_b' },
  P12: { can: ['digital'], shared: null },
  P13: { can: ['digital'], shared: null },
  P14: { can: ['digital'], shared: null },
  P15: { can: ['digital'], shared: null },
  P16: { can: ['digital'], shared: null },
  P19: { can: ['digital'], shared: 'lab_pin_shared_sensors' },
  P20: { can: ['digital'], shared: 'lab_pin_shared_sensors' }
};

/** The fact for a pin as words: what it can do, then what shares it (or a power pin's fact). */
export function pinFact(name: string, t: (key: string) => string): string | null {
  const f = PIN_FACTS[name];
  if (!f) return null;
  if (f.power) return t(f.power);
  const can = `${t('lab_pin_can')} ${f.can.map((c) => t(`lab_pin_${c}`)).join(', ')}.`;
  return f.shared ? `${can} ${t(f.shared)}` : can;
}

export type Sharer = NonNullable<PinFact['shared']>;

/**
 * What on the board a program keeps busy (board care MB-5): the display unless the program
 * switches it off, a button when the program reads it, and the board's own sensors always.
 */
export function sharersInUse(code: string | null): Set<Sharer> {
  const busy = new Set<Sharer>(['lab_pin_shared_sensors']);
  if (!code || !/\bdisplay\.off\(\)/.test(code)) busy.add('lab_pin_shared_display');
  if (code && /\bbutton_a\b/.test(code)) busy.add('lab_pin_shared_button_a');
  if (code && /\bbutton_b\b/.test(code)) busy.add('lab_pin_shared_button_b');
  return busy;
}

/** True when the pin's other job is busy, so the lab greys it out with the reason. */
export function pinBusy(name: string, busy: Set<Sharer>): boolean {
  const shared = PIN_FACTS[name]?.shared;
  return !!shared && busy.has(shared);
}
