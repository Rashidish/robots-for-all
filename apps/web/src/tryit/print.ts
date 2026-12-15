// Print this machine (machines spec §14, TI-15): a Try it machine, as the learner set it, turned
// into true-size A4 cutout sheets through the template generator, with what else to get from the
// parts catalogue. Pure, so it is tested without a browser; the page is /machines/print/.
import {
  defineSheet,
  disc,
  type Fact,
  gear,
  gearCentreDistance,
  layout,
  type Part,
  type Say,
  type SheetDefinition,
  rack,
  shape,
  strip
} from '../../../../packages/templates/src/index';
import { frameAt, KIND_DEFS, KINDS, type Kind } from '../../../../packages/sim/src/tryit';

/** The site's words, filled in: `w('tryit_part_gear', { n: '1', teeth: '12' })`. */
export type Words = (key: string, vars?: Record<string, string>) => string;

/** One thing to get besides the printed card, by catalogue id. */
export interface Need {
  part: string;
  qty: number;
}

/** Every catalogue part a printed machine may need, with the card and glue. */
export const PRINT_PARTS = [
  'cardboard-thick',
  'wooden-skewer',
  'drinking-straw',
  'split-pin',
  'rubber-band',
  'string',
  'paper-cup',
  'universal-joint',
  'pipe-cleaner',
  'glue-stick'
] as const;

export interface PrintedMachine {
  parts: Part[];
  needs: Need[];
}

/** Strips are this wide, and their holes this far in from each end (half the width). */
const STRIP = 15;
const INSET = STRIP / 2;
/** The longest strip that fits across an A4 sheet inside its margins. */
const LONGEST = 190;

const r1 = (n: number) => Math.round(n * 10) / 10;
/** A gear's pitch radius in mm (module 2: as many mm as it has teeth). */
const pitchRadius = (teeth: number) => teeth;

/** A bar with a hole at each end, `between` mm apart (crank arm, rod, linkage bar). */
const bar = (name: string, between: number) =>
  strip({ name, length: between + 2 * INSET, width: STRIP, holes: 2 });

/** A board guide: a strip with holes at the given distances from the first. */
function guide(name: string, gaps: number[]): Part | null {
  const at = gaps.reduce<number[]>((acc, g) => [...acc, (acc.at(-1) ?? 0) + g], [0]);
  const length = (at.at(-1) ?? 0) + 2 * INSET;
  if (length > LONGEST) return null;
  return shape({
    name,
    width: r1(length),
    height: STRIP,
    path: `M0 0H${r1(length)}V${STRIP}H0Z`,
    holes: at.map((x) => ({ x: r1(INSET + x), y: STRIP / 2, d: 4 }))
  });
}

/** The block a crank's rod pushes along. */
const slider = (name: string) =>
  shape({ name, width: 30, height: 20, path: 'M0 0H30V20H0Z', holes: [{ x: 15, y: 10, d: 4 }] });

/** A Geneva wheel: a disc with `slots` slots cut in from the edge, `depth` mm deep. */
function slottedWheel(name: string, radius: number, slots: number, depth: number): Part {
  const r = r1(radius);
  const half = 2.5; // slots 5 mm wide: a skewer peg runs in them
  const points: string[] = [];
  for (let i = 0; i < slots; i++) {
    const a = (i * 2 * Math.PI) / slots;
    const next = ((i + 1) * 2 * Math.PI) / slots;
    const da = half / r;
    const inner = r - depth;
    const p = (rad: number, ang: number) =>
      `${r1(r + rad * Math.cos(ang))} ${r1(r + rad * Math.sin(ang))}`;
    // In along one side of the slot, across its end, out along the other side…
    points.push(p(r, a - da), p(inner, a - da), p(inner, a + da), p(r, a + da));
    // …then round the rim to the next slot.
    for (let s = 1; s < 8; s++) points.push(p(r, a + da + ((next - da - (a + da)) * s) / 8));
  }
  return shape({
    name,
    width: 2 * r,
    height: 2 * r,
    path: `M${points.join('L')}Z`,
    holes: [{ x: r, y: r, d: 4 }]
  });
}

/**
 * The parts to cut out for a machine with these slider values, and what else to get. Throws (with
 * the template generator's reason) when a part can't be cut from card at this size.
 */
export function machineParts(kind: Kind, v: Record<string, number>, w: Words): PrintedMachine {
  const n = (x: number) => String(r1(x));
  switch (kind) {
    case 'gear-train': {
      const teeth = ['t1', 't2', 't3', 't4'].map((k) => v[k] ?? 0).filter((t) => t > 0);
      const gears = teeth.map((t, i) =>
        gear({ name: w('tryit_part_gear', { n: String(i + 1), teeth: String(t) }), teeth: t })
      );
      const gaps = teeth.slice(1).map((t, i) => gearCentreDistance(teeth[i] ?? t, t));
      const g = guide(w('tryit_part_guide'), gaps);
      if (!g) gears[0]?.notes.push(w('tryit_note_axles', { n: gaps.map(n).join(', ') }));
      return {
        parts: g ? [...gears, g] : gears,
        needs: [
          { part: 'wooden-skewer', qty: teeth.length },
          { part: 'drinking-straw', qty: teeth.length }
        ]
      };
    }
    case 'crank-slider':
      return {
        parts: [
          bar(w('tryit_part_crank'), v['crank'] ?? 0),
          bar(w('tryit_part_rod'), v['rod'] ?? 0),
          slider(w('tryit_part_slider'))
        ],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'split-pin', qty: 2 },
          { part: 'drinking-straw', qty: 1 }
        ]
      };
    case 'geared-crank': {
      const [t1, t2] = [v['t1'] ?? 8, v['t2'] ?? 8];
      const motor = gear({ name: w('tryit_part_gear', { n: '1', teeth: String(t1) }), teeth: t1 });
      const big = gear({ name: w('tryit_part_gear', { n: '2', teeth: String(t2) }), teeth: t2 });
      motor.notes.push(w('tryit_note_axles', { n: n(gearCentreDistance(t1, t2)) }));
      return {
        parts: [
          motor,
          big,
          bar(w('tryit_part_crank'), v['crank'] ?? 0),
          bar(w('tryit_part_rod'), v['rod'] ?? 0),
          slider(w('tryit_part_slider'))
        ],
        needs: [
          { part: 'wooden-skewer', qty: 2 },
          { part: 'split-pin', qty: 2 },
          { part: 'drinking-straw', qty: 2 }
        ]
      };
    }
    case 'four-bar':
      return {
        parts: [
          bar(w('tryit_part_ground'), v['ground'] ?? 0),
          bar(w('tryit_part_crank'), v['crank'] ?? 0),
          bar(w('tryit_part_coupler'), v['coupler'] ?? 0),
          bar(w('tryit_part_rocker'), v['rocker'] ?? 0)
        ],
        needs: [{ part: 'split-pin', qty: 4 }]
      };
    case 'cam': {
      const radius = v['radius'] ?? 20;
      const offset = v['offset'] ?? 0;
      const cam = disc({
        name: w('tryit_part_cam'),
        diameter: 2 * radius,
        offsets: offset > 0 ? [offset] : []
      });
      cam.notes.push(
        w(offset > 0 ? 'tryit_note_cam_axle' : 'tryit_note_cam_centre', { n: n(offset) })
      );
      return {
        parts: [cam, strip({ name: w('tryit_part_follower'), length: 80, width: STRIP })],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'drinking-straw', qty: 2 }
        ]
      };
    }
    case 'pulley': {
      const length = frameAt('pulley', v, 0).measures['beltLength'] ?? 0;
      const first = disc({ name: w('tryit_part_pulley_in'), diameter: v['d1'] ?? 20 });
      first.notes.push(
        w(v['crossed'] === 1 ? 'tryit_note_belt_crossed' : 'tryit_note_belt', {
          n: String(Math.round(length))
        }),
        w('tryit_note_axles', { n: n(v['centres'] ?? 0) })
      );
      return {
        parts: [first, disc({ name: w('tryit_part_pulley_out'), diameter: v['d2'] ?? 20 })],
        needs: [
          { part: 'wooden-skewer', qty: 2 },
          { part: 'drinking-straw', qty: 2 },
          { part: 'rubber-band', qty: 1 }
        ]
      };
    }
    case 'rack': {
      const teeth = v['teeth'] ?? 12;
      return {
        parts: [
          gear({ name: w('tryit_part_pinion', { teeth: String(teeth) }), teeth }),
          rack({ name: w('tryit_part_rack'), teeth: 16 })
        ],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'drinking-straw', qty: 1 }
        ]
      };
    }
    case 'worm': {
      // A worm can't be cut flat from card: the wheel is printed and the worm is made by hand.
      const teeth = v['teeth'] ?? 20;
      const wheel = gear({ name: w('tryit_part_worm_wheel', { teeth: String(teeth) }), teeth });
      wheel.notes.push(w('tryit_note_worm', { n: String(v['starts'] ?? 1) }));
      return {
        parts: [wheel],
        needs: [
          { part: 'wooden-skewer', qty: 2 },
          { part: 'drinking-straw', qty: 2 },
          { part: 'rubber-band', qty: v['starts'] ?? 1 }
        ]
      };
    }
    case 'planetary': {
      const sun = v['sun'] ?? 12;
      const planet = v['planet'] ?? 12;
      const between = gearCentreDistance(sun, planet);
      const sunGear = gear({ name: w('tryit_part_sun', { teeth: String(sun) }), teeth: sun });
      // The ring gear's teeth point inwards: made from corrugated card, ridges in (its circle at
      // the gears' pitch is the same distance round as `ring` teeth).
      sunGear.notes.push(w('tryit_note_ring', { n: n(((sun + 2 * planet) * 9) / Math.PI) }));
      const planets = [1, 2, 3].map((k) =>
        gear({
          name: w('tryit_part_planet', { n: String(k), teeth: String(planet) }),
          teeth: planet
        })
      );
      return {
        parts: [sunGear, ...planets, bar(w('tryit_part_carrier'), between)],
        needs: [
          { part: 'wooden-skewer', qty: 2 },
          { part: 'split-pin', qty: 3 },
          { part: 'drinking-straw', qty: 1 }
        ]
      };
    }
    case 'ratchet': {
      const teeth = v['teeth'] ?? 12;
      const wheel = gear({ name: w('tryit_part_ratchet', { teeth: String(teeth) }), teeth });
      wheel.notes.push(w('tryit_note_ratchet'));
      return {
        parts: [
          wheel,
          bar(w('tryit_part_arm'), pitchRadius(teeth) + 22),
          bar(w('tryit_part_pawl'), 25),
          bar(w('tryit_part_holding_pawl'), 25)
        ],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'split-pin', qty: 2 },
          { part: 'drinking-straw', qty: 1 },
          { part: 'rubber-band', qty: 1 }
        ]
      };
    }
    case 'lever': {
      const effort = v['effort'] ?? 50;
      const load = v['load'] ?? 50;
      // One beam with the pivot hole between, when it fits a sheet; else two arms glued end to end.
      const beam = guide(w('tryit_part_beam'), [effort, load]);
      const parts = beam
        ? [beam]
        : [bar(w('tryit_part_effort_arm'), effort), bar(w('tryit_part_load_arm'), load)];
      if (!beam) parts[0]?.notes.push(w('tryit_note_beam'));
      return {
        parts,
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'drinking-straw', qty: 1 },
          { part: 'paper-cup', qty: 1 }
        ]
      };
    }
    case 'wheel-axle': {
      const wheel = disc({ name: w('tryit_part_wheel_big'), diameter: v['wheel'] ?? 100 });
      const axle = disc({
        name: w('tryit_part_axle_disc'),
        diameter: Math.max(v['axle'] ?? 20, 10)
      });
      axle.notes.push(w('tryit_note_axle_stack', { n: n(v['axle'] ?? 20) }));
      return {
        parts: [wheel, axle],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'drinking-straw', qty: 2 },
          { part: 'string', qty: 1 },
          { part: 'paper-cup', qty: 1 }
        ]
      };
    }
    case 'scissor': {
      const stages = v['stages'] ?? 2;
      const arm = v['arms'] ?? 80;
      // Arms with a hole at each end and one in the middle, where the pair cross.
      const arms = Array.from({ length: 2 * stages }, (_, i) =>
        strip({
          name: w('tryit_part_scissor_arm', { n: String(i + 1) }),
          length: arm + 2 * INSET,
          width: STRIP,
          holes: 3
        })
      );
      return {
        parts: arms,
        needs: [
          { part: 'split-pin', qty: 3 * stages + 1 },
          { part: 'wooden-skewer', qty: 1 }
        ]
      };
    }
    case 'u-joint': {
      // The joint itself is bought (or made from two bent paper clips); the card holds the shafts.
      const holder = (k: number) =>
        strip({ name: w('tryit_part_holder', { n: String(k) }), length: 40, width: 20, holes: 1 });
      const first = holder(1);
      first.notes.push(w('tryit_note_ujoint', { n: String(v['angle'] ?? 0) }));
      return {
        parts: [first, holder(2)],
        needs: [
          { part: 'universal-joint', qty: 1 },
          { part: 'wooden-skewer', qty: 2 },
          { part: 'drinking-straw', qty: 2 }
        ]
      };
    }
    case 'flywheel': {
      const fly = disc({ name: w('tryit_part_flywheel'), diameter: v['diameter'] ?? 100 });
      fly.notes.push(w('tryit_note_flywheel', { n: String(v['mass'] ?? 200) }));
      return {
        parts: [fly],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'drinking-straw', qty: 1 }
        ]
      };
    }
    case 'spring':
    case 'damper': {
      // A spring and a damper can't be cut from card: the card is the top bar they hang from.
      const top = strip({ name: w('tryit_part_top_bar'), length: 120, width: 20, holes: 3 });
      top.notes.push(w('tryit_note_spring', { n: String(v['weight'] ?? 500) }));
      if (kind === 'damper') top.notes.push(w('tryit_note_damper'));
      return {
        parts: [top],
        needs: [
          { part: 'rubber-band', qty: 1 },
          { part: 'string', qty: 1 },
          { part: 'paper-cup', qty: 1 }
        ]
      };
    }
    case 'bearing':
    case 'bushing': {
      const wheel = disc({ name: w('tryit_part_wheel_big'), diameter: v['diameter'] ?? 100 });
      wheel.notes.push(w(kind === 'bearing' ? 'tryit_note_bearing' : 'tryit_note_bushing'));
      const plate = (k: number) =>
        strip({
          name: w('tryit_part_side_plate', { n: String(k) }),
          length: 80,
          width: 20,
          holes: 1
        });
      return {
        parts: [wheel, plate(1), plate(2)],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'drinking-straw', qty: 1 }
        ]
      };
    }
    case 'thrust-washer': {
      const washer = disc({ name: w('tryit_part_washer'), diameter: 24 });
      washer.notes.push(w('tryit_note_washer'));
      return {
        parts: [
          disc({ name: w('tryit_part_turntable'), diameter: 120 }),
          disc({ name: w('tryit_part_base'), diameter: 120 }),
          washer
        ],
        needs: [{ part: 'wooden-skewer', qty: 1 }]
      };
    }
    case 'collar': {
      const collarDisc = (k: number) =>
        disc({ name: w('tryit_part_collar', { n: String(k) }), diameter: 20 });
      const first = collarDisc(1);
      first.notes.push(w('tryit_note_collar'));
      return {
        parts: [disc({ name: w('tryit_part_wheel_big'), diameter: 60 }), first, collarDisc(2)],
        needs: [
          { part: 'wooden-skewer', qty: 1 },
          { part: 'glue-stick', qty: 1 }
        ]
      };
    }
    case 'key': {
      const drum = disc({ name: w('tryit_part_drum'), diameter: 40 });
      drum.notes.push(w('tryit_note_key'));
      return {
        parts: [drum],
        needs: [
          { part: 'wooden-skewer', qty: 2 },
          { part: 'string', qty: 1 },
          { part: 'paper-cup', qty: 1 }
        ]
      };
    }
    case 'thread': {
      const scale = strip({ name: w('tryit_part_scale'), length: 100, width: 15 });
      scale.notes.push(w('tryit_note_thread', { n: String(v['pitch'] ?? 1) }));
      return {
        parts: [scale, disc({ name: w('tryit_part_nut'), diameter: 30 })],
        needs: [
          { part: 'pipe-cleaner', qty: 1 },
          { part: 'wooden-skewer', qty: 1 }
        ]
      };
    }
    case 'geneva': {
      const slots = v['slots'] ?? 4;
      const arm = v['arm'] ?? 20;
      const f = frameAt('geneva', v, 0);
      const wheel = f.shapes.find((s) => s.type === 'slotted');
      const centre = f.shapes.find((s) => s.id === 'wheel-centre');
      const radius = wheel?.type === 'slotted' ? wheel.r : arm;
      const between = centre?.type === 'joint' ? centre.x : arm * 1.4;
      // The peg reaches this far into the wheel when it is deepest in a slot.
      const depth = Math.min(radius - 6, radius - (between - arm) + 3);
      const driver = disc({ name: w('tryit_part_driver'), diameter: 2 * arm + 16, offsets: [arm] });
      driver.notes.push(w('tryit_note_axles', { n: n(between) }));
      return {
        parts: [slottedWheel(w('tryit_part_wheel'), radius, slots, depth), driver],
        needs: [
          { part: 'wooden-skewer', qty: 2 },
          { part: 'split-pin', qty: 1 },
          { part: 'drinking-straw', qty: 2 }
        ]
      };
    }
  }
}

/** Packs parts onto as few A4 sheets as they fit, biggest first. */
export function packSheets(
  title: (sheet: number, of: number) => string,
  parts: Part[]
): SheetDefinition[] {
  const groups: Part[][] = [];
  for (const part of [...parts].sort((a, b) => b.height - a.height)) {
    const fits = groups.find((g) => {
      try {
        layout([...g, part]);
        return true;
      } catch {
        return false;
      }
    });
    if (fits) fits.push(part);
    else {
      layout([part]); // throws with the reason when the part is too big for any sheet
      groups.push([part]);
    }
  }
  return groups.map((g, i) => defineSheet({ title: title(i + 1, groups.length), parts: g }));
}

/** The page's address for a machine with these values. */
export function printLink(base: string, kind: Kind, v: Record<string, number>): string {
  const q = new URLSearchParams({ kind });
  for (const p of KIND_DEFS[kind].params) q.set(p.id, String(v[p.id] ?? p.min));
  return `${base}?${q.toString()}`;
}

/** Reads the page's address: a known kind, and every number inside its kind's widest range. */
export function readPrintQuery(
  search: string
): { kind: Kind; values: Record<string, number> } | null {
  const q = new URLSearchParams(search);
  const kind = q.get('kind') as Kind;
  if (!KINDS.includes(kind)) return null;
  const values: Record<string, number> = {};
  for (const p of KIND_DEFS[kind].params) {
    const raw = q.get(p.id);
    const v = Number(raw);
    if (raw === null || raw === '' || !Number.isFinite(v) || v < p.min || v > p.max) return null;
    if (Math.abs(v / p.step - Math.round(v / p.step)) > 1e-9) return null;
    values[p.id] = v;
  }
  return { kind, values };
}

/**
 * The template generator's measurement sentences from the site's words, written with
 * placeholders ("{name}: {length} mm long…") when the page was built.
 */
export function sayFrom(words: Record<string, string>): Say {
  return (f: Fact, name: string) => {
    const { kind, ...rest } = f;
    let text = words[`template_fact_${kind}`] ?? '';
    for (const [k, v] of Object.entries({ name, ...rest }))
      text = text.replace(`{${k}}`, String(v));
    return text;
  };
}
