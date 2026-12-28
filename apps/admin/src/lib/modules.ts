// Configuration → Modules (docs/specs/modules.md MOD-5 to MOD-9): words for the Modules screens.
// The database decides and checks everything (migrations 0178, 0179); this only explains it.

import { MODULES, ORG_KINDS, type OrgKind } from '../../../../packages/modules/src/modules';

export { MODULES, ORG_KINDS };
export type { OrgKind };

export const KIND_LABELS: Record<OrgKind, string> = {
  school: 'Schools',
  club: 'Clubs',
  family: 'Families',
  foundation: 'Foundations',
  organiser: 'Event organisers',
  none: 'No organisation'
};

export const GROUP_LABELS: Record<string, string> = {
  learning: 'Learning',
  teaching: 'Teaching',
  ai: 'AI',
  together: 'Working together',
  competitions: 'Competitions and events',
  families: 'Families',
  parts: 'Parts and kits',
  foundations: 'Foundations',
  reports: 'Reports'
};

/** What each module is, for the screens (spec §4). */
export const MODULE_LABELS: Record<string, string> = {
  lessons: 'Lessons and library, templates and answer sheets',
  junior: 'Junior (picture blocks, missions, stories)',
  libraries: 'Machines and Electronics libraries',
  voice: 'Voice: Read to me player (recordings and the phone’s voice)',
  guides: 'Guides: Help, How do I…? and the first-time tour inside the tools',
  editor: 'Block editor, micro:bit flashing, simulator and robot worlds',
  python: 'Python pathway',
  electronics_lab: 'Electronics lab',
  seasons: 'Seasons',
  accounts: 'Classes, progress and badges (accounts)',
  certificates: 'Certificates',
  submissions: 'Submissions',
  formal_assessment: 'Formal assessment (markbook, SA-SAMS, moderation)',
  teacher_courses: 'Teacher courses (SACE)',
  ai_helper: 'AI helper for adults',
  ai_helper_children: 'AI helper for children (parent consent)',
  ai_moderator: 'AI first moderator in assessment',
  ai_drafting: 'AI drafting of lessons (foundations, under licence)',
  build_together: 'Build together',
  build_together_voice: 'Build together voice (teacher switch and parent consent for children)',
  community_projects: 'Community project library',
  live_sessions: 'Live help sessions',
  competitions: 'Competitions and events (the master switch)',
  community_competitions: 'Community competitions',
  official_competitions: 'Official Robots For All competitions',
  open_designs: 'Open designs library (free use only, never sold)',
  nuggets: 'Nuggets (short challenges in the tools)',
  nuggets_builder: 'Nugget builder (teachers make Nuggets for their class)',
  nuggets_wall: 'Wall of fame (class and club boards for Nuggets)',
  simulator_challenges: 'Simulator challenges',
  real_robot_events: 'Real-robot events',
  match_play: 'Match play',
  remote_builds: 'Remote build challenges',
  hosted_events: 'Hosted events (event builder)',
  guest_teams: 'Guest teams',
  sponsors: 'Sponsors',
  prizes: 'Prizes',
  event_checkin_qr: 'Events: QR check-in',
  event_tickets: 'Events: tickets',
  event_door_sales: 'Events: door sales',
  event_booking_fee: 'Events: booking fee',
  event_services_pricing: 'Events: priced event services',
  event_programme: 'Events: programme',
  event_stream: 'Events: stream link',
  event_follow: 'Events: follow remotely',
  event_my_event: 'Events: My event for learners',
  event_exhibition: 'Events: exhibition',
  event_medal_bands: 'Events: medal bands',
  event_project_rubric: 'Events: project judging rubric',
  event_document_checklist: 'Events: document checklist',
  event_next_round: 'Events: next round',
  event_table_plan: 'Events: table plan',
  event_hall_rule: 'Events: judging-hall rule',
  event_voice: 'Events: voice announcements',
  event_shifts: 'Events: volunteer shifts',
  event_feedback: 'Events: feedback survey',
  event_impact: 'Events: post-event impact report',
  event_hackathon: 'Events: hackathon',
  event_merch: 'Events: merchandise',
  event_donations: 'Events: donations',
  event_sponsor_packages: 'Events: sponsor packages',
  parent_engagement: 'Parent engagement: weekly question, Try at home',
  parent_whatsapp: 'Parent channel: WhatsApp',
  parent_sms: 'Parent channel: SMS',
  parent_email: 'Parent channel: email',
  newsletter: 'Newsletter',
  price_list: 'Price list',
  where_to_buy: 'Where to buy',
  class_kits: 'Class kits',
  inventory: 'Inventory (kits, parts, consumables)',
  kit_store: 'Kit store and sponsor a kit',
  foundations: 'Foundation workspace, own lessons, programmes',
  impact_reports: 'Impact reports for the organisation',
  monthly_reports: 'Monthly performance reports',
  paper_use: 'Paper use',
  ai_lab: 'AI Lab: train it, robots that learn, understand AI',
  ai_lab_sound: 'AI Lab sound trainer (legal switch)',
  ai_lab_camera: 'AI Lab camera trainer (legal switch)'
};

export const moduleLabel = (id: string): string => MODULE_LABELS[id] ?? id;

/** Why a module is off, in words (the database's module_stopped_by). */
export function stoppedByWords(why: string | null): string {
  if (why === null) return 'On';
  if (why === 'legal') return 'Off: its legal switch is off';
  if (why === 'platform') return 'Off: platform switch';
  if (why === 'organisation') return 'Off: this organisation’s setting';
  if (why === 'kind') return 'Off: the default for this kind of organisation';
  if (why === 'licence') return 'Off: the foundation’s licence doesn’t include it';
  if (why.startsWith('needs:')) return `Off: needs ${moduleLabel(why.slice(6))}`;
  return 'Off: not a module';
}

export const STATES = ['on', 'off', 'default'] as const;
export type State = (typeof STATES)[number];
export const isState = (v: unknown): v is State =>
  typeof v === 'string' && (STATES as readonly string[]).includes(v);
export const isKind = (v: unknown): v is OrgKind =>
  typeof v === 'string' && (ORG_KINDS as readonly string[]).includes(v);

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** The organisation ids in pasted text (one per line, commas or spaces), each once. */
export function parseOrgIds(text: string): string[] {
  return [...new Set((text.match(UUID) ?? []).map((s) => s.toLowerCase()))];
}

/**
 * A change needs a second confirm (MOD-28) when it switches the module off for anyone who has it
 * now, or for more than one organisation.
 */
export function needsSecondConfirm(rows: { on_before: boolean; on_after: boolean }[]): boolean {
  return rows.some((r) => r.on_before && !r.on_after) || rows.filter((r) => !r.on_after).length > 1;
}

/** Modules a package can hold (MOD-18, §6): add-ons outside CPT-8's organiser switches. */
// Open designs OD-5: a never-sold module is never offered for a package (the database refuses it too).
export const PACKAGEABLE = MODULES.filter(
  (m) => m.kind === 'addon' && !m.organiserDefaults && !m.neverSold
);

/** A package id: lower case, starting with a letter (migration 0185). */
export const isPackageId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z][a-z0-9-]{1,39}$/.test(v);

/** A package's place on the ladder (outcome packages §3, migration 0461). */
export const PACKAGE_ROLES = ['tier', 'addon', 'package'] as const;
export type PackageRole = (typeof PACKAGE_ROLES)[number];
export const ROLE_LABELS: Record<PackageRole, string> = {
  tier: 'Tier',
  addon: 'Add-on',
  package: 'Package'
};
export const isPackageRole = (v: unknown): v is PackageRole =>
  typeof v === 'string' && (PACKAGE_ROLES as readonly string[]).includes(v);

/** Services a package comes with: people's work, not modules (migration 0461's list). */
export const SERVICE_LABELS: Record<string, string> = {
  help_pages: 'Help pages and guides',
  email_support: 'Email support',
  event_set_up: 'Event set-up help',
  training_days: 'Teacher training days (partners)',
  talks: 'Talks (partners)',
  foundation_set_up: 'Foundation set-up',
  kit_fulfilment: 'Kit fulfilment',
  live_help: 'Live help sessions'
};
export const SERVICES = Object.keys(SERVICE_LABELS);
export const serviceLabel = (id: string): string => SERVICE_LABELS[id] ?? id;

/** An outcome package id (migration 0461): op- and a number. */
export const isOutcomeId = (v: unknown): v is string =>
  typeof v === 'string' && /^op-[0-9]{1,2}$/.test(v);

/** Modules with a usage count in the module report (migration 0186's module_measured). */
export const MEASURED = [
  'ai_helper',
  'build_together',
  'build_together_voice',
  'submissions',
  'community_projects',
  'competitions',
  'certificates',
  'parent_engagement'
] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The module report's period from the page's query (MOD-20): `from` and `to` as dates, at most a
 * year; the last 30 days when not given.
 */
export function reportPeriod(
  params: URLSearchParams,
  today = new Date()
): { from: string; to: string; problem: string | null } {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const to = params.get('to') ?? iso(today);
  const from = params.get('from') ?? iso(new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 864e5));
  if (!DAY.test(from) || !DAY.test(to) || Number.isNaN(Date.parse(from + 'T00:00:00Z')))
    return { from, to, problem: 'Give the dates as YYYY-MM-DD.' };
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5;
  if (Number.isNaN(days) || days < 0 || days > 366)
    return { from, to, problem: 'Choose a period of at most a year, the start before the end.' };
  return { from, to, problem: null };
}

export interface ModuleReportRow {
  organisation_id: string;
  organisation: string;
  kind: string;
  package: string | null;
  addons_on: string[];
  usage: Record<string, number | null>;
}

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/**
 * The module report as CSV: one row per organisation, its package, its add-on modules on, and a
 * column per measured module. A count under the minimum group size is "fewer than N", never a
 * number; no row means no use.
 */
export function moduleReportCsv(rows: readonly ModuleReportRow[], min: number): string {
  const head = ['organisation', 'id', 'kind', 'package', 'add-on modules on', ...MEASURED];
  const lines = rows.map((r) => [
    r.organisation,
    r.organisation_id,
    r.kind,
    r.package ?? '',
    r.addons_on.join(' '),
    ...MEASURED.map((m) => {
      if (!(m in r.usage)) return '0';
      const n = r.usage[m];
      return n === null || n === undefined ? `fewer than ${min}` : String(n);
    })
  ]);
  return [head, ...lines].map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
}
