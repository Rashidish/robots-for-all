// Meet your board MB-6: the board maps that have a printable A5 pinout card, and the big pins as
// they are printed on the board (markings, not words, so they are never translated).
export const BOARD_CARDS: Readonly<Record<string, readonly string[]>> = {
  'microbit-board': ['0', '1', '2', '3V', 'GND']
};

export const hasCard = (mapId: string): boolean => Object.hasOwn(BOARD_CARDS, mapId);
