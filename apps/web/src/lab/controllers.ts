// Controller profiles (ADR-0030, electronics lab EL-33 to EL-36): content/controllers/<id>.json,
// checked when the site is built like robot worlds and starting circuits. A profile is facts only:
// the pins as printed on the board with their MicroPython numbers and abilities, the pins to avoid
// and why, how programs and firmware get onto the board, and which board pins the on-screen
// micro:bit's P0, P1 and P2 stand for. Its name is a word key in content/i18n.
import en from '../../../../content/i18n/en.json';
import catalogue from '../../../../content/parts/catalogue.json';
import { PROFILES } from './profiles';

const files = import.meta.glob<unknown>('../../../../content/controllers/*.json', {
  eager: true,
  import: 'default'
});

export const ABILITIES = ['digital_in', 'digital_out', 'pwm', 'analog_in', 'i2c', 'touch'] as const;
export type Ability = (typeof ABILITIES)[number];
/** Why a pin is left alone (its words come with the lab's pin picker, EL-j2b). */
export const AVOID_REASONS = [
  'display',
  'button',
  'internal',
  'strapping',
  'serial',
  'flash',
  'input_only'
] as const;
/** Reasons that warn rather than forbid. */
export const CAUTIONS: readonly string[] = ['strapping', 'input_only'];
export const FLASH_ROUTES = ['hex-webusb', 'raw-repl-serial'] as const;
/**
 * How MicroPython gets onto a new board once (owner, 2026-12-15): `uf2-drive` (a Pico dragged onto
 * the drive it shows with BOOTSEL held), `computer` (the steps from a computer) and `phone` (from
 * this phone with esptool-js, loaded only when chosen). An ESP32 offers both `computer` and `phone`.
 */
export const SETUP_ROUTES = ['uf2-drive', 'computer', 'phone'] as const;
/** The lab's on-screen micro:bit pins that stand for the board's pins (ADR-0030 point 3). */
export const SIM_PINS = ['P0', 'P1', 'P2'] as const;
/** Battery-only, low voltage (CLAUDE.md §8): no profile is powered above the lab's 6 V. */
export const MAX_VOLTS = 6;

const STATUSES = ['draft', 'in_review', 'published'];
const FIELDS = [
  'id',
  'status',
  'reviewed_by',
  'name',
  'part',
  'logic_volts',
  'max_supply_volts',
  'pins',
  'avoid',
  'flash',
  'sim'
];

export interface ControllerPin {
  name: string;
  number: number;
  abilities: Ability[];
}

export interface ControllerProfile {
  id: string;
  status: 'draft' | 'in_review' | 'published';
  reviewed_by: string | null;
  name: string;
  part: string;
  logic_volts: number;
  max_supply_volts: number;
  pins: ControllerPin[];
  avoid: { pin: string; reason: (typeof AVOID_REASONS)[number] }[];
  flash: {
    route: (typeof FLASH_ROUTES)[number];
    firmware: { file: string; version: string; sha256: string } | null;
    setup: (typeof SETUP_ROUTES)[number][];
  };
  sim: { pins: Record<(typeof SIM_PINS)[number], string> } | null;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const words = en as Record<string, string>;
// Worked out on first use, so the lab's board (pins.ts, in the browser) doesn't carry the catalogue.
let partIds: Set<string> | undefined;
const isPart = (id: string) =>
  (partIds ??= new Set((catalogue as { parts: { id: string }[] }).parts.map((p) => p.id))).has(id);

/** Every problem in a controller profile, as "<path>: <message>". */
export function controllerProblems(file: string, spec: unknown): string[] {
  if (!isObject(spec)) return ['$: must be an object'];
  const s = spec;
  const out: string[] = [];
  for (const k of Object.keys(s)) if (!FIELDS.includes(k)) out.push(`$.${k}: is not a field`);
  if (`${String(s['id'])}.json` !== file) out.push('$.id: must match the file name');
  if (!STATUSES.includes(String(s['status'])))
    out.push('$.status: is required (draft, in_review or published)');
  const by = s['reviewed_by'];
  if (by !== null && (typeof by !== 'string' || !by.trim()))
    out.push("$.reviewed_by: is required (null, or the reviewer's name)");
  else if (s['status'] === 'published' && by === null)
    out.push('$.reviewed_by: a published profile names its reviewer');
  if (typeof s['name'] !== 'string' || !(s['name'] in words))
    out.push('$.name: must be a word key in content/i18n/en.json');
  if (typeof s['part'] !== 'string' || !isPart(s['part']))
    out.push('$.part: must be a part in content/parts/catalogue.json');
  if (s['logic_volts'] !== 3.3) out.push('$.logic_volts: must be 3.3');
  const supply = s['max_supply_volts'];
  if (typeof supply !== 'number' || supply <= 0 || supply > MAX_VOLTS)
    out.push(`$.max_supply_volts: must be more than 0 and at most ${MAX_VOLTS} (batteries only)`);

  const names = new Set<string>();
  const pins = s['pins'];
  if (!Array.isArray(pins) || pins.length === 0) out.push('$.pins: must list the board’s pins');
  else
    pins.forEach((p: unknown, i) => {
      const at = `$.pins[${i}]`;
      if (!isObject(p)) return void out.push(`${at}: must be an object`);
      for (const k of Object.keys(p))
        if (!['name', 'number', 'abilities'].includes(k)) out.push(`${at}.${k}: is not a field`);
      const name = p['name'];
      if (typeof name !== 'string' || !/^[A-Z][A-Z0-9]{0,7}$/.test(name))
        out.push(`${at}.name: as printed on the board, e.g. P0, GP15 or GPIO25`);
      else if (names.has(name)) out.push(`${at}.name: ${name} is listed twice`);
      else names.add(name);
      const n = p['number'];
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 48)
        out.push(`${at}.number: the MicroPython pin number, 0 to 48`);
      const ab = p['abilities'];
      if (
        !Array.isArray(ab) ||
        ab.length === 0 ||
        ab.some((a) => !(ABILITIES as readonly unknown[]).includes(a)) ||
        new Set(ab).size !== ab.length
      )
        out.push(`${at}.abilities: one or more of ${ABILITIES.join(', ')}`);
    });

  const avoid = s['avoid'];
  if (!Array.isArray(avoid)) out.push('$.avoid: must be a list (empty if none)');
  else
    avoid.forEach((a: unknown, i) => {
      const at = `$.avoid[${i}]`;
      if (!isObject(a) || Object.keys(a).some((k) => !['pin', 'reason'].includes(k)))
        return void out.push(`${at}: must be { pin, reason }`);
      if (typeof a['pin'] !== 'string' || !/^[A-Z][A-Z0-9]{0,7}$/.test(a['pin']))
        out.push(`${at}.pin: as printed on the board`);
      if (!(AVOID_REASONS as readonly unknown[]).includes(a['reason']))
        out.push(`${at}.reason: one of ${AVOID_REASONS.join(', ')}`);
      // Strapping and input-only pins are usable with care (a warning in the picker), so they may be
      // in pins too; a pin wired to the display, a button, the flash chip or the serial line is not.
      if (
        !CAUTIONS.includes(String(a['reason'])) &&
        typeof a['pin'] === 'string' &&
        names.has(a['pin'])
      )
        out.push(`${at}.pin: ${a['pin']} is in pins too`);
    });

  const flash = s['flash'];
  if (!isObject(flash)) out.push('$.flash: must be { route, firmware, setup }');
  else {
    for (const k of Object.keys(flash))
      if (!['route', 'firmware', 'setup'].includes(k)) out.push(`$.flash.${k}: is not a field`);
    if (!(FLASH_ROUTES as readonly unknown[]).includes(flash['route']))
      out.push(`$.flash.route: one of ${FLASH_ROUTES.join(', ')}`);
    const fw = flash['firmware'];
    if (fw !== null) {
      if (
        !isObject(fw) ||
        typeof fw['file'] !== 'string' ||
        !/^\/firmware\/[a-z0-9.-]+\.(hex|uf2|bin)$/.test(fw['file']) ||
        typeof fw['version'] !== 'string' ||
        !/^\d+\.\d+\.\d+$/.test(fw['version']) ||
        typeof fw['sha256'] !== 'string' ||
        !/^[0-9a-f]{64}$/.test(fw['sha256'])
      )
        out.push(
          '$.flash.firmware: null, or { file: /firmware/<name>, version: x.y.z, sha256 } served from our domain'
        );
    }
    const setup = flash['setup'];
    if (
      !Array.isArray(setup) ||
      setup.some((r) => !(SETUP_ROUTES as readonly unknown[]).includes(r)) ||
      new Set(setup).size !== setup.length
    )
      out.push(`$.flash.setup: a list of ${SETUP_ROUTES.join(', ')}`);
    else if (flash['route'] === 'raw-repl-serial' && setup.length === 0)
      out.push('$.flash.setup: a board flashed over serial needs MicroPython put on it once');
  }

  const sim = s['sim'];
  if (sim !== null) {
    if (!isObject(sim) || !isObject(sim['pins']) || Object.keys(sim).length !== 1)
      out.push('$.sim: null, or { pins: { P0, P1, P2 } }');
    else {
      const map = sim['pins'];
      for (const k of Object.keys(map))
        if (!(SIM_PINS as readonly string[]).includes(k))
          out.push(`$.sim.pins.${k}: is not a field`);
      for (const k of SIM_PINS) {
        const to = map[k];
        if (typeof to !== 'string' || !names.has(to))
          out.push(`$.sim.pins.${k}: must name one of the board's pins`);
      }
      if (new Set(SIM_PINS.map((k) => map[k])).size !== SIM_PINS.length)
        out.push('$.sim.pins: each stands for a different pin');
    }
  }
  return out;
}

/** Every problem in every controller profile, for the build. */
export function controllersProblems(): string[] {
  const out = Object.entries(files).flatMap(([path, spec]) => {
    const file = path.split('/').pop() ?? path;
    return controllerProblems(file, spec).map((p) => `content/controllers/${file}: ${p}`);
  });
  if (!('microbit-v2' in controllerProfiles()))
    out.push('content/controllers: the micro:bit V2 profile (microbit-v2.json) is required');
  return out;
}

/** Every profile by id (the build has already checked them). */
export const controllerProfiles = (): Record<string, ControllerProfile> => PROFILES;
