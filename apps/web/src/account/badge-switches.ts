// The badge wall's site switches (badge wall spec BW-11): Badge wall, Class wall and Posters, sub-
// switches of the certificates module, and Badge sharing (MOD-g4g), a sub-switch of parent
// engagement. The page carries each as a data attribute; a switch is on unless the page says it
// is off.

export type BadgeSwitch = 'badge-wall' | 'class-wall' | 'posters' | 'badge-sharing';

export const badgeSwitchOn = (name: BadgeSwitch): boolean =>
  typeof document === 'undefined' || document.querySelector(`[data-${name}="off"]`) === null;
