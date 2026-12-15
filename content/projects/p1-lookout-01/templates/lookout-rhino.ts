// Parts for "Lookout rhino" (p1-lookout-01), the cyber library's rhino (cyber spec CY-4).
// Drawn by Claude; reviewed with the lesson. Sizes are millimetres at true scale on A4.
// One sheet for every Cyber activity: in Phase 1 a string pulls the lookout arm and the cork bird
// flaps up; in Phase 2 a micro servo on the servo plate moves the same arm when a program raises
// an alarm (CY-c).
import { defineSheet, shape, strip } from '../../../../packages/templates/src/index';

const stand = (side: string) =>
  shape({
    name: `Stand, ${side}`,
    width: 40,
    height: 60,
    path: 'M0 0H40V60H0Z',
    folds: [{ x1: 0, y1: 35, x2: 40, y2: 35 }],
    measurements: [
      'stand: 40 × 60 mm, folded 35 mm from the top; glue the top part behind the legs'
    ]
  });

export default defineSheet({
  title: 'Lookout rhino: parts',
  parts: [
    shape({
      name: 'Rhino body',
      width: 150,
      height: 75,
      path:
        'M4 46C4 40 6 38 8 38L14 12L22 34L30 30L34 20L38 28C44 24 48 20 52 20L56 8L62 18' +
        'C84 10 116 10 134 18C146 24 150 38 146 50L150 56L142 54L138 60V75H124V62H98V75H84V62' +
        'H62V75H48V60C36 60 20 58 12 54C6 52 4 50 4 46Z',
      holes: [
        { x: 100, y: 24, d: 4 },
        { x: 136, y: 36, d: 4 }
      ],
      measurements: [
        'arm pivot hole: 100 mm from the nose end, 24 mm down from the top',
        'string hole: near the tail, 136 mm from the nose end, 36 mm down'
      ]
    }),
    strip({ name: 'Lookout arm', length: 110, width: 12, holes: 3 }),
    shape({
      name: 'Bird wings',
      width: 70,
      height: 24,
      path: 'M31 8C24 0 8 0 2 6C8 16 22 22 31 16H39C48 22 62 16 68 6C62 0 46 0 39 8Z',
      folds: [{ x1: 35, y1: 4, x2: 35, y2: 20 }],
      measurements: [
        'wings: 70 mm tip to tip, 24 mm high; fold in the middle and glue the fold on top of the cork'
      ]
    }),
    stand('left'),
    stand('right'),
    shape({
      name: 'Servo plate',
      width: 50,
      height: 30,
      path: 'M0 0H50V30H0Z',
      holes: [
        { x: 5, y: 5, d: 3 },
        { x: 45, y: 5, d: 3 },
        { x: 5, y: 25, d: 3 },
        { x: 45, y: 25, d: 3 }
      ],
      measurements: [
        'servo plate (Phase 2): 50 × 30 mm; a 3 mm hole 5 mm in from each corner for cable ties',
        'glue it behind the body, under the arm'
      ]
    })
  ]
});
