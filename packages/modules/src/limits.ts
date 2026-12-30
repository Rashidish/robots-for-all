// Modules MOD-f (docs/specs/modules.md §5.7, MOD-21 to MOD-26, MOD-31): sub-switches and limits.
// A module declares them here, in the same register as the modules (MOD-1). The bounds below are
// the hard floors and ceilings in code (MOD-23): the back office sets values only inside them,
// and a safety limit can be tightened, never loosened. The value used is the tightest of every
// level (MOD-24): platform, kind of organisation, organisation, then inside it.
//
// The first version (MOD-31) holds what the platform already has, with today's values, so moving
// them in changes nothing. Where today's code can't take another value yet, the floor and ceiling
// are today's value: the limit is fixed until its service reads it (MOD-g wires the §5.8 list).
//
// Nothing here is secret (CLAUDE.md §9.12): the real values live in our database.

import type { Feature } from '../../settings/src/site';
import { MODULES, ORG_KINDS, type OrgKind } from './modules';

const MODULE_IDS: ReadonlySet<string> = new Set(MODULES.map((m) => m.id));

/** A sub-switch (MOD-21): part of a module, checked through the same levels, off with it. */
export interface SubSwitchDef {
  id: string;
  module: string;
  /** The site feature switch that is its platform switch on the site's pages. */
  feature?: Feature;
  /** Default per kind of organisation; on for every kind when left out. */
  defaults?: Partial<Record<OrgKind, boolean>>;
}

/** The five kinds of limit (MOD-22). */
export const LIMIT_KINDS = ['rate', 'quota', 'size', 'at_once', 'quality'] as const;
export type LimitKind = (typeof LIMIT_KINDS)[number];

/** What a limit is counted per (MOD-22). */
export const LIMIT_PER = ['person', 'child', 'class', 'organisation', 'platform'] as const;
export type LimitPer = (typeof LIMIT_PER)[number];

/** The levels a limit can be set at, from the top (MOD-24). */
export const LIMIT_LEVELS = ['platform', 'kind', 'organisation', 'unit'] as const;
export type LimitLevel = (typeof LIMIT_LEVELS)[number];

export interface LimitDef {
  id: string;
  module: string;
  /** The sub-switch it belongs to, if any. */
  sub?: string;
  kind: LimitKind;
  /** Unit of the value: count, cents (rand), bytes, minutes, people, volts, pixels (video height). */
  unit: 'count' | 'cents' | 'bytes' | 'seconds' | 'minutes' | 'people' | 'volts' | 'pixels';
  per: LimitPer;
  /** The period for rates and quotas. */
  window?: 'minute' | 'hour' | 'day' | 'week' | 'month' | 'term';
  /** `max`: the value is a most (lower is tighter); `min`: a least (higher is tighter). */
  direction: 'max' | 'min';
  default: number;
  /** Hard bounds in code (MOD-23). */
  floor: number;
  ceiling: number;
  /** Safety limits: the back office can tighten them past the default, never loosen (MOD-23). */
  safety?: true;
  /** The levels that may set it; a platform-wide count is set at platform level only. */
  levels: readonly LimitLevel[];
  /** Where today's value lives, for the move (MOD-31). */
  source: string;
}

const ALL_LEVELS = LIMIT_LEVELS;
const INT_MAX = 2_147_483_647;

/** Sub-switches: today's site switches inside modules (MOD-4), now in their own place. */
export const SUB_SWITCHES: readonly SubSwitchDef[] = [
  { id: 'lessons.print_course', module: 'lessons', feature: 'print_course' },
  { id: 'lessons.counting', module: 'lessons', feature: 'counting' },
  { id: 'editor.robot_world', module: 'editor', feature: 'robot_world' },
  { id: 'editor.send_to_microbit', module: 'editor', feature: 'send_to_microbit' },
  { id: 'price_list.project_kits', module: 'price_list', feature: 'project_kits' },
  { id: 'certificates.badge_wall', module: 'certificates', feature: 'badge_wall' },
  { id: 'certificates.class_wall', module: 'certificates', feature: 'class_wall' },
  { id: 'certificates.posters', module: 'certificates', feature: 'posters' },
  { id: 'libraries.read_to_me', module: 'libraries', feature: 'read_to_me' },
  { id: 'libraries.narration', module: 'libraries', feature: 'narration' },
  { id: 'inventory.consumable_alerts', module: 'inventory', feature: 'inventory_alerts' },
  { id: 'inventory.individual_stored', module: 'inventory', feature: 'inventory_stored' },
  { id: 'inventory.tools', module: 'inventory', feature: 'inventory_tools' },
  { id: 'inventory.reorder', module: 'inventory', feature: 'inventory_reorder' },
  { id: 'voice.lessons', module: 'voice', feature: 'voice_lessons' },
  { id: 'voice.home', module: 'voice', feature: 'voice_home' },
  { id: 'voice.topics', module: 'voice', feature: 'voice_topics' },
  { id: 'voice.courses', module: 'voice', feature: 'voice_courses' },
  { id: 'voice.events', module: 'voice', feature: 'voice_events' },
  { id: 'junior.stories', module: 'junior', feature: 'junior_stories' },
  { id: 'lessons.answer_sheets', module: 'lessons', feature: 'answer_sheets' },
  { id: 'lessons.caps_page', module: 'lessons', feature: 'caps_page' },
  { id: 'lessons.use_counts', module: 'lessons', feature: 'use_counts' },
  { id: 'electronics_lab.saving', module: 'electronics_lab', feature: 'lab_saving' },
  { id: 'electronics_lab.hand_in', module: 'electronics_lab', feature: 'lab_hand_in' },
  { id: 'certificates.check_page', module: 'certificates', feature: 'cert_check' },
  { id: 'guides.tour', module: 'guides', feature: 'guides_tour' },
  { id: 'guides.hints', module: 'guides', feature: 'guides_hints' },
  { id: 'guides.counts', module: 'guides', feature: 'guides_counts' },
  { id: 'accounts.access_tiers', module: 'accounts', feature: 'access_tiers' },
  { id: 'accounts.whatsapp_code', module: 'accounts', feature: 'whatsapp_code' },
  { id: 'parent_engagement.badge_sharing', module: 'parent_engagement', feature: 'badge_sharing' },
  { id: 'community_projects.remixing', module: 'community_projects', feature: 'project_remix' },
  {
    id: 'parent_engagement.weekly_question',
    module: 'parent_engagement',
    feature: 'weekly_question'
  },
  { id: 'parent_engagement.try_at_home', module: 'parent_engagement', feature: 'try_at_home' },
  { id: 'submissions.collect', module: 'submissions', feature: 'collect' },
  { id: 'teacher_courses.certificates', module: 'teacher_courses', feature: 'course_certificates' },
  { id: 'competitions.view_counts', module: 'competitions', feature: 'competition_views' },
  { id: 'formal_assessment.sa_sams', module: 'formal_assessment', feature: 'sa_sams' },
  { id: 'newsletter.child_edition', module: 'newsletter', feature: 'newsletter_child' },
  { id: 'teacher_courses.sace_points', module: 'teacher_courses', feature: 'sace_points' },
  { id: 'impact_reports.public_page', module: 'impact_reports', feature: 'impact_page' },
  { id: 'community_projects.sharing', module: 'community_projects', feature: 'project_sharing' },
  { id: 'build_together.pictures', module: 'build_together', feature: 'room_pictures' },
  { id: 'build_together.swap', module: 'build_together', feature: 'room_swap' },
  { id: 'build_together.family_circles', module: 'build_together', feature: 'family_rooms' },
  { id: 'live_sessions.hand_raise', module: 'live_sessions', feature: 'live_hand' },
  { id: 'python.write_build', module: 'python', feature: 'python_write_build' },
  { id: 'kit_store.sponsor', module: 'kit_store', feature: 'sponsor_kits' },
  { id: 'kit_store.checkout', module: 'kit_store', feature: 'store_checkout' },
  { id: 'kit_store.deliveries', module: 'kit_store', feature: 'store_deliveries' },
  { id: 'parent_engagement.parent_badges', module: 'parent_engagement', feature: 'parent_badges' },
  { id: 'junior.voices', module: 'junior', feature: 'junior_voices' },
  {
    id: 'community_projects.reactions',
    module: 'community_projects',
    feature: 'project_reactions'
  },
  { id: 'certificates.names', module: 'certificates', feature: 'cert_names' },
  { id: 'ai_helper.common_questions', module: 'ai_helper', feature: 'helper_faq' },
  { id: 'ai_helper.home_page', module: 'ai_helper', feature: 'helper_home' },
  { id: 'accounts.teacher_learners', module: 'accounts', feature: 'teacher_learners' },
  { id: 'accounts.parent_learners', module: 'accounts', feature: 'parent_learners' },
  { id: 'accounts.class_names', module: 'accounts', feature: 'class_names' },
  {
    id: 'formal_assessment.moderation',
    module: 'formal_assessment',
    feature: 'school_moderation'
  },
  { id: 'submissions.photos', module: 'submissions', feature: 'submission_photos' },
  { id: 'newsletter.email', module: 'newsletter', feature: 'newsletter_email' },
  { id: 'newsletter.whatsapp', module: 'newsletter', feature: 'newsletter_whatsapp' },
  { id: 'submissions.video', module: 'submissions', feature: 'submission_video' },
  { id: 'ai_helper.lesson_pages', module: 'ai_helper', feature: 'helper_lessons' },
  {
    id: 'community_projects.ai_publish',
    module: 'community_projects',
    feature: 'project_ai_publish'
  },
  { id: 'competitions.big_screen', module: 'competitions', feature: 'big_screen' },
  { id: 'competitions.branding', module: 'competitions', feature: 'event_branding' },
  {
    id: 'community_projects.home_featured',
    module: 'community_projects',
    feature: 'home_featured_makers'
  }
];

/** Limits that exist today (MOD-31), with today's values. */
export const LIMITS: readonly LimitDef[] = [
  {
    id: 'ai_helper.questions_per_person_day',
    module: 'ai_helper',
    kind: 'quota',
    unit: 'count',
    per: 'person',
    window: 'day',
    direction: 'max',
    default: 20,
    floor: 0,
    ceiling: 200,
    levels: ALL_LEVELS,
    source: 'helper_settings.adult_daily'
  },
  {
    id: 'ai_helper.questions_per_learner_class_day',
    module: 'ai_helper',
    kind: 'quota',
    unit: 'count',
    per: 'class',
    window: 'day',
    direction: 'max',
    default: 5,
    floor: 0,
    ceiling: 50,
    levels: ALL_LEVELS,
    source: 'helper_settings.class_daily_per_learner'
  },
  {
    id: 'ai_helper.questions_platform_month',
    module: 'ai_helper',
    kind: 'quota',
    unit: 'count',
    per: 'platform',
    window: 'month',
    direction: 'max',
    default: 20_000,
    floor: 0,
    ceiling: INT_MAX,
    levels: ['platform'],
    source: 'helper_settings.month_questions'
  },
  {
    id: 'ai_helper.rand_platform_month',
    module: 'ai_helper',
    kind: 'quota',
    unit: 'cents',
    per: 'platform',
    window: 'month',
    direction: 'max',
    default: 50_000,
    floor: 0,
    ceiling: INT_MAX,
    levels: ['platform'],
    source: 'helper_settings.month_budget_cents'
  },
  {
    // MOD-g4bt (owner, 2026-12-30): counted against the page's organisation, else the person's
    // first; personal learners and adults with no organisation count only against the platform.
    id: 'ai_helper.rand_per_organisation_month',
    module: 'ai_helper',
    kind: 'quota',
    unit: 'cents',
    per: 'organisation',
    window: 'month',
    direction: 'max',
    default: 50_000,
    floor: 0,
    ceiling: INT_MAX,
    levels: ['platform', 'kind', 'organisation'],
    source: 'helper_take (0572)'
  },
  {
    id: 'ai_helper_children.questions_per_child_day',
    module: 'ai_helper_children',
    kind: 'quota',
    unit: 'count',
    per: 'child',
    window: 'day',
    direction: 'max',
    default: 5,
    floor: 0,
    ceiling: 50,
    safety: true,
    levels: ALL_LEVELS,
    source: 'helper_settings.child_daily'
  },
  {
    // MOD-g4bk: an adult's questions in one minute (the address limit was the only one).
    id: 'ai_helper.questions_per_person_minute',
    module: 'ai_helper',
    kind: 'rate',
    unit: 'count',
    per: 'person',
    window: 'minute',
    direction: 'max',
    default: 10,
    floor: 1,
    ceiling: 60,
    levels: ['platform'],
    source: 'helper_take (0543)'
  },
  {
    // MOD-g4bl: a child's questions in one minute, the tightest of their classes (safety).
    id: 'ai_helper_children.questions_per_child_minute',
    module: 'ai_helper_children',
    kind: 'rate',
    unit: 'count',
    per: 'child',
    window: 'minute',
    direction: 'max',
    default: 10,
    floor: 1,
    ceiling: 10,
    safety: true,
    levels: ALL_LEVELS,
    source: 'helper_take (0543)'
  },
  ...(['parent_whatsapp', 'parent_sms', 'parent_email'] as const).flatMap((ch): LimitDef[] => [
    {
      id: `${ch}.messages_platform_month`,
      module: ch,
      kind: 'quota',
      unit: 'count',
      per: 'platform',
      window: 'month',
      direction: 'max',
      default: 0,
      floor: 0,
      ceiling: 10_000_000,
      levels: ['platform'],
      source: `channel_settings.month_messages (${ch.slice(7)})`
    },
    {
      id: `${ch}.rand_platform_month`,
      module: ch,
      kind: 'quota',
      unit: 'cents',
      per: 'platform',
      window: 'month',
      direction: 'max',
      default: 0,
      floor: 0,
      ceiling: 100_000_000,
      levels: ['platform'],
      source: `channel_settings.month_budget_cents (${ch.slice(7)})`
    }
  ]),
  // MOD-g4bm: a school's or club's messages in a month on each paid channel (email costs nothing).
  ...(['parent_whatsapp', 'parent_sms'] as const).map((ch): LimitDef => ({
    id: `${ch}.messages_org_month`,
    module: ch,
    kind: 'quota',
    unit: 'count',
    per: 'organisation',
    window: 'month',
    direction: 'max',
    default: 10_000_000,
    floor: 0,
    ceiling: 10_000_000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'notify_due (0189)'
  })),
  // MOD-g4bo: each channel's sending rate; past it the rest wait queued for the next run.
  ...(['parent_whatsapp', 'parent_sms', 'parent_email'] as const).map((ch): LimitDef => ({
    id: `${ch}.messages_per_minute`,
    module: ch,
    kind: 'rate',
    unit: 'count',
    per: 'platform',
    window: 'minute',
    direction: 'max',
    default: 1000,
    floor: 1,
    ceiling: 1000,
    levels: ['platform'],
    source: 'notify_due (0189)'
  })),
  {
    id: 'parent_engagement.messages_per_parent_week',
    module: 'parent_engagement',
    kind: 'quota',
    unit: 'count',
    per: 'person',
    window: 'week',
    direction: 'max',
    default: 1,
    floor: 1,
    ceiling: 2,
    levels: ['platform'],
    source: 'notify_settings.per_parent_week'
  },
  {
    id: 'kit_store.orders_per_person_day',
    module: 'kit_store',
    kind: 'quota',
    unit: 'count',
    per: 'person',
    window: 'day',
    direction: 'max',
    default: 10,
    floor: 1,
    ceiling: 10,
    levels: ['platform'],
    source: 'create_order (0129)'
  },
  {
    // MOD-g4at: per competition, not per day, so a size (a quota needs a window).
    id: 'competitions.entries_per_entrant',
    module: 'competitions',
    kind: 'size',
    unit: 'count',
    per: 'person',
    direction: 'max',
    default: 20,
    floor: 1,
    ceiling: 20,
    levels: ['platform', 'kind', 'organisation'],
    source: 'set_competition_attempts (0048)'
  },
  {
    // MOD-g4av: past it, an entry waits for the organiser's device (CP-5a); nothing is refused.
    id: 'competitions.reruns_per_hour',
    module: 'competitions',
    kind: 'rate',
    unit: 'count',
    per: 'platform',
    window: 'hour',
    direction: 'max',
    default: 10_000,
    floor: 0,
    ceiling: INT_MAX,
    levels: ['platform'],
    source: 'service_rerun_plan (0071)'
  },
  {
    // MOD-g4aw: 1 440 is what the five-minute job can take today; 20 a job at most.
    id: 'community_projects.judge_runs_day',
    module: 'community_projects',
    kind: 'quota',
    unit: 'count',
    per: 'platform',
    window: 'day',
    direction: 'max',
    default: 1440,
    floor: 0,
    ceiling: 5760,
    levels: ['platform'],
    source: 'library_judge_take (0143)'
  },
  {
    // MOD-g4au: the event builder's registration block (max_teams); a size, per event.
    id: 'competitions.teams_per_event',
    module: 'competitions',
    kind: 'size',
    unit: 'count',
    per: 'organisation',
    direction: 'max',
    default: 500,
    floor: 2,
    ceiling: 500,
    levels: ['platform', 'kind', 'organisation'],
    source: 'registration.max_teams (packages/events)'
  },
  {
    // MOD-g4ax: open now (status open, not yet closed); official events have no organisation.
    id: 'competitions.events_at_once',
    module: 'competitions',
    kind: 'at_once',
    unit: 'count',
    per: 'organisation',
    direction: 'max',
    default: 1000,
    floor: 1,
    ceiling: 1000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'set_competition_status (0047)'
  },
  {
    // MOD-g4ay: new projects a maker first shared in the last 7 days; re-shares aren't counted.
    id: 'community_projects.shares_per_week',
    module: 'community_projects',
    kind: 'quota',
    unit: 'count',
    per: 'person',
    window: 'week',
    direction: 'max',
    default: 50,
    floor: 0,
    ceiling: 50,
    levels: ['platform', 'kind', 'organisation'],
    source: 'library_share (0217)'
  },
  {
    id: 'build_together.people_per_room',
    module: 'build_together',
    kind: 'size',
    unit: 'people',
    per: 'class',
    direction: 'max',
    default: 5,
    floor: 2,
    ceiling: 5,
    levels: ALL_LEVELS,
    source: 'apps/rooms MAX_PEOPLE'
  },
  {
    id: 'build_together.learners_per_room',
    module: 'build_together',
    kind: 'size',
    unit: 'people',
    per: 'class',
    direction: 'max',
    default: 4,
    floor: 1,
    ceiling: 4,
    levels: ALL_LEVELS,
    source: 'apps/rooms MAX_LEARNERS'
  },
  {
    id: 'build_together.room_minutes',
    module: 'build_together',
    kind: 'size',
    unit: 'minutes',
    per: 'class',
    direction: 'max',
    default: 120,
    floor: 15,
    ceiling: 120,
    levels: ALL_LEVELS,
    source: 'apps/rooms ROOM_MS'
  },
  {
    // MOD-g4bc: rooms one organisation has open at the same time (not closed, under 2 hours old).
    id: 'build_together.rooms_at_once',
    module: 'build_together',
    kind: 'at_once',
    unit: 'count',
    per: 'organisation',
    direction: 'max',
    default: 1000,
    floor: 1,
    ceiling: 1000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'room_join (0432)'
  },
  {
    id: 'build_together_voice.minutes_per_room',
    module: 'build_together_voice',
    kind: 'size',
    unit: 'minutes',
    per: 'class',
    direction: 'max',
    default: 30,
    floor: 5,
    ceiling: 120,
    levels: ALL_LEVELS,
    source: 'room_voice_check max_minutes'
  },
  {
    id: 'build_together_voice.child_minutes_day',
    module: 'build_together_voice',
    kind: 'quota',
    unit: 'minutes',
    per: 'child',
    window: 'day',
    direction: 'max',
    default: 30,
    floor: 0,
    ceiling: 120,
    safety: true,
    levels: ['platform'],
    source: 'room_voice_check child_time'
  },
  {
    id: 'submissions.file_bytes',
    module: 'submissions',
    kind: 'size',
    unit: 'bytes',
    per: 'person',
    direction: 'max',
    default: 204_800,
    floor: 204_800,
    ceiling: 204_800,
    levels: ALL_LEVELS,
    source: 'apps/files MAX_BYTES'
  },
  {
    // MOD-g4bn: new badge certificate codes dated today for a school or club's learners.
    id: 'certificates.per_day',
    module: 'certificates',
    kind: 'quota',
    unit: 'count',
    per: 'organisation',
    window: 'day',
    direction: 'max',
    default: 10000,
    floor: 0,
    ceiling: 10000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'issue_certificate_code (0010)'
  },
  {
    // MOD-g4bh: a video hand-in's length; the tightest of the platform and the hand-in's schools.
    id: 'submissions.video_seconds',
    module: 'submissions',
    kind: 'size',
    unit: 'seconds',
    per: 'organisation',
    direction: 'max',
    default: 15,
    floor: 5,
    ceiling: 15,
    levels: ['platform', 'kind', 'organisation'],
    source: 'begin_video_upload (0233)'
  },
  {
    // MOD-g4bi: what a school or club's learners have stored; formal work always goes through.
    id: 'submissions.storage_per_organisation',
    module: 'submissions',
    kind: 'size',
    unit: 'bytes',
    per: 'organisation',
    direction: 'max',
    default: 1099511627776,
    floor: 0,
    ceiling: 1099511627776,
    levels: ['platform', 'kind', 'organisation'],
    source: 'begin_upload (0084), begin_video_upload (0541)'
  },
  {
    // MOD-g4bj: photos in one of a learner's own lesson hand-ins (formal tasks set their own).
    id: 'submissions.photos_per_hand_in',
    module: 'submissions',
    kind: 'size',
    unit: 'count',
    per: 'organisation',
    direction: 'max',
    default: 5,
    floor: 1,
    ceiling: 5,
    levels: ['platform', 'kind', 'organisation'],
    source: 'lesson evidence photos.max (ADR-0004)'
  },
  {
    // MOD-g4az: "Most learners" when a session is scheduled; replaces live_settings.max_learners.
    id: 'live_sessions.people_per_session',
    module: 'live_sessions',
    kind: 'size',
    unit: 'people',
    per: 'organisation',
    direction: 'max',
    default: 50,
    floor: 1,
    ceiling: 200,
    levels: ['platform', 'kind', 'organisation'],
    source: 'live_schedule, was live_settings.max_learners (0236)'
  },
  {
    // MOD-g4ba: sessions of one organisation running at the same time (not cancelled or ended).
    id: 'live_sessions.sessions_at_once',
    module: 'live_sessions',
    kind: 'at_once',
    unit: 'count',
    per: 'organisation',
    direction: 'max',
    default: 1000,
    floor: 1,
    ceiling: 1000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'live_schedule (0417)'
  },
  {
    // MOD-g4bb: the session's length when it is scheduled (15 to 180 minutes today).
    id: 'live_sessions.session_minutes',
    module: 'live_sessions',
    kind: 'size',
    unit: 'minutes',
    per: 'organisation',
    direction: 'max',
    default: 180,
    floor: 15,
    ceiling: 180,
    levels: ['platform', 'kind', 'organisation'],
    source: 'live_sessions.duration_minutes (0236)'
  },
  {
    // MOD-g4bd: a school's AI moderations this term (calendar quarter); tightest with the owner's cap.
    id: 'ai_moderator.moderations_per_term',
    module: 'ai_moderator',
    kind: 'quota',
    unit: 'count',
    per: 'organisation',
    window: 'term',
    direction: 'max',
    default: 100000,
    floor: 0,
    ceiling: 100000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'ai_school_under_cap (0230)'
  },
  {
    // MOD-g4be: a month's published issues (the regular one and its specials, 0 to 6).
    id: 'newsletter.issues_per_month',
    module: 'newsletter',
    kind: 'quota',
    unit: 'count',
    per: 'platform',
    window: 'month',
    direction: 'max',
    default: 7,
    floor: 1,
    ceiling: 7,
    levels: ['platform'],
    source: 'newsletter_issue_publish (0326)'
  },
  {
    // MOD-g4bf: a foundation's AI drafts this month; tightest with its licence's month cap.
    id: 'ai_drafting.drafts_per_month',
    module: 'ai_drafting',
    kind: 'quota',
    unit: 'count',
    per: 'organisation',
    window: 'month',
    direction: 'max',
    default: 2000,
    floor: 0,
    ceiling: 2000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'ask_foundation_draft (0171)'
  },
  {
    // MOD-g4bg: what a foundation's AI drafts cost this month, in cents (R100 000 is no cap).
    id: 'ai_drafting.rand_per_month',
    module: 'ai_drafting',
    kind: 'quota',
    unit: 'cents',
    per: 'organisation',
    window: 'month',
    direction: 'max',
    default: 10000000,
    floor: 0,
    ceiling: 10000000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'ask_foundation_draft (0171)'
  },
  {
    id: 'electronics_lab.volts',
    module: 'electronics_lab',
    kind: 'size',
    unit: 'volts',
    per: 'platform',
    direction: 'max',
    default: 6,
    floor: 6,
    ceiling: 6,
    safety: true,
    levels: ['platform'],
    source: 'packages/circuit MAX_VOLTS'
  },
  // MOD-g4bs: live video quality (§5.8, Live help sessions), a video's height in pixels, fixed in
  // packages/live policy.ts until the session service reads them: the highest quality anyone is
  // sent, and data saver's ceiling and least (the lowest layer, below which a session is unusable).
  ...(
    [
      [
        'live_sessions.top_quality',
        'max',
        720,
        'packages/live policy PLATFORM_DEFAULTS.maxQuality'
      ],
      ['live_sessions.saver_top_quality', 'max', 360, 'packages/live policy learnerPlan'],
      ['live_sessions.saver_least_quality', 'min', 180, 'packages/live policy QUALITIES']
    ] as const
  ).map(([id, direction, v, source]): LimitDef => ({
    id,
    module: 'live_sessions',
    kind: 'quality',
    unit: 'pixels',
    per: 'platform',
    direction,
    default: v,
    floor: v,
    ceiling: v,
    levels: ['platform'],
    source
  })),
  {
    // MOD-g4bq: the parts in one circuit, fixed in packages/circuit until a service reads it.
    id: 'electronics_lab.parts_per_circuit',
    module: 'electronics_lab',
    kind: 'size',
    unit: 'count',
    per: 'platform',
    direction: 'max',
    default: 40,
    floor: 40,
    ceiling: 40,
    levels: ['platform'],
    source: 'packages/circuit LIMITS.parts'
  },
  {
    // MOD-g4bp: a child's recorded story line, on the phone only; fixed, and never longer.
    id: 'junior.voice_seconds',
    module: 'junior',
    kind: 'size',
    unit: 'seconds',
    per: 'child',
    direction: 'max',
    default: 5,
    floor: 5,
    ceiling: 5,
    safety: true,
    levels: ['platform'],
    source: 'apps/web junior/voices MAX_MS'
  },
  // Allowances AL-a1 (docs/specs/allowances.md AL-2, AL-3; migration 0538): what a school or club
  // teaches free, checked by the database only while the platform switch allowances is on.
  {
    id: 'accounts.teachers_per_organisation',
    module: 'accounts',
    kind: 'size',
    unit: 'people',
    per: 'organisation',
    direction: 'max',
    default: 1,
    floor: 1,
    ceiling: 100_000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'allowances (AL-2)'
  },
  {
    id: 'accounts.grades_per_organisation',
    module: 'accounts',
    kind: 'size',
    unit: 'count',
    per: 'organisation',
    direction: 'max',
    default: 1,
    floor: 1,
    ceiling: 100,
    levels: ['platform', 'kind', 'organisation'],
    source: 'allowances (AL-2)'
  },
  {
    id: 'accounts.teachers_per_grade',
    module: 'accounts',
    kind: 'size',
    unit: 'people',
    per: 'organisation',
    direction: 'max',
    default: 1,
    floor: 1,
    ceiling: 100_000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'allowances (AL-2)'
  },
  {
    id: 'accounts.classes_per_teacher',
    module: 'accounts',
    kind: 'size',
    unit: 'count',
    per: 'person',
    direction: 'max',
    default: 1,
    floor: 1,
    ceiling: 1_000,
    levels: ALL_LEVELS,
    source: 'allowances (AL-2)'
  },
  {
    id: 'accounts.learners_per_class',
    module: 'accounts',
    kind: 'size',
    unit: 'people',
    per: 'class',
    direction: 'max',
    default: 40,
    floor: 1,
    ceiling: 1_000,
    levels: ALL_LEVELS,
    source: 'allowances (AL-2)'
  },
  {
    id: 'accounts.learners_per_organisation',
    module: 'accounts',
    kind: 'size',
    unit: 'people',
    per: 'organisation',
    direction: 'max',
    default: 40,
    floor: 1,
    ceiling: 10_000_000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'allowances (AL-2)'
  },
  {
    id: 'impact_reports.min_group',
    module: 'impact_reports',
    kind: 'size',
    unit: 'people',
    per: 'platform',
    direction: 'min',
    default: 10,
    floor: 10,
    ceiling: INT_MAX,
    safety: true,
    levels: ['platform'],
    source: 'report_settings.min_group'
  },
  {
    // MOD-g4bu (owner, 2026-12-30): runs of a foundation's impact report; exports stay free.
    id: 'impact_reports.runs_per_organisation_day',
    module: 'impact_reports',
    kind: 'quota',
    unit: 'count',
    per: 'organisation',
    window: 'day',
    direction: 'max',
    default: 200,
    floor: 1,
    ceiling: 10_000,
    levels: ['platform', 'kind', 'organisation'],
    source: 'foundation_impact_cells (0573)'
  }
];

export const SUB_BY_ID: ReadonlyMap<string, SubSwitchDef> = new Map(
  SUB_SWITCHES.map((s) => [s.id, s])
);
export const LIMIT_BY_ID: ReadonlyMap<string, LimitDef> = new Map(LIMITS.map((l) => [l.id, l]));

/** Is a sub-switch's default on for a kind (MOD-21)? */
export const subDefault = (s: SubSwitchDef, kind: OrgKind): boolean => s.defaults?.[kind] ?? true;

/** `a` is tighter than or as tight as `b` for this limit. */
const tighter = (l: LimitDef, a: number, b: number): boolean =>
  l.direction === 'max' ? a <= b : a >= b;

/** The loosest value a level may set (MOD-23): the bound, or the default for safety limits. */
export function loosest(l: LimitDef): number {
  if (l.safety) return l.default;
  return l.direction === 'max' ? l.ceiling : l.floor;
}

/**
 * Can a level set this value (MOD-23, MOD-24)? It must be a whole number inside the bounds, no
 * looser than a safety limit's default, and no looser than the value set above it. Returns why
 * not, or null.
 */
export function limitValueProblem(
  l: LimitDef,
  value: number,
  level: LimitLevel,
  above: number | null = null
): string | null {
  if (!l.levels.includes(level)) return `${l.id} is not set at ${level} level`;
  if (!Number.isInteger(value)) return 'give a whole number';
  if (value < l.floor || value > l.ceiling) return `between ${l.floor} and ${l.ceiling}`;
  if (!tighter(l, value, loosest(l))) return 'a safety limit can only be tightened';
  if (above !== null && !tighter(l, value, above)) return 'no looser than the level above';
  return null;
}

/**
 * The value used (MOD-24): the platform's value (else the default), then the tightest of the
 * values set below it (none where a level set nothing), kept inside the bounds and, for a safety
 * limit, never looser than its default.
 */
export function effectiveLimit(
  l: LimitDef,
  set: Partial<Record<LimitLevel, number | null>>
): number {
  let v = set.platform ?? l.default;
  if (!tighter(l, v, loosest(l))) v = loosest(l);
  for (const level of LIMIT_LEVELS.slice(1)) {
    const x = set[level];
    if (typeof x === 'number' && tighter(l, x, v)) v = x;
  }
  return Math.min(l.ceiling, Math.max(l.floor, v));
}

/** Problems in the sub-switch and limit register; empty when it is sound. */
export function registerProblems(): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const s of SUB_SWITCHES) {
    if (ids.has(s.id)) out.push(`${s.id}: declared twice`);
    ids.add(s.id);
    if (!MODULE_IDS.has(s.module)) out.push(`${s.id}: no module ${s.module}`);
    if (!s.id.startsWith(`${s.module}.`)) out.push(`${s.id}: id must start with its module`);
    for (const k of Object.keys(s.defaults ?? {}))
      if (!(ORG_KINDS as readonly string[]).includes(k)) out.push(`${s.id}: no kind ${k}`);
  }
  for (const l of LIMITS) {
    if (ids.has(l.id)) out.push(`${l.id}: declared twice`);
    ids.add(l.id);
    if (!MODULE_IDS.has(l.module)) out.push(`${l.id}: no module ${l.module}`);
    if (!l.id.startsWith(`${l.module}.`)) out.push(`${l.id}: id must start with its module`);
    if (l.sub && SUB_BY_ID.get(l.sub)?.module !== l.module)
      out.push(`${l.id}: sub-switch ${l.sub} is not in ${l.module}`);
    if (!(l.floor <= l.default && l.default <= l.ceiling))
      out.push(`${l.id}: default outside its bounds`);
    if ((l.kind === 'rate' || l.kind === 'quota') && !l.window)
      out.push(`${l.id}: a ${l.kind} needs a window`);
    if (l.per === 'platform' && (l.levels.length !== 1 || l.levels[0] !== 'platform'))
      out.push(`${l.id}: a platform-wide limit is set at platform level only`);
    if (l.levels.length === 0) out.push(`${l.id}: set at no level`);
  }
  return out;
}

/** Every module id with sub-switches or limits, for the back office's screens (MOD-32). */
export const MODULES_WITH_SETTINGS: readonly string[] = MODULES.map((m) => m.id).filter(
  (id) => SUB_SWITCHES.some((s) => s.module === id) || LIMITS.some((l) => l.module === id)
);
