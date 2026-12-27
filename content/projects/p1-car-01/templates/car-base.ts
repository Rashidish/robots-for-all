// Parts for "Starter car base" (p1-car-01, landing page LP-11). Drawn by Claude; reviewed and
// build-tested with the lesson. One base with two wheel slots, two servo cutouts (micro servos sit
// in them later, Phase 2) and holes for the front skid and the battery holder's cable ties. The
// wheels are on their own sheet (car-wheels). True scale on A4.
import { defineSheet, shape } from '../../../../packages/templates/src/index';

export default defineSheet({
  title: 'Starter car base',
  parts: [
    shape({
      name: 'Car base (front at the top)',
      width: 150,
      height: 130,
      path:
        'M0 0H150V130H0Z' +
        // Wheel slots, 12 × 66 mm, 8 mm in from each side.
        'M8 50H20V116H8Z' +
        'M130 50H142V116H130Z' +
        // Servo cutouts, 23 × 23 mm, a 4 mm bridge from each slot.
        'M24 66H47V89H24Z' +
        'M103 66H126V89H103Z',
      holes: [
        // Front skid (a bottle lid held by a split pin).
        { x: 70, y: 14, d: 4 },
        { x: 80, y: 14, d: 4 },
        // Cable ties for the battery holder (Phase 2).
        { x: 55, y: 32, d: 4 },
        { x: 95, y: 32, d: 4 },
        { x: 55, y: 56, d: 4 },
        { x: 95, y: 56, d: 4 }
      ],
      measurements: [
        'base: rectangle 150 × 130 mm; the front is the short side with two holes near it',
        'wheel slots: 12 × 66 mm, 8 mm in from each side, from 50 mm to 116 mm back from the front',
        'servo cutouts: 23 × 23 mm, 4 mm in from each slot, from 66 mm to 89 mm back from the front',
        'holes (4 mm): two for the skid 14 mm from the front, 10 mm apart in the middle; four for cable ties at 32 mm and 56 mm back, 40 mm apart in the middle'
      ]
    })
  ]
});
