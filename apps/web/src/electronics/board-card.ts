// Meet your board MB-6: the board maps that have a printable A5 pinout card, and the big pins as
// they are printed on the board (markings, not words, so they are never translated).
export const BOARD_CARDS: Readonly<Record<string, readonly string[]>> = {
  'microbit-board': ['0', '1', '2', '3V', 'GND']
};

export const hasCard = (mapId: string): boolean => Object.hasOwn(BOARD_CARDS, mapId);

/** Each other board's map (MB-b3b), by controller profile id: the map shows its board's card. */
export const PROFILE_MAPS: Readonly<Record<string, string>> = {
  pico: 'pico-board',
  esp32: 'esp-board'
};

/** The pinout card a board map links to: its own card, its profile's card, or none. */
export function cardHref(mapId: string): string | null {
  if (hasCard(mapId)) return `/electronics/maps/${mapId}/card/`;
  const profile = Object.keys(PROFILE_MAPS).find((id) => PROFILE_MAPS[id] === mapId);
  return profile ? `/electronics/boards/${profile}/card/` : null;
}

/** A pin on a generated card (MB-7): its marking, what it can do and why to leave it, if so. */
export interface CardPin {
  name: string;
  /** Word keys for what it can do (keys have no digits: i2c is lab_board_can_ic). */
  can: string[];
  /** The word key for why to leave it alone or take care, or null. */
  why: string | null;
  /** True when the reason only warns (strapping, input only). */
  caution: boolean;
}

interface Profile {
  id: string;
  pins: { name: string; abilities: string[] }[];
  avoid: { pin: string; reason: string }[];
}

/** The micro:bit's card comes from its board map; the other boards' come from their profiles. */
export const PROFILE_CARD_SKIP = 'microbit-v2';

/** A controller profile's pins for its pinout card, as printed on the board and in profile order. */
export function profileCardPins(profile: Profile, cautions: readonly string[]): CardPin[] {
  const avoid = new Map(profile.avoid.map((a) => [a.pin, a.reason]));
  return profile.pins.map((p) => {
    const reason = avoid.get(p.name) ?? null;
    return {
      name: p.name,
      can: p.abilities.map((a) => `lab_board_can_${a.replace(/\d/g, '')}`),
      why: reason ? `lab_board_why_${reason}` : null,
      caution: reason !== null && cautions.includes(reason)
    };
  });
}
