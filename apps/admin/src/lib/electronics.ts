// Content → Electronics (docs/specs/electronics.md EL-15): topics are reviewed like Machines topics,
// and maps like badges (a JSON file), each with its own checklist that includes electrical safety.
// Only the status lines change; neither has a build test. Approving publishes it.
import { onlyBadgeStatusChanged, withBadgeStatus } from './badges';
import type { ContentKind, Decision, Item, StatusChange } from './kinds';
import { onlyStatusChanged, withStatus } from './lessons';
import { MACHINE, summariseMachine, type MachineSummary } from './machines';

/** Battery only, low voltage (CLAUDE.md §8): the item every Electronics checklist has. */
const ELECTRICAL_SAFETY = {
  key: 'electrical_safety',
  label: 'Electrical safety: battery only, 3–6 V, no coin or button cells, no mains'
};

/** What a reviewer checks for an Electronics topic (the database requires every tick). */
export const ELECTRONICS_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'explains_right',
    label: 'How it works is correct, and the card says the same thing in at most 40 words'
  },
  ELECTRICAL_SAFETY,
  {
    key: 'stand_ins',
    label: 'Stand-ins are free or cheap, really work, and the real part is named correctly'
  },
  {
    key: 'picture_no_words',
    label:
      'The picture shows the part clearly, has no words (only markings printed on the part), and its alt text describes it'
  },
  { key: 'age_language', label: 'Right for the grades; plain words' },
  { key: 'caps', label: 'CAPS links look right ("to confirm" ones confirmed or removed)' },
  {
    key: 'prices',
    label: 'Prices and boards (where there are any) are rough, dated 2026, and checked in two shops'
  },
  {
    key: 'history',
    label:
      'History fact checked: true, brief (at most 25 words) and right for the age, with the year'
  },
  { key: 'ai_read', label: 'I read every section (required for AI-drafted topics)' }
];

/** What a reviewer checks for an Electronics map. */
export const MAP_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'parts_right',
    label: 'Every number points at the right part, and the list says what that part does here'
  },
  { key: 'all_families', label: 'All five families are shown, each with the right colour' },
  ELECTRICAL_SAFETY,
  {
    key: 'picture_no_words',
    label: 'The picture has no words, and its alt text describes the whole robot'
  },
  {
    key: 'list_alone',
    label: 'The numbered list makes sense on its own (keyboard and screen reader)'
  },
  {
    key: 'history',
    label:
      'History fact checked: true, brief (at most 25 words) and right for the age, with the year'
  },
  { key: 'ai_read', label: 'I read every part (required for AI-drafted maps)' }
];

/** Approving publishes; asking for changes or unpublishing goes back to draft. */
const after = (decision: Decision, name: string | null): StatusChange => {
  switch (decision) {
    case 'sent_for_review':
      return { status: 'in_review' };
    case 'approved':
      return { reviewedBy: name, status: 'published' };
    case 'build_tested':
      return {};
    case 'changes_requested':
    case 'unpublished':
      return { status: 'draft', reviewedBy: null };
  }
};

export type ElectronicsSummary = MachineSummary;

export const electronicsPath = (id: string) => `content/electronics/${id}/index.md`;

export const ELECTRONICS: ContentKind<ElectronicsSummary> = {
  ...MACHINE,
  type: 'electronics',
  path: electronicsPath,
  // The maps live in their own folder and are their own kind.
  list: { folder: 'content/electronics', entries: 'dirs', skip: ['maps'] },
  summarise: summariseMachine,
  withStatus: (text, change) =>
    withStatus(text, {
      ...(change.status !== undefined ? { status: change.status } : {}),
      ...(change.reviewedBy !== undefined ? { reviewedBy: change.reviewedBy } : {})
    }),
  onlyStatusChanged,
  after: (_t, decision, name) => after(decision, name),
  checklist: ELECTRONICS_CHECKLIST
};

export interface MapSummary extends Item {
  parts: number;
  placeholders: number;
  aiGenerated: boolean;
}

export function summariseMap(id: string, text: string): MapSummary {
  const spec = JSON.parse(text) as Record<string, unknown>;
  const status = spec['status'];
  const reviewed = spec['reviewed_by'];
  const hotspots = Array.isArray(spec['hotspots'])
    ? (spec['hotspots'] as { topic?: unknown }[])
    : [];
  return {
    id,
    title: typeof spec['title'] === 'string' ? spec['title'] : id,
    status: status === 'in_review' || status === 'published' ? status : 'draft',
    reviewedBy: typeof reviewed === 'string' && reviewed.trim() ? reviewed : null,
    // "n/a": no build test, so the review screen never offers one.
    buildTestedBy: 'n/a',
    parts: hotspots.length,
    placeholders: hotspots.filter((h) => h.topic === null).length,
    aiGenerated: spec['ai_generated'] === true
  };
}

export const mapPath = (id: string) => `content/electronics/maps/${id}/map.json`;

export const ELECTRONICS_MAP: ContentKind<MapSummary> = {
  type: 'electronics_map',
  noun: 'map',
  path: mapPath,
  list: { folder: 'content/electronics/maps', entries: 'dirs' },
  summarise: summariseMap,
  withStatus: withBadgeStatus,
  onlyStatusChanged: onlyBadgeStatusChanged,
  after: (_m, decision, name) => after(decision, name),
  checklist: MAP_CHECKLIST
};
