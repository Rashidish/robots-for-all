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
  simulator_challenges: 'Simulator challenges',
  real_robot_events: 'Real-robot events',
  match_play: 'Match play',
  hosted_events: 'Hosted events (event builder)',
  guest_teams: 'Guest teams',
  sponsors: 'Sponsors',
  prizes: 'Prizes',
  parent_engagement: 'Parent engagement: weekly question, Try at home',
  parent_whatsapp: 'Parent channel: WhatsApp',
  parent_sms: 'Parent channel: SMS',
  parent_email: 'Parent channel: email',
  newsletter: 'Newsletter',
  price_list: 'Price list',
  where_to_buy: 'Where to buy',
  class_kits: 'Class kits',
  kit_store: 'Kit store and sponsor a kit',
  foundations: 'Foundation workspace, own lessons, programmes',
  impact_reports: 'Impact reports for the organisation',
  monthly_reports: 'Monthly performance reports',
  paper_use: 'Paper use'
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
export const PACKAGEABLE = MODULES.filter((m) => m.kind === 'addon' && !m.organiserDefaults);

/** A package id: lower case, starting with a letter (migration 0185). */
export const isPackageId = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z][a-z0-9-]{1,39}$/.test(v);
