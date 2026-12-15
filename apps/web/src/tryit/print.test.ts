import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../../../content/i18n/en.json';
import { type TryItFile, valuesOf } from '../../../../packages/sim/src/tryit';
import { measurements, renderSheet } from '../../../../packages/templates/src/index';
import {
  machineParts,
  packSheets,
  PRINT_PARTS,
  printLink,
  readPrintQuery,
  sayFrom,
  type Words
} from './print';

const words = en as Record<string, string>;
const w: Words = (key, vars = {}) => {
  let text = words[key];
  if (text === undefined) throw new Error(`no words for ${key}`);
  for (const [k, v] of Object.entries(vars)) text = text.replace(`{${k}}`, v);
  return text;
};
const title = (n: number, of: number) => `Machine ${n}/${of}`;

describe('the parts of each kind', () => {
  it('rack and pinion, worm and planetary gears print what card can make (TI-d1)', () => {
    expect(machineParts('rack', { rpm: 30, teeth: 12 }, w).parts.map((p) => p.name)).toEqual([
      'Pinion (12 teeth)',
      'Rack'
    ]);
    const worm = machineParts('worm', { rpm: 60, starts: 2, teeth: 20 }, w);
    expect(worm.parts.map((p) => p.name)).toEqual(['Worm wheel (20 teeth)']);
    expect(worm.parts[0]?.notes[0]).toContain('(2)');
    expect(worm.needs).toContainEqual({ part: 'rubber-band', qty: 2 });
    const planets = machineParts('planetary', { rpm: 60, sun: 12, planet: 12 }, w);
    expect(planets.parts.map((p) => p.name)).toEqual([
      'Sun gear (12 teeth)',
      'Planet gear 1 (12 teeth)',
      'Planet gear 2 (12 teeth)',
      'Planet gear 3 (12 teeth)',
      'Carrier arm (make three)'
    ]);
    // A 36-tooth ring at 9 mm pitch is 36 × 9 / π ≈ 103.1 mm across.
    expect(planets.parts[0]?.notes[0]).toContain('103.1 mm');
  });

  it('ratchet, lever, wheel and axle, scissor lift and universal joint print (TI-d2)', () => {
    expect(
      machineParts('ratchet', { rpm: 30, teeth: 12, swing: 40 }, w).parts.map((p) => p.name)
    ).toEqual(['Ratchet wheel (12 teeth)', 'Rocking arm', 'Pawl', 'Holding pawl']);
    // A short beam fits one strip; a long one is two arms glued end to end.
    expect(
      machineParts('lever', { rpm: 20, effort: 60, load: 40, weight: 400 }, w).parts.map(
        (p) => p.name
      )
    ).toEqual(['Beam (pivot in the middle hole)']);
    expect(
      machineParts('lever', { rpm: 20, effort: 150, load: 100, weight: 400 }, w).parts.map(
        (p) => p.name
      )
    ).toEqual(['Effort arm', 'Load arm']);
    const winch = machineParts('wheel-axle', { rpm: 20, wheel: 100, axle: 20, weight: 500 }, w);
    expect(winch.parts.map((p) => p.name)).toEqual(['Wheel', 'Axle disc (make five)']);
    expect(winch.needs).toContainEqual({ part: 'string', qty: 1 });
    const lift = machineParts('scissor', { rpm: 20, stages: 2, arms: 80, crank: 10 }, w);
    expect(lift.parts).toHaveLength(4);
    expect(lift.needs).toContainEqual({ part: 'split-pin', qty: 7 });
    const joint = machineParts('u-joint', { rpm: 30, angle: 20 }, w);
    expect(joint.needs).toContainEqual({ part: 'universal-joint', qty: 1 });
    expect(joint.parts[0]?.notes[0]).toContain('20 degrees');
  });

  it('a flywheel, a spring and a damper print what card can make (TI-d3)', () => {
    const fly = machineParts('flywheel', { rpm: 60, diameter: 100, mass: 200, kick: 1 }, w);
    expect(fly.parts.map((p) => p.name)).toEqual(['Flywheel']);
    expect(fly.parts[0]?.notes[0]).toContain('200 g');
    const v = { rpm: 30, stiffness: 50, weight: 500, shake: 5 };
    expect(machineParts('spring', v, w).parts[0]?.notes).toHaveLength(1);
    const damper = machineParts('damper', { ...v, damping: 10 }, w);
    expect(damper.parts[0]?.notes).toHaveLength(2);
    expect(damper.needs).toContainEqual({ part: 'rubber-band', qty: 1 });
  });

  it('the Feel the difference parts print a stand-in for each (TI-d4)', () => {
    const names = (kind: Parameters<typeof machineParts>[0], v: Record<string, number>) =>
      machineParts(kind, v, w).parts.map((p) => p.name);
    expect(names('bearing', { rpm: 60, diameter: 100, bearing: 1 })).toEqual([
      'Wheel',
      'Side plate 1',
      'Side plate 2'
    ]);
    expect(names('thrust-washer', { rpm: 20, weight: 500, washer: 1 })).toEqual([
      'Turntable',
      'Base',
      'Thrust washer'
    ]);
    expect(names('collar', { rpm: 20, side: 200, collar: 1 })).toEqual([
      'Wheel',
      'Collar 1',
      'Collar 2'
    ]);
    expect(names('key', { rpm: 20, weight: 400, key: 1 })).toEqual(['Drum']);
    const bolt = machineParts('thread', { rpm: 30, pitch: 1.5 }, w);
    expect(bolt.parts[0]?.notes[0]).toContain('1.5 mm');
    expect(bolt.needs).toContainEqual({ part: 'pipe-cleaner', qty: 1 });
  });

  it('a gear train: its gears, a board guide with the axles meshing apart, skewers and straws', () => {
    const { parts, needs } = machineParts(
      'gear-train',
      { rpm: 30, t1: 12, t2: 36, t3: 0, t4: 0 },
      w
    );
    expect(parts.map((p) => p.name)).toEqual([
      'Gear 1 (12 teeth)',
      'Gear 2 (36 teeth)',
      'Board guide (axle holes)'
    ]);
    // Pitch 9 mm: 12 + 36 teeth mesh 9 × 48 / 2π ≈ 68.75 mm apart.
    const holes = parts[2]?.holes ?? [];
    expect((holes[1]?.x ?? 0) - (holes[0]?.x ?? 0)).toBeCloseTo(68.75, 0);
    expect(needs).toEqual([
      { part: 'wooden-skewer', qty: 2 },
      { part: 'drinking-straw', qty: 2 }
    ]);
  });

  it('a long gear train has no guide too long for the sheet: it says how far apart instead', () => {
    const { parts } = machineParts('gear-train', { rpm: 30, t1: 40, t2: 40, t3: 40, t4: 40 }, w);
    expect(parts.some((p) => p.name.startsWith('Board guide'))).toBe(false);
    expect(parts[0]?.notes[0]).toMatch(/^Put the axles 114\.6, 114\.6, 114\.6 mm apart\.$/);
  });

  it('bars have their holes exactly the slider’s length apart', () => {
    const { parts } = machineParts(
      'four-bar',
      { rpm: 20, ground: 100, crank: 40, coupler: 120, rocker: 80 },
      w
    );
    const gaps = parts.map((p) => (p.holes[1]?.x ?? 0) - (p.holes[0]?.x ?? 0));
    expect(gaps.map((g) => Math.round(g))).toEqual([100, 40, 120, 80]);
  });

  it('an eccentric cam has its axle hole off centre, and says so', () => {
    const { parts } = machineParts('cam', { rpm: 20, radius: 30, offset: 8 }, w);
    expect(parts[0]?.holes.map((h) => h.x)).toEqual([30, 38]);
    expect(parts[0]?.notes[0]).toContain('8 mm from the centre');
  });

  it('a Geneva wheel has its slots', () => {
    const { parts } = machineParts('geneva', { rpm: 20, slots: 4, arm: 30 }, w);
    const wheel = parts[0];
    expect(wheel?.name).toBe('Geneva wheel');
    // Four slots, each a notch of four corners, plus the rim between.
    expect(wheel?.outline.split('L').length).toBe(4 * (4 + 7));
  });

  it('a crossed belt says to cross it', () => {
    const open = machineParts('pulley', { rpm: 60, d1: 30, d2: 60, centres: 160, crossed: 0 }, w);
    const crossed = machineParts(
      'pulley',
      { rpm: 60, d1: 30, d2: 60, centres: 160, crossed: 1 },
      w
    );
    expect(open.parts[0]?.notes[0]).not.toContain('crossed');
    expect(crossed.parts[0]?.notes[0]).toContain('crossed over');
  });
});

describe('sheets', () => {
  it('packs the parts onto as few A4 sheets as fit, each with its own title', () => {
    const big = machineParts('gear-train', { rpm: 30, t1: 40, t2: 40, t3: 40, t4: 40 }, w);
    const sheets = packSheets(title, big.parts);
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets.map((s) => s.title)).toEqual(
      sheets.map((_, i) => `Machine ${i + 1}/${sheets.length}`)
    );
    expect(sheets.flatMap((s) => s.parts)).toHaveLength(big.parts.length);
    const small = machineParts('crank-slider', { rpm: 30, crank: 30, rod: 100 }, w);
    expect(packSheets(title, small.parts)).toHaveLength(1);
  });

  it('a cam too small for its off-centre hole can’t be cut, and says why', () => {
    expect(() =>
      packSheets(title, machineParts('cam', { rpm: 20, radius: 15, offset: 20 }, w).parts)
    ).toThrow(/falls off the disc/);
  });

  it('every machine in the topics prints as it starts', () => {
    const root = join(__dirname, '../../../../content/machines');
    for (const topic of readdirSync(root)) {
      const path = join(root, topic, 'try-it.json');
      if (!existsSync(path)) continue;
      const file = JSON.parse(readFileSync(path, 'utf8')) as TryItFile;
      for (const m of file.machines) {
        const sheets = packSheets(title, machineParts(m.kind, valuesOf(m), w).parts);
        expect(sheets.length, m.id).toBeGreaterThan(0);
        for (const s of sheets)
          expect(renderSheet(s, { checkSquare: 'x', key: 'y' })).toContain('<svg');
      }
    }
  });

  it('the measurements are in the site’s words', () => {
    const say = sayFrom({
      template_fact_strip: '{name}: {length} mm long, {width} mm wide',
      template_fact_strip_holes: '{count} holes, {inset} mm from each end, {spacing} mm apart'
    });
    const sheet = packSheets(title, [
      ...machineParts('four-bar', { rpm: 20, ground: 100, crank: 40, coupler: 120, rocker: 80 }, w)
        .parts
    ])[0];
    expect(sheet && measurements(sheet, say)).toContain('Fixed bar: 115 mm long, 15 mm wide');
  });
});

describe('the page’s address', () => {
  it('no Machines topic is called "print" (the page is /machines/print/)', () => {
    expect(existsSync(join(__dirname, '../../../../content/machines/print'))).toBe(false);
  });

  it('every part a machine needs is in the catalogue', () => {
    const catalogue = JSON.parse(
      readFileSync(join(__dirname, '../../../../content/parts/catalogue.json'), 'utf8')
    ) as { parts: { id: string }[] };
    for (const id of PRINT_PARTS) expect(catalogue.parts.map((p) => p.id)).toContain(id);
  });

  it('goes there and back', () => {
    const v = { rpm: 30, crank: 30, rod: 100 };
    const link = printLink('/machines/print/', 'crank-slider', v);
    expect(link).toBe('/machines/print/?kind=crank-slider&rpm=30&crank=30&rod=100');
    expect(readPrintQuery(link.split('?')[1] ?? '')).toEqual({ kind: 'crank-slider', values: v });
  });

  it('turns away anything outside a kind’s ranges', () => {
    expect(readPrintQuery('?kind=rocket&rpm=30')).toBeNull();
    expect(readPrintQuery('?kind=crank-slider&rpm=30&crank=30')).toBeNull();
    expect(readPrintQuery('?kind=crank-slider&rpm=30&crank=500&rod=100')).toBeNull();
    expect(readPrintQuery('?kind=crank-slider&rpm=30&crank=30.5&rod=100')).toBeNull();
  });
});
