// Content → Controllers (electronics lab EL-j2e, ADR-0030): controller profiles
// (content/controllers/<id>.json), reviewed and published like lab circuits. A decision changes only
// the file's "status" and "reviewed_by" lines (ADR-0012 condition 2); a profile has no build test
// here (each board is tried with real hardware through the test plan).
import { onlyCircuitStatusChanged, withCircuitStatus } from './circuits';
import type { ContentKind, Item } from './kinds';

export interface ControllerSummary extends Item {
  part: string;
  volts: number;
  pins: number;
  /** "GPIO0 (strapping), GPIO6 (flash)" */
  avoid: string;
  /** The on-screen pins, as "P0 → GPIO25, …"; empty when it can't run on screen. */
  screen: string;
  /** "raw-repl-serial; set up from: computer, phone" */
  flash: string;
}

export function summariseController(id: string, text: string): ControllerSummary {
  const spec = JSON.parse(text) as Record<string, unknown>;
  const status = spec['status'];
  const reviewed = spec['reviewed_by'];
  const pins = Array.isArray(spec['pins']) ? spec['pins'] : [];
  const avoid = (Array.isArray(spec['avoid']) ? spec['avoid'] : []) as {
    pin?: unknown;
    reason?: unknown;
  }[];
  const sim = (spec['sim'] ?? null) as { pins?: Record<string, unknown> } | null;
  const flash = (spec['flash'] ?? {}) as { route?: unknown; setup?: unknown };
  const setup = Array.isArray(flash.setup) ? flash.setup.map(String) : [];
  return {
    id,
    title: id,
    status: status === 'in_review' || status === 'published' ? status : 'draft',
    reviewedBy: typeof reviewed === 'string' && reviewed.trim() ? reviewed : null,
    // No build test: "n/a" keeps that decision off the page.
    buildTestedBy: 'n/a',
    part: String(spec['part'] ?? ''),
    volts: Number(spec['logic_volts'] ?? 0),
    pins: pins.length,
    avoid: avoid.map((a) => `${String(a.pin)} (${String(a.reason)})`).join(', '),
    screen: Object.entries(sim?.pins ?? {})
      .map(([p, to]) => `${p} → ${String(to)}`)
      .join(', '),
    flash: `${String(flash.route ?? '')}${setup.length ? `; set up from: ${setup.join(', ')}` : ''}`
  };
}

export const CONTROLLER_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'pins_right',
    label: "Every pin's name and abilities match the board's datasheet and its printed markings"
  },
  {
    key: 'avoid_right',
    label:
      'The pins to avoid (display, buttons, flash, serial, strapping, input only) are all listed with the right reason'
  },
  {
    key: 'volts_safe',
    label:
      'Logic and supply voltages match the board; battery only, at most 6 V, never mains or coin cells'
  },
  {
    key: 'flash_steps',
    label:
      'The flashing route and the one-time set-up steps work on a real board (test plan B350, B353)'
  },
  {
    key: 'part_price',
    label: 'The catalogue part it names is this board, with a current, dated rand range'
  }
];

export const CONTROLLER: ContentKind<ControllerSummary> = {
  type: 'controller',
  noun: 'controller profile',
  path: (id) => `content/controllers/${id}.json`,
  list: { folder: 'content/controllers', entries: 'json-files' },
  summarise: summariseController,
  withStatus: withCircuitStatus,
  onlyStatusChanged: onlyCircuitStatusChanged,
  after: (_c, decision, name) => {
    switch (decision) {
      case 'sent_for_review':
        return { status: 'in_review' };
      case 'approved':
        return { reviewedBy: name, status: 'published' };
      case 'changes_requested':
      case 'unpublished':
        return { status: 'draft', reviewedBy: null };
      case 'build_tested':
        return {};
    }
  },
  checklist: CONTROLLER_CHECKLIST
};
