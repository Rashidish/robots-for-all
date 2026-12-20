// The lab's safe part list (electronics lab §2.2, EL-8): only low-voltage parts, each with its pins,
// its settings and limits, and the Electronics topic (and catalogue part, where there is one) it
// stands for. Batteries are 1.5–6 V packs of AA cells: no coin cells, no mains, no lithium packs.

export type PartKind =
  | 'battery'
  | 'resistor'
  | 'led'
  | 'switch'
  | 'button'
  | 'buzzer'
  | 'motor'
  | 'ldr'
  | 'potentiometer'
  | 'distance'
  | 'microbit'
  | 'motor-driver';

export type LedColour = 'red' | 'yellow' | 'green' | 'blue' | 'white';

export interface PartSpec {
  /** Pin names, in the order they are placed. */
  pins: readonly string[];
  /** Electronics topic (content/electronics/<id>). */
  topic: string;
  /** Catalogue part (content/parts/catalogue.json), when the catalogue has one. */
  part: string | null;
}

export const PARTS: Record<PartKind, PartSpec> = {
  battery: { pins: ['+', '-'], topic: 'battery-pack', part: 'battery-holder-three-aa' },
  resistor: { pins: ['a', 'b'], topic: 'led', part: null },
  // An LED's long leg is the anode (+), its short leg the cathode (−).
  led: { pins: ['anode', 'cathode'], topic: 'led', part: null },
  switch: { pins: ['a', 'b'], topic: 'switch-fuse', part: null },
  button: { pins: ['a', 'b'], topic: 'button', part: null },
  buzzer: { pins: ['+', '-'], topic: 'buzzer-speaker', part: null },
  motor: { pins: ['a', 'b'], topic: 'dc-motor', part: 'hobby-motor' },
  ldr: { pins: ['a', 'b'], topic: 'light-sensor', part: null },
  // Ends a and b, wiper w in the middle.
  potentiometer: { pins: ['a', 'w', 'b'], topic: 'touch-force-sensor', part: null },
  // A 3 V analogue distance sensor module: the nearer something is, the higher the volts on OUT
  // (as an infrared distance sensor gives; an ultrasonic one times an echo instead, EL-28).
  distance: { pins: ['VCC', 'GND', 'OUT'], topic: 'distance-sensor', part: null },
  microbit: { pins: ['3V', 'GND', 'P0', 'P1', 'P2'], topic: 'microcontroller', part: 'microbit' },
  // One block, as on the real robot (L9110S-style): logic inputs, its own motor supply, outputs.
  'motor-driver': {
    pins: ['IN1', 'IN2', 'VM', 'GND', 'OUT1', 'OUT2'],
    topic: 'motor-driver',
    part: 'motor-driver'
  }
};

/** The engine never goes above this (EL-8). */
export const MAX_VOLTS = 6;
/** Battery packs: 1 to 4 AA cells. */
export const CELL_VOLTS = 1.5;
/** Internal resistance of one AA cell, in ohms. */
export const CELL_OHMS = 0.3;

/** LED forward voltage by colour (typical 5 mm LEDs), and the most current before it burns out. */
export const LED_VOLTS: Record<LedColour, number> = {
  red: 1.8,
  yellow: 2.0,
  green: 2.1,
  blue: 3.0,
  white: 3.0
};
/** An LED glows fully at 20 mA; above 30 mA it burns out. */
export const LED_FULL_AMPS = 0.02;
export const LED_MAX_AMPS = 0.03;
/** Resistance of a lit LED above its forward voltage (a simple straight-line model). */
export const LED_ON_OHMS = 15;

/** A small hobby motor (the robot's): winding resistance, and the volts it needs to start and to run fully. */
export const MOTOR = { ohms: 5, startVolts: 1, fullVolts: 3 } as const;
/** A piezo buzzer module: what it draws and the volts it needs to sound. */
export const BUZZER = { ohms: 150, minVolts: 2 } as const;
/** A light-dependent resistor: about 100 kΩ in the dark and 1 kΩ in bright light. */
export const LDR = { darkOhms: 100_000, brightOhms: 1_000 } as const;

/**
 * The distance sensor: what it draws, the supply it needs, its output resistance, and OUT as a
 * share of its supply from far away (nothing within 80 cm) to right up close.
 */
export const DISTANCE = {
  ohms: 300,
  minVolts: 2.5,
  outOhms: 1_000,
  farShare: 0.1,
  nearShare: 0.9,
  maxCm: 80
} as const;

/** The micro:bit: 3 V supply and pins (with their small output resistance), and safe pin current. */
export const MICROBIT = {
  volts: 3,
  supplyOhms: 2,
  pinOhms: 50,
  /** More than this from a pin is too much: use the motor driver (EL-7). */
  pinMaxAmps: 0.01,
  /** Above this a pin reads as high (1). */
  highVolts: 1.5
} as const;

/** The motor driver's output resistance, and the input volts that count as high. */
export const DRIVER = { outOhms: 1, highVolts: 1.5 } as const;

/** More than this from a battery means a short circuit: the pack gets hot. */
export const SHORT_AMPS = 1;
