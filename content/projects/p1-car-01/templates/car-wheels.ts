// Wheels for "Starter car base" (p1-car-01, landing page LP-11). Drawn by Claude; reviewed and
// build-tested with the lesson. Four 60 mm discs with skewer-sized axle holes: glue two together
// for each of the two wheels, so each wheel fits its 12 mm slot with room to turn.
import { defineSheet, disc } from '../../../../packages/templates/src/index';

const wheel = (n: number) => disc({ name: `Wheel disc ${n}`, diameter: 60, axleHole: 3 });

export default defineSheet({
  title: 'Starter car wheels',
  parts: [wheel(1), wheel(2), wheel(3), wheel(4)]
});
