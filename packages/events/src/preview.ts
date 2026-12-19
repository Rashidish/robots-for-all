// The preview of event day (event builder EV-56): the cart's items as the event's steps, from
// registration to certificates, with the screens each role uses (desk, judge, organiser, big
// screen), and a template made from the cart so the dry run (EV-4) can play it before the event
// opens. Settings come from reviewed templates that use the same block, so the dry run plays
// settings someone has checked; the organiser changes them on the event page.
import type { BlockRole } from './blocks';
import { LIBRARY } from './blocks';
import { SERVICE_ITEMS } from './services';
import type { Template } from './template';

/** The event's steps, in the order they happen. */
export const STEPS = ['before', 'day', 'scoring', 'results'] as const;
export type Step = (typeof STEPS)[number];

/** Who uses the screens. */
export const ROLES = ['organiser', 'desk', 'judge', 'big_screen'] as const;
export type Role = (typeof ROLES)[number];

const STEP_OF_ROLE: Record<BlockRole, Step> = {
  entry: 'before',
  event_day: 'day',
  scoring: 'scoring',
  results: 'results'
};

/** Services that are not blocks, by the step they belong to. */
const SERVICE_STEP: Record<string, Step> = {
  tickets: 'before',
  qr_check_in: 'day',
  door_sales: 'day',
  big_screen: 'day'
};

/** Which roles use each item's screens (a test checks every item has its roles). */
export const ITEM_ROLES: Record<string, readonly Role[]> = {
  qr_check_in: ['desk'],
  tickets: ['organiser'],
  door_sales: ['desk'],
  big_screen: ['big_screen'],
  registration: ['organiser'],
  simulator_entries: ['organiser', 'big_screen'],
  check_in: ['desk', 'big_screen'],
  inspection: ['desk'],
  timed_run: ['judge', 'big_screen'],
  rubric: ['judge'],
  match_play: ['judge', 'big_screen'],
  awards: ['organiser'],
  certificates: ['organiser'],
  categories: ['organiser'],
  consents: ['organiser', 'desk'],
  round_timer: ['judge', 'big_screen'],
  mission_sheet: ['judge', 'big_screen'],
  field_draw: ['judge', 'big_screen'],
  accreditation: ['desk'],
  practice: ['organiser', 'big_screen'],
  boards: ['organiser', 'big_screen'],
  qualifying: ['organiser', 'big_screen'],
  knockout_score: ['judge', 'big_screen'],
  branding: ['organiser'],
  exports: ['organiser']
};

const newest = (id: string) =>
  LIBRARY.filter((b) => b.id === id).sort((a, b) => b.version - a.version)[0];

export const stepOf = (id: string): Step => {
  const b = newest(id);
  return b ? STEP_OF_ROLE[b.role] : (SERVICE_STEP[id] ?? 'day');
};

export interface PreviewStep {
  step: Step;
  items: string[];
}

export interface Preview {
  /** The steps that have something in them, in order. */
  steps: PreviewStep[];
  /** Each role and the items whose screens it uses. */
  roles: { role: Role; items: string[] }[];
}

/** The cart's items as the event's steps and each role's screens. */
export function preview(items: readonly string[]): Preview {
  const known = new Set(SERVICE_ITEMS.map((s) => s.id));
  const list = items.filter((x) => known.has(x));
  return {
    steps: STEPS.map((step) => ({ step, items: list.filter((x) => stepOf(x) === step) })).filter(
      (s) => s.items.length > 0
    ),
    roles: ROLES.map((role) => ({
      role,
      items: list.filter((x) => (ITEM_ROLES[x] ?? []).includes(role))
    })).filter((r) => r.items.length > 0)
  };
}

/** A block's settings taken from a reviewed template, for the dry run. */
export interface Sample {
  version: number;
  settings: Record<string, unknown>;
}

/**
 * Settings for each block from the templates given (published ones first, then the newest block
 * version), so the dry run plays settings someone has checked.
 */
export function samplesFrom(templates: readonly Template[]): Record<string, Sample> {
  const out: Record<string, Sample & { published: boolean }> = {};
  for (const t of templates)
    for (const b of t.blocks) {
      const have = out[b.block];
      const published = t.status === 'published';
      if (
        !have ||
        (published && !have.published) ||
        (published === have.published && b.version > have.version)
      )
        out[b.block] = { version: b.version, settings: b.settings, published };
    }
  return Object.fromEntries(
    Object.entries(out).map(([k, v]) => [k, { version: v.version, settings: v.settings }])
  );
}

export interface PreviewTemplate {
  /** A template of the cart's blocks for dryRun(); null when there is nothing to play. */
  template: Template | null;
  /** Why there is no template: no blocks with settings, or no scoring (a talk, a workshop). */
  none: 'no_blocks' | 'no_scoring' | null;
  /** Blocks in the cart with no reviewed settings to play: set them up on the event page. */
  missing: string[];
}

/** A template of the cart's blocks, with settings from the samples, for the dry run. */
export function previewTemplate(
  items: readonly string[],
  samples: Readonly<Record<string, Sample>>
): PreviewTemplate {
  const blocks: Template['blocks'] = [];
  const missing: string[] = [];
  for (const id of items) {
    if (!newest(id)) continue;
    const s = samples[id];
    if (!s) missing.push(id);
    else blocks.push({ block: id, version: s.version, settings: s.settings, organiser: [] });
  }
  if (blocks.length === 0) return { template: null, none: 'no_blocks', missing };
  // The dry run plays scores; an event with nothing scored has nothing to play.
  if (!blocks.some((b) => newest(b.block)?.role === 'scoring'))
    return { template: null, none: 'no_scoring', missing };
  return {
    none: null,
    template: {
      id: 'my-event',
      version: 1,
      title: 'Preview',
      about: 'The cart played as an event.',
      format: null,
      status: 'draft',
      origin: 'back_office',
      reviewed_by: null,
      blocks
    },
    missing
  };
}
