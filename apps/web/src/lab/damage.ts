// Board care BC-6: the mistakes that would damage a real board or battery, so the lab says
// "This would damage a real board" with the reason and a link to the Electronics topic that
// explains it. The mistake is made on screen, not on hardware. Others (an LED the wrong way
// round, the grounds not joined) just don't work, and stay plain problems.
export const DAMAGE: Readonly<Record<string, string>> = {
  // A battery's + joined straight to its −: it heats up and can burn.
  circuit_battery_short: 'battery-safety',
  // The battery's + on a ground is a short too.
  lab_warn_plus_ground: 'battery-safety',
  // Too much current through a micro:bit pin burns the pin.
  circuit_pin_overload: 'motor-driver',
  // A motor on the micro:bit's own power: far more current than the board can give.
  lab_warn_motor_power: 'motor-driver',
  // A battery pack feeding the micro:bit's 3V pin: more than its 3.6 V, or fighting its own supply.
  lab_warn_rails_joined: 'look-after-your-board'
};

/** The topic that explains why `key` would damage a real board, if it would; else null. */
export const damageTopic = (key: string, topics: readonly string[]): string | null => {
  const topic = DAMAGE[key];
  if (!topic) return null;
  return topics.length === 0 || topics.includes(topic) ? topic : 'look-after-your-board';
};
