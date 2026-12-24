// The badge wall's site switches (badge wall spec BW-11): Badge wall, Class wall and Posters, sub-
// switches of the certificates module, and Badge sharing (MOD-g4g), a sub-switch of parent
// engagement, with the weekly question (MOD-g4i) and Try at home (MOD-g4j). The page carries each
// as a data attribute; a switch is on unless the page says it is off.

export type BadgeSwitch =
  'badge-wall' | 'class-wall' | 'posters' | 'badge-sharing' | 'weekly-question' | 'try-at-home';

export const badgeSwitchOn = (name: BadgeSwitch): boolean =>
  typeof document === 'undefined' || document.querySelector(`[data-${name}="off"]`) === null;
