// The lab's picture library (electronics lab EL-17 to EL-19): every lab part in one of the five
// Electronics families, with its voltage and a one-line job, the lesson's kit first. The words
// are translation keys (lab_part_<kind>, lab_job_<kind>); pictures are the Electronics topics'
// own (content/electronics/<topic>/picture.svg), fetched when the library opens. A part with no
// topic of its own (a resistor, a potentiometer) has its own picture in /lab/parts/<kind>/
// instead, so it never shows another part's; named picture.svg so it is kept for offline use.
import type { Circuit } from '../../../../packages/circuit/src/model';
import { PARTS, type PartKind } from '../../../../packages/circuit/src/parts';
import { TRAY } from './layout';

export const FAMILIES = ['brain', 'senses', 'muscles', 'nerves', 'power'] as const;
export type Family = (typeof FAMILIES)[number];

export interface LibraryPart {
  kind: PartKind;
  family: Family;
  /** Its working voltage, as printed on parts (a fact, not words). */
  volts: string;
  /** The Electronics topic it belongs to. */
  topic: string;
  /** Its picture: its own when it shares a topic with another part, else the topic's. */
  picture: string;
}

/** Parts drawn on their own, as their topic's picture is of another part. */
export const OWN_PICTURE: ReadonlySet<PartKind> = new Set(['resistor', 'potentiometer']);

const FAMILY: Record<PartKind, Family> = {
  microbit: 'brain',
  button: 'senses',
  switch: 'senses',
  ldr: 'senses',
  potentiometer: 'senses',
  distance: 'senses',
  led: 'muscles',
  buzzer: 'muscles',
  motor: 'muscles',
  resistor: 'nerves',
  'motor-driver': 'nerves',
  battery: 'power'
};

const VOLTS: Record<PartKind, string> = {
  microbit: '3 V',
  button: '0–6 V',
  switch: '0–6 V',
  ldr: '0–6 V',
  potentiometer: '0–6 V',
  distance: '3 V',
  led: '≈2 V',
  buzzer: '3–6 V',
  motor: '3–6 V',
  resistor: '0–6 V',
  'motor-driver': '2.5–6 V',
  battery: '1.5–6 V'
};

/** Every part in the library, in tray order. Mains, coin cells and 9 V batteries never are. */
export const LIBRARY: LibraryPart[] = TRAY.map((kind) => ({
  kind,
  family: FAMILY[kind],
  volts: VOLTS[kind],
  topic: PARTS[kind].topic,
  picture: OWN_PICTURE.has(kind)
    ? `/lab/parts/${kind}/picture.svg`
    : `/electronics/${PARTS[kind].topic}/picture.svg`
}));

/**
 * The lesson's kit (EL-18): the parts in its starting circuit and the parts whose Electronics
 * topics the lesson uses. Empty when there is no lesson, so the whole library shows.
 */
export function kitFor(start: Circuit | null, topics: readonly string[]): PartKind[] {
  if (!start && !topics.length) return [];
  const kinds = new Set<PartKind>(start?.parts.map((p) => p.kind) ?? []);
  for (const part of LIBRARY) if (topics.includes(part.topic)) kinds.add(part.kind);
  return LIBRARY.map((p) => p.kind).filter((k) => kinds.has(k));
}

/** The parts shown: one family (or all), only the kit unless lifted, matching the search. */
export function shownParts(
  family: Family | 'all',
  kit: readonly PartKind[],
  allParts: boolean,
  search: string,
  nameOf: (kind: PartKind) => string
): LibraryPart[] {
  const q = search.trim().toLowerCase();
  return LIBRARY.filter(
    (p) =>
      (family === 'all' || p.family === family) &&
      (allParts || !kit.length || kit.includes(p.kind)) &&
      (!q || nameOf(p.kind).toLowerCase().includes(q))
  );
}
