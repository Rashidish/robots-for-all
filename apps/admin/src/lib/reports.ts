// Reports (impact reporting IR-4, spec §3, §6; ADR-0020): the measure catalogue, audience
// templates, periods, and turning cells into tables and CSV. The database does the counting and
// hides small groups (stats_cells, migrations 0039 and 0040); this file only shapes the page.
import {
  impactProblems,
  isCountryKind,
  PUBLIC_KINDS,
  PUBLIC_MEASURES,
  PUBLIC_SPLITS,
  type ImpactSnapshot,
  type ImpactTable,
  type PublicMeasure,
  type PublicSplit
} from '../../../../packages/settings/src/impact';

export const SPLITS = [
  'item',
  'kind',
  'language',
  'grade',
  'province',
  'quintile',
  'area',
  'gender',
  'age_band',
  'user_type'
] as const;
export type Split = (typeof SPLITS)[number];

export const SPLIT_LABELS: Record<Split, string> = {
  item: 'Lesson, mission or badge',
  kind: 'Kind',
  language: 'Language',
  grade: 'Grade',
  province: 'Province',
  quintile: 'Quintile',
  area: 'Area',
  gender: 'Gender',
  age_band: 'Age band',
  user_type: 'User type'
};

/** Filters the builder offers: the splits plus phase (from the lesson id). */
export const FILTERS = ['phase', ...SPLITS.filter((s) => s !== 'item'), 'item'] as const;
export type Filter = (typeof FILTERS)[number];

/** How a measure adds up over a period. */
export type Counting = 'sum' | 'month' | 'snapshot';

export interface Measure {
  id: string;
  label: string;
  definition: string;
  splits: readonly Split[];
  counting: Counting;
}

const LEARNER_SPLITS = [
  'language',
  'grade',
  'province',
  'quintile',
  'area',
  'gender',
  'age_band',
  'user_type'
] as const satisfies readonly Split[];

export const MEASURES: readonly Measure[] = [
  {
    id: 'learners_enrolled',
    label: 'Learners enrolled',
    definition: 'Learners with an account on the last day of the period.',
    splits: LEARNER_SPLITS,
    counting: 'snapshot'
  },
  {
    id: 'active_learners',
    label: 'Active learners',
    definition:
      'Learners with a record (answer sheet, Junior observation or badge) in the month, each counted once.',
    splits: LEARNER_SPLITS,
    counting: 'month'
  },
  {
    id: 'taught_learners',
    label: 'Learners taught (I taught this)',
    definition:
      'Learners teachers said they taught, including paper-only classes; girls and boys only where a signed-out teacher gave them.',
    splits: ['item', 'grade', 'province', 'gender', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'lessons_taught',
    label: 'Lessons taught',
    definition: 'Times a teacher or coach said they taught a lesson.',
    splits: ['item', 'grade', 'province', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'prints',
    label: 'Prints and downloads',
    definition:
      'Handbooks, slides, answer sheets, templates and Junior mission sheets printed or downloaded. Anonymous: no account is linked.',
    splits: ['item', 'kind', 'language', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'voice_plays',
    label: 'Read to me plays',
    definition:
      'Pages read aloud by Read to me, per item (cyber.<topic>, …), by the voice that read them (Kind: recording or phone) and language. Anonymous: counted on the phone and sent signed out, only noting whether a learner or an adult was signed in (VO-12).',
    splits: ['item', 'kind', 'language', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'ai_models',
    label: 'AI models trained',
    definition:
      'AI Lab models, per kind of model (movement, drawing, words, sensors, prediction, maze, …) and what happened (Kind: trained, or sent to the code editor) and language. Anonymous: counted once per page on the phone and sent signed out, only noting whether a learner or an adult was signed in. Never samples, words, sounds or pictures (AI-26).',
    splits: ['item', 'kind', 'language', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'event_arrivals',
    label: 'People arriving at events',
    definition:
      'People checked in at events by their event pass, per kind of pass (Item: team or staff) and how it was scanned (Kind: scan, print or self check-in). A team pass counts the members ticked present. A second arrival the same day is not counted. Anonymous: no names, events or devices (EV-38).',
    splits: ['item', 'kind'],
    counting: 'sum'
  },
  {
    id: 'paper_sheets',
    label: 'Paper used (A4 sheets)',
    definition:
      'Sheets of A4 paper printed: each print or download times its sheets (counted for single-page sheets and PDFs, estimated from the text and pictures for handbooks, task copies and the teacher file) times the copies the teacher said they would make. Formal assessment prints are counted for the school, never the person.',
    splits: ['item', 'kind', 'language', 'province', 'quintile', 'area', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'kits_delivered',
    label: 'Sponsored kits delivered',
    definition:
      "Kits sponsors paid for that a no-fee school (quintile 1 to 3) confirmed as delivered, counted on the day the school confirmed, for the school's province, quintile and area. Item is the kit.",
    splits: ['item', 'province', 'quintile', 'area'],
    counting: 'sum'
  },
  {
    id: 'sponsored_learners',
    label: 'Learners reached by sponsored kits',
    definition:
      "The number of learners the school said would use the sponsored kits when it confirmed delivery. The school's own estimate; a learner may be counted for more than one delivery.",
    splits: ['item', 'province', 'quintile', 'area'],
    counting: 'sum'
  },
  {
    id: 'work_on_paper',
    label: 'Work done on paper',
    definition:
      'Learner work done on paper, per learner (kind): answer sheets typed in from paper, formal marks with no hand-in, and Collect hand-ins (a teacher photographing paper work). Compare with Work done on screen.',
    splits: ['item', 'kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'work_on_screen',
    label: 'Work done on screen',
    definition:
      "Learner work done on screen, per learner (kind): formal marks on a hand-in, and learners' own hand-ins. Compare with Work done on paper.",
    splits: ['item', 'kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  // Formal assessment (assessment ASM-7c, FR-R5, migration 0204): counts per learner, never a mark.
  {
    id: 'formal_tasks_given',
    label: 'Formal tasks given',
    definition:
      'Formal assessment tasks given to learners, each learner on a task once, counted on the due date.',
    splits: LEARNER_SPLITS,
    counting: 'sum'
  },
  {
    id: 'formal_tasks_marked',
    label: 'Formal tasks marked',
    definition:
      'Formal tasks marked, excused or missing (Kind), each learner on a task once, counted when the mark was saved. Never the mark itself.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'formal_tasks_moderated',
    label: 'Formal tasks moderated',
    definition:
      "Learners' formal tasks in a moderation sample, by level (Kind: school, cluster, district or province), counted when the moderation was signed.",
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'formal_hand_ins',
    label: 'Formal tasks handed in',
    definition:
      'Formal task hand-ins on time or late (Kind), each learner once, counted when handed in. Compare on time with Formal tasks given for the on-time rate.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'formal_codes',
    label: 'Term codes',
    definition:
      "Learners' term codes (Kind: code one to seven, the national seven-point scale) once the school signed the term off, by grade and the other learner splits. Counts only: never who got which code.",
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'answer_sheets_returned',
    label: 'Answer sheets returned',
    definition: 'Answer sheets recorded in the app (from paper or on screen).',
    splits: ['item', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'submissions',
    label: 'Work handed in',
    definition:
      'Lesson work handed in through the app, each learner on a hand-in once, by lesson and on time or late (Kind).',
    splits: ['item', 'kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'badges_awarded',
    label: 'Badges awarded',
    definition: 'Badges awarded and not taken back.',
    splits: ['item', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'teacher_observations',
    label: 'Junior skills seen',
    definition: 'Junior teacher observations marked "seen".',
    splits: ['item', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'learning_gain',
    label: 'Learning gain (before-and-after checks)',
    definition:
      'Learners who did a key lesson’s check at the start and again at the end, by whether they did better, the same or worse (split by Kind). Only the change is counted, never the scores.',
    splits: ['item', 'kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'teacher_confidence',
    label: 'Teacher confidence',
    definition:
      'Answers to the two confidence questions at the start or end of a term (split by Lesson: start or end), by question and low (1–2), middle (3) or high (4–5) (split by Kind). "Not now" is not counted.',
    splits: ['item', 'kind', 'province', 'gender', 'age_band', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'boards_in_use',
    label: 'Boards in use',
    definition:
      'Boards (micro:bit, Pico, ESP32) that connected during the month while the board register was open, each counted once, by model (Kind: microbit, pico or esp) and class grade band (Lesson). Never a board on its own (EL-40).',
    splits: ['item', 'kind', 'province', 'age_band', 'user_type'],
    counting: 'month'
  },
  {
    id: 'inventory_kits',
    label: 'Kits held',
    definition:
      "Kits an organisation holds that are not broken, as last counted in the month, by where they came from (Kind: bought, sponsored, donated or made; empty when not given), so sponsored kits can be set against all kits in use. Organisations only: an individual adult's own inventory stays on their phone (IN-12).",
    splits: ['kind', 'province', 'quintile', 'area', 'user_type'],
    counting: 'month'
  },
  {
    id: 'care_broken',
    label: 'Broken boards and kits, by why they broke',
    definition:
      "Boards and kits marked broken in organisations' inventories, as last checked in the month, by reason (Kind: short, power, static, dropped, water, cable or unknown), so we learn what breaks boards and improve the kit (board care BC-7). Counts only.",
    splits: ['kind', 'province', 'quintile', 'area', 'user_type'],
    counting: 'month'
  },
  {
    id: 'inventory_organisations',
    label: 'Organisations keeping an inventory',
    definition:
      'Schools, clubs and other organisations with at least one item in their inventory during the month, by kind (IN-12).',
    splits: ['kind', 'province', 'quintile', 'area'],
    counting: 'month'
  },
  // Learn your way (LW-c5, LW-20, migration 0316): learning outside schools, counts only.
  {
    id: 'lw_view',
    label: 'Learn your way: people by way into lessons',
    definition:
      'Learners by their way into lessons (Kind: school for For School, you for For You): their choice, else their default (a learner in a school class For School, any other For You). User type is the kind of organisation (school, club, foundation, family, personal); adults are counted only when they chose a way (User type adult). As on the last night of the month.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'month'
  },
  {
    id: 'lw_start_level',
    label: 'Learn your way: starting level',
    definition:
      'Learners and adults with a level from Where should I start? or test out (Kind: explorer, builder, maker, innovator or entrepreneur); only the level is kept, never the answers.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'month'
  },
  {
    id: 'lw_path_learners',
    label: 'Learn your way: learners on group paths',
    definition:
      'Learners in groups following a learning path (Item: the path), by kind of organisation (User type: club, family or foundation; school classes follow grades). As on the last night of the month.',
    splits: ['item', 'province', 'quintile', 'area', 'user_type'],
    counting: 'month'
  },
  {
    id: 'lw_lessons',
    label: 'Learn your way: lessons recorded by way',
    definition:
      "Answer sheet records made in the month, per lesson (Item), by the learner's way into lessons (Kind: school or you) and kind of organisation (User type), so learning outside schools shows. A lesson's level is the lesson's own (worked out at build).",
    splits: ['item', 'kind', ...LEARNER_SPLITS],
    counting: 'month'
  },
  // Nuggets (NG-d3, migration 0537): learners who played each Nugget while signed in.
  {
    id: 'nugget_learners',
    label: 'Nuggets: learners who played, got it working and reached every goal',
    definition:
      'Learners who played a Nugget while signed in during the month, per Nugget (Item), and of those how many got it working and how many reached all three goals (Kind: tried, working or every goal). Only learners whose parent agreed to keep records. As on the last night of the month.',
    splits: ['item', 'kind', ...LEARNER_SPLITS],
    counting: 'month'
  },
  // Where people are and how the tools are used (IR-8d2, migration 0349): counts with no person
  // behind them, rolled up nightly. Kind is the country (za, na…); Province only for South Africa.
  {
    id: 'active_users_place',
    label: 'Active users by country and province',
    definition:
      'Learners and adults active in the month, each counted once, by the country (Kind) and province their connection came from (approximate; IR-7a). User type: learner or adult. Only while the place_counts legal switch is on.',
    splits: ['kind', 'province', 'user_type'],
    counting: 'month'
  },
  {
    id: 'devices_active',
    label: 'Devices that opened a lesson or tool',
    definition:
      'Phones and computers that opened a lesson or tool in the month, each once (IR-8a). Devices are never added to people. User type: account (someone was signed in) or anonymous. Only while the use_counts switches are on.',
    splits: ['kind', 'province', 'user_type'],
    counting: 'month'
  },
  {
    id: 'devices_visited',
    label: 'Devices that visited',
    definition:
      'Phones and computers that opened any page in the month, each once (IR-8a). User type: account or anonymous.',
    splits: ['kind', 'province', 'user_type'],
    counting: 'month'
  },
  {
    id: 'lesson_opens',
    label: 'Lesson opens',
    definition:
      'Lessons opened (Item), once a device a day, added up over the month (IR-8a). User type: account or anonymous.',
    splits: ['item', 'kind', 'province', 'user_type'],
    counting: 'month'
  },
  {
    id: 'tool_uses',
    label: 'Tool uses',
    definition:
      'Tools used (Item: code, simulator, lab, ai-lab, junior, machines, electronics, cyber), once a device a day, added up over the month (IR-8a).',
    splits: ['item', 'kind', 'province', 'user_type'],
    counting: 'month'
  },
  {
    id: 'hardware_share',
    label: 'Real board or simulator',
    definition:
      'Programs sent to a real board (Item: board) against runs tapped in the simulator (Item: simulator) in the month (IR-8b).',
    splits: ['item', 'kind', 'province', 'user_type'],
    counting: 'month'
  },
  {
    id: 'board_flashes',
    label: 'Programs sent to a board, by board',
    definition:
      'Programs sent to a board in the month by the kind of board (Item: microbit-v1, microbit-v2, pico, esp32; IR-8c).',
    splits: ['item', 'kind', 'province'],
    counting: 'month'
  },
  {
    id: 'boards_in_use',
    label: 'Distinct boards in use',
    definition:
      'Different boards used in the month (Item: the kind of board), counted from scrambled IDs that are deleted when the month closes (IR-8c). Last month is complete once the new month has begun.',
    splits: ['item', 'kind', 'province'],
    counting: 'month'
  },
  {
    id: 'adults_active',
    label: 'Teachers, coaches and parents active',
    definition:
      'Adults who signed in during the month, by kind (an adult can be more than one kind).',
    splits: ['kind', 'province', 'gender', 'age_band'],
    counting: 'month'
  },
  {
    id: 'organisations',
    label: 'Schools, clubs and family groups',
    definition: 'Organisations with at least one enrolled learner on the last day of the period.',
    splits: ['kind', 'province', 'quintile', 'area'],
    counting: 'snapshot'
  },
  // Competitions CPT-6 (competitions spec §4.5; migration 0059). Kind is the competition format.
  {
    id: 'competition_entrants',
    label: 'Competition entrants',
    definition:
      'Learners in a competition team or with an entry, counted once per competition on the day they joined; adults entering in their own name as user type "adult". Split by Kind for the competition format.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'competition_returning',
    label: 'Returning competition entrants',
    definition:
      'Entrants who had entered an earlier competition (first-time entrants are the entrants less these).',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'competition_teams',
    label: 'Competition teams',
    definition: 'Teams entered, by format (Kind) and their school or club.',
    splits: ['kind', 'province', 'quintile', 'area', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'together_rooms',
    label: 'Build together rooms',
    definition:
      'Build together rooms that closed, by circle (Kind: class, team or staff) and their school or club.',
    splits: ['kind', 'province', 'quintile', 'area', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'together_members',
    label: 'Build together members',
    definition:
      'People in Build together rooms, counting each room’s most at once, by circle (Kind) and their school or club.',
    splits: ['kind', 'province', 'quintile', 'area', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'together_minutes',
    label: 'Build together minutes',
    definition:
      'Minutes people spent in Build together rooms (each member’s minutes added up), by circle (Kind) and their school or club.',
    splits: ['kind', 'province', 'quintile', 'area', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'together_voice_minutes',
    label: 'Build together voice minutes',
    definition:
      'Minutes of voice in Build together rooms, by circle (Kind) and their school or club. Zero until voice is built (BT-B, BT-C).',
    splits: ['kind', 'province', 'quintile', 'area', 'user_type'],
    counting: 'sum'
  },
  {
    id: 'competition_attempts',
    label: 'Competition simulator attempts',
    definition:
      'Simulator attempts by format (Kind) and, under Lesson, finished, not-finished or offline (sent more than 10 minutes after the run).',
    splits: ['item', 'kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'competition_runs',
    label: 'Real-robot runs judged',
    definition:
      'Runs judged at events (each run once), by format (Kind) and, under Lesson, finished, not-finished or scored (showcase).',
    splits: ['item', 'kind'],
    counting: 'sum'
  },
  {
    id: 'competition_certificates',
    label: 'Competition certificates',
    definition: 'Certificates printed, by Kind: place, took_part or award.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'competition_appeals',
    label: 'Competition appeals',
    definition: 'Appeals lodged, by outcome (Kind): open, upheld or dismissed.',
    splits: ['kind'],
    counting: 'sum'
  },
  {
    id: 'competition_judges',
    label: 'Competition judges and volunteers',
    definition: 'Judges added to competitions, head judges or not (Kind).',
    splits: ['kind', 'province', 'gender', 'age_band'],
    counting: 'sum'
  },
  {
    id: 'competition_views',
    label: 'Competition page views',
    definition:
      'Views of a competition link, leaderboard or results (Kind), by someone signed in or the public (Lesson). Anonymous: no account, cookie or IP address.',
    splits: ['item', 'kind'],
    counting: 'sum'
  },
  // Event builder EV-FO-b3a (EV-71; migration 0387). Kind is the event format.
  {
    id: 'event_follow_views',
    label: 'Follow page openings',
    definition:
      'Openings of an event’s Follow page, once per tab, by format (Kind). Anonymous: the day and a number only.',
    splits: ['kind'],
    counting: 'sum'
  },
  {
    id: 'event_team_follows',
    label: 'Teams followed',
    definition:
      'Teams followed on an event’s Follow page, counted on the day the follow began, by format (Kind). The follows themselves are deleted 30 days after the event.',
    splits: ['kind'],
    counting: 'sum'
  },
  {
    id: 'competition_learning_after',
    label: 'New lessons after a competition',
    definition:
      'Entrants who started a lesson they hadn’t done within 60 days after the competition closed, counted on the closing day.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  // Parent engagement PE-20 (migration 0069). Parents are split by their own province, gender and
  // age band; a weekly question also by its child's grade, quintile and area.
  {
    id: 'parents_opted_in',
    label: 'Parents on each channel',
    definition:
      'Parents on the last day of the period, by channel (Kind): every parent has the in-app inbox; WhatsApp, SMS and email only when they chose them.',
    splits: ['kind', 'province', 'gender', 'age_band'],
    counting: 'snapshot'
  },
  {
    id: 'parent_messages',
    label: 'Messages to parents',
    definition:
      'Messages in parents’ inboxes, by kind: weekly question, badge or notice. Language is the message’s language.',
    splits: ['kind', 'language', 'grade', 'province', 'quintile', 'area', 'gender', 'age_band'],
    counting: 'sum'
  },
  {
    id: 'parent_deliveries',
    label: 'Messages sent by WhatsApp, SMS or email',
    definition:
      'Each message sent outside the app, by channel (Kind) and where it got to (Lesson, mission or badge: queued, sent, delivered, read, failed or skipped).',
    splits: ['item', 'kind', 'language', 'province', 'gender', 'age_band'],
    counting: 'sum'
  },
  {
    id: 'parent_replies',
    label: 'Parent replies (We did it, Not yet, Help)',
    definition: 'Taps on the weekly question’s buttons, in the app or WhatsApp, by reply (Kind).',
    splits: ['kind', 'language', 'grade', 'province', 'quintile', 'area', 'gender', 'age_band'],
    counting: 'sum'
  },
  {
    id: 'home_views',
    label: 'Try at home pages opened',
    definition:
      'Try at home pages opened, by lesson and language. Anonymous: once per browser tab, nobody is known.',
    splits: ['item', 'language'],
    counting: 'sum'
  },
  {
    id: 'parent_badges',
    label: 'Parent badges earned',
    definition: 'Parent badges earned, by badge.',
    splits: ['item', 'province', 'gender', 'age_band'],
    counting: 'sum'
  },
  {
    id: 'parent_showcases',
    label: 'Showcase answers',
    definition:
      'Parents’ answers to “Did you go?” and “Did you enjoy it?” (Kind: enjoyed, not enjoyed, went, did not go).',
    splits: ['kind', 'province', 'gender', 'age_band'],
    counting: 'sum'
  },
  {
    id: 'parent_opt_outs',
    label: 'Parent opt-outs',
    definition: 'Parents who stopped WhatsApp, SMS or email messages, by channel (Kind).',
    splits: ['kind', 'province', 'gender', 'age_band'],
    counting: 'sum'
  },
  {
    id: 'parents_reached',
    label: 'Parents reached',
    definition:
      'Parents with a message delivered or read, or who replied, in the month, each counted once.',
    splits: ['province', 'gender', 'age_band'],
    counting: 'month'
  },
  {
    id: 'parent_spend_cents',
    label: 'Parent messaging cost (cents)',
    definition:
      'What messages sent in the month cost, in cents, by channel (Kind), at each channel’s estimated price. Divide by Parents reached for the cost per parent reached.',
    splits: ['kind'],
    counting: 'month'
  },
  // Pilot interest PI-5 (migration 0428): adults who sent the Be a 2027 pilot form, counts only.
  {
    id: 'pilot_interest',
    label: 'Pilot interest',
    definition:
      'Be a 2027 pilot forms sent, on the day sent, by kind of organisation (Kind: school, club, foundation, event organiser, other), what they’d pilot (Lesson: lessons, events or both) and province (none from outside South Africa). Counts stay after the entries are deleted.',
    splits: ['kind', 'item', 'province'],
    counting: 'sum'
  },
  // Growth engine GE-10 (migration 0500): the pilot tracker's stages, counts only.
  {
    id: 'pilot_stage',
    label: 'Pilot stages',
    definition:
      'Pilot interest entries on the last day of the period, by kind of organisation (Kind) and stage (Lesson: new, contacted, setting-up, live, first-report, testimonial). Entries leave the count when they are deleted.',
    splits: ['kind', 'item'],
    counting: 'snapshot'
  },
  // Growth engine GE-9 (migration 0500): How you heard about us on the pilot form, counts only.
  {
    id: 'pilot_heard',
    label: 'Pilot: how they heard',
    definition:
      'Be a 2027 pilot forms that said how they heard about us, on the day sent, by kind of organisation (Kind) and answer (Lesson: talk, event, linkedin, newsletter, friend, other). The question is optional; no tracking links are used.',
    splits: ['kind', 'item'],
    counting: 'sum'
  },
  // Newsletter NL-10 (migration 0141). Subscribers carry no province, gender or age band: they are
  // counted by channel, section and language only.
  {
    id: 'newsletter_subscribers',
    label: 'Newsletter subscribers',
    definition:
      'Confirmed subscribers on the last day of the period, by channel (Kind: email or WhatsApp) and section (Lesson: teachers, parents, schools, partners). Someone in two sections counts in each.',
    splits: ['kind', 'item', 'language'],
    counting: 'snapshot'
  },
  {
    id: 'newsletter_sends',
    label: 'Newsletter emails',
    definition:
      'Issue emails sent, or refused for good by the receiving server (Kind), by the subscriber’s language. Opens are never counted.',
    splits: ['kind', 'language'],
    counting: 'sum'
  },
  {
    id: 'newsletter_leaving',
    label: 'Newsletter unsubscribes and bounces',
    definition: 'Addresses that unsubscribed, or were removed after their third bounce (Kind).',
    splits: ['kind'],
    counting: 'sum'
  },
  {
    id: 'newsletter_views',
    label: 'Newsletter archive views',
    definition:
      'Views of the public newsletter archive, by the issue’s month (Lesson). Anonymous: no account, cookie or IP address.',
    splits: ['item'],
    counting: 'sum'
  },
  // Newsletter NL-f (migration 0380): STEM Brief flipbook opens and PDF downloads, anonymous.
  {
    id: 'newsletter_flipbook',
    label: 'STEM Brief flipbook opens and PDF downloads',
    definition:
      'Opens of an issue’s flipbook and downloads of its PDF (Kind), by the issue’s month (Lesson). Anonymous: no account, cookie, IP address or pages read.',
    splits: ['kind', 'item'],
    counting: 'sum'
  },
  // Community project library PL-17 (migration 0157). Makers carry their facts (learners) or their
  // own province, gender and age band (adults, user type "adult"); reactions are counted by kind.
  {
    id: 'library_makers_level',
    label: 'Makers by level',
    definition:
      'Makers with a published community project on the last day of the period, by maker level (Kind: starter below Tinkerer, then Tinkerer to Inventor). Split by quintile for makers from no-fee schools.',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'snapshot'
  },
  {
    id: 'library_makers_title',
    label: 'Makers by title',
    definition:
      'Makers with a published community project on the last day of the period, by title (Kind: Spark to Legend).',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'snapshot'
  },
  {
    id: 'library_makers_projects',
    label: 'Makers by projects published',
    definition:
      'Makers with a published community project on the last day of the period, by how many they have published (Kind: one, two to three, four to six, seven or more).',
    splits: ['kind', ...LEARNER_SPLITS],
    counting: 'snapshot'
  },
  {
    id: 'library_published',
    label: 'Community projects published',
    definition:
      'Projects published in the community library, on the day first published, original or remix (Kind), by phase (Lesson: junior, build, control, integrate). Projects a moderator removed are left out.',
    splits: ['kind', 'item', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'library_shared',
    label: 'Community projects shared',
    definition:
      'Projects shared to the community library, on the day of the newest share (a new version moves it), original or remix (Kind), by phase (Lesson). Split by quintile and area for the school type.',
    splits: ['kind', 'item', ...LEARNER_SPLITS],
    counting: 'sum'
  },
  {
    id: 'library_built',
    label: 'Community projects built',
    definition:
      'The 🛠️ “I built it” reaction on community projects, by the project’s phase (Lesson). Who built it is never kept, so nothing else splits it.',
    splits: ['item'],
    counting: 'sum'
  },
  {
    id: 'library_reactions',
    label: 'Reactions on community projects',
    definition:
      'Reactions given, by kind (like, love, idea, wow, built). Who reacted is never kept, so nothing else splits them.',
    splits: ['kind'],
    counting: 'sum'
  },
  {
    id: 'library_levels_reached',
    label: 'Maker levels reached',
    definition:
      'Levels reached (Kind), by how long after the maker’s first published project (Lesson: 0-1m, 1-3m, 3-6m, 6-12m, 12m+).',
    splits: ['kind', 'item', ...LEARNER_SPLITS],
    counting: 'sum'
  }
];

/** Catalogue measures whose data comes with later features (§3): shown as not yet available. */
export const NOT_YET = [
  'Teacher training: enrolments, completions, pass rates, certificates, SACE points (teacher courses)',
  'CAPS coverage, phase progression and I can ratings'
];

export const measureById = (id: string): Measure | undefined => MEASURES.find((m) => m.id === id);

export const AUDIENCES = ['school', 'department', 'funder', 'investor', 'public', 'team'] as const;
export type Audience = (typeof AUDIENCES)[number];

/** Ready-made starting points (§6), each editable and saved as a report. */
export const TEMPLATES: Record<Audience, { label: string; measures: string[]; splits: Split[] }> = {
  school: {
    label: 'School or club',
    measures: ['active_learners', 'lessons_taught', 'answer_sheets_returned', 'badges_awarded'],
    splits: ['grade']
  },
  department: {
    label: 'Education department',
    measures: ['learners_enrolled', 'active_learners', 'organisations', 'taught_learners'],
    splits: ['province', 'quintile']
  },
  funder: {
    label: 'Funder',
    measures: ['learners_enrolled', 'active_learners', 'taught_learners', 'prints'],
    splits: ['gender', 'quintile']
  },
  investor: {
    label: 'Investor',
    measures: ['learners_enrolled', 'active_learners', 'adults_active', 'organisations'],
    splits: []
  },
  public: {
    label: 'Public (impact page)',
    measures: ['learners_enrolled', 'prints', 'organisations', 'taught_learners'],
    splits: ['province']
  },
  team: {
    label: 'Team',
    measures: MEASURES.map((m) => m.id),
    splits: ['user_type']
  }
};

export type PeriodKind = 'month' | 'term' | 'year' | 'custom';

export interface ReportSpec {
  measures: string[];
  splits: Split[];
  filters: Partial<Record<Filter, string>>;
  scope: string | null;
  period: PeriodKind;
  /** month: YYYY-MM; term: YYYY-T1…T4; year: YYYY; custom: from and to. */
  value: string;
  from?: string;
  to?: string;
  compare: 'none' | 'last_year';
}

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * The dates a period covers, or null when it doesn't parse. Terms are the calendar quarters
 * (South African school terms fall roughly in each).
 */
export function periodDates(spec: Pick<ReportSpec, 'period' | 'value' | 'from' | 'to'>): {
  from: string;
  to: string;
} | null {
  const v = spec.value;
  if (spec.period === 'month') {
    const m = /^(\d{4})-(\d{2})$/.exec(v);
    if (!m) return null;
    const [y, mo] = [Number(m[1]), Number(m[2])];
    if (mo < 1 || mo > 12) return null;
    return { from: `${m[1]}-${m[2]}-01`, to: `${m[1]}-${m[2]}-${pad(lastDay(y, mo))}` };
  }
  if (spec.period === 'term') {
    const m = /^(\d{4})-T([1-4])$/.exec(v);
    if (!m) return null;
    const q = Number(m[2]);
    const end = q * 3;
    return {
      from: `${m[1]}-${pad(end - 2)}-01`,
      to: `${m[1]}-${pad(end)}-${pad(lastDay(Number(m[1]), end))}`
    };
  }
  if (spec.period === 'year') {
    if (!/^\d{4}$/.test(v)) return null;
    return { from: `${v}-01-01`, to: `${v}-12-31` };
  }
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!spec.from || !spec.to || !iso.test(spec.from) || !iso.test(spec.to) || spec.to < spec.from)
    return null;
  return { from: spec.from, to: spec.to };
}

/** The same dates a year earlier (for "compare with last year"). */
export function yearBefore(p: { from: string; to: string }): { from: string; to: string } {
  const back = (d: string) => {
    const [y, m, day] = d.split('-').map(Number) as [number, number, number];
    return `${y - 1}-${pad(m)}-${pad(Math.min(day, lastDay(y - 1, m)))}`;
  };
  return { from: back(p.from), to: back(p.to) };
}

/** Whole months in a period (people are counted per month), at most 12. */
export function monthsIn(p: { from: string; to: string }): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  let [y, m] = p.from.split('-').map(Number) as [number, number];
  while (out.length < 12) {
    const from = `${y}-${pad(m)}-01`;
    if (from > p.to) break;
    out.push({ from, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` });
    m += 1;
    if (m > 12) [y, m] = [y + 1, 1];
  }
  return out;
}

/** The builder's form as a report spec; problems listed, nothing thrown. */
export function specFromForm(form: URLSearchParams | FormData): {
  spec: ReportSpec;
  problems: string[];
} {
  const get = (k: string) => String(form.get(k) ?? '').trim();
  const problems: string[] = [];
  const measures = form
    .getAll('measure')
    .map(String)
    .filter((id) => measureById(id));
  if (measures.length === 0) problems.push('Choose at least one measure.');
  const splits = [get('split1'), get('split2')].filter((s): s is Split =>
    (SPLITS as readonly string[]).includes(s)
  );
  if (splits.length === 2 && splits[0] === splits[1]) splits.pop();
  const filters: ReportSpec['filters'] = {};
  for (const f of FILTERS) {
    const v = get(`f_${f}`);
    if (v) filters[f] = v;
  }
  const period = (['month', 'term', 'year', 'custom'] as const).find((p) => p === get('period'));
  const spec: ReportSpec = {
    measures,
    splits,
    filters,
    scope: get('scope') || null,
    period: period ?? 'month',
    value: get('value'),
    compare: get('compare') === 'last_year' ? 'last_year' : 'none'
  };
  if (period === 'custom') {
    spec.from = get('from');
    spec.to = get('to');
  }
  if (!periodDates(spec))
    problems.push(
      'Choose a period: a month (2026-11), a term (2026-T4), a year (2026) or two dates.'
    );
  return { spec, problems };
}

/** The spec as a query string, so a report can be re-run, shared with the team or exported. */
export function specToQuery(spec: ReportSpec): string {
  const q = new URLSearchParams();
  for (const m of spec.measures) q.append('measure', m);
  spec.splits.forEach((s, i) => q.set(`split${i + 1}`, s));
  for (const [k, v] of Object.entries(spec.filters)) if (v) q.set(`f_${k}`, v);
  if (spec.scope) q.set('scope', spec.scope);
  q.set('period', spec.period);
  q.set('value', spec.value);
  if (spec.from) q.set('from', spec.from);
  if (spec.to) q.set('to', spec.to);
  if (spec.compare !== 'none') q.set('compare', spec.compare);
  return q.toString();
}

export interface Cell {
  cell: Record<string, unknown>;
  value: number | null;
  suppressed: boolean;
}

export interface ResultTable {
  measure: Measure;
  /** The splits that apply to this measure (others are left out). */
  splits: Split[];
  period: string;
  rows: Cell[];
  error?: string;
}

/** The splits of a spec that a measure allows. */
export const splitsFor = (m: Measure, splits: readonly Split[]): Split[] =>
  splits.filter((s) => m.splits.includes(s));

/** A value as shown on screen, in the PDF and in CSV: small groups say so. */
export const shownValue = (c: Cell, min: number): string =>
  c.suppressed || c.value === null ? `fewer than ${min}` : c.value.toLocaleString('en-ZA');

/** A split's value as shown ("not given" for an empty one; Grade 0 is R). */
export function shownSplit(split: Split, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'not given';
  if (split === 'grade') return Number(v) === 0 ? 'R' : String(v);
  return String(v);
}

const csvField = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

/** One CSV for the whole report: measure, period, the split columns, value. */
export function toCsv(tables: readonly ResultTable[], min: number): string {
  const all = SPLITS.filter((s) => tables.some((t) => t.splits.includes(s)));
  const lines = [['measure', 'period', ...all, 'value'].join(',')];
  for (const t of tables)
    for (const r of t.rows)
      lines.push(
        [
          t.measure.id,
          t.period,
          ...all.map((s) => (t.splits.includes(s) ? shownSplit(s, r.cell[s]) : '')),
          // Plain digits for spreadsheets; small groups say so in words.
          r.suppressed || r.value === null ? `fewer than ${min}` : String(r.value)
        ]
          .map(csvField)
          .join(',')
      );
  return `${lines.join('\r\n')}\r\n`;
}

/** What running a report needs from the database client (stats_cells, migration 0040). */
export interface CellsClient {
  rpc(
    fn: 'stats_cells',
    args: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

/**
 * Runs every measure of a report (and the year before, when compared). Monthly measures run once
 * per month in the period, so people are never added up across months.
 */
export async function runReport(client: CellsClient, spec: ReportSpec): Promise<ResultTable[]> {
  const period = periodDates(spec);
  if (!period) return [];
  const periods = spec.compare === 'last_year' ? [yearBefore(period), period] : [period];
  const filters = Object.fromEntries(Object.entries(spec.filters).filter(([, v]) => v));
  const out: ResultTable[] = [];
  for (const id of spec.measures) {
    const measure = measureById(id);
    if (!measure) continue;
    const splits = splitsFor(measure, spec.splits);
    for (const p of periods) {
      const parts = measure.counting === 'month' ? monthsIn(p) : [p];
      for (const part of parts) {
        const { data, error } = await client.rpc('stats_cells', {
          p_measure: id,
          p_from: part.from,
          p_to: part.to,
          p_splits: splits,
          p_filters: filters,
          p_scope: spec.scope
        });
        const label =
          measure.counting === 'month' ? part.from.slice(0, 7) : `${part.from} to ${part.to}`;
        out.push(
          error
            ? { measure, splits, period: label, rows: [], error: error.message }
            : { measure, splits, period: label, rows: (data ?? []) as Cell[] }
        );
      }
    }
  }
  return out;
}

/**
 * A report as the public impact page's snapshot (spec §7, IR-6), or the reasons it can't be one.
 * At most one split, from the public list; no comparison; people counted per month show the
 * last month. Hidden cells stay hidden (null).
 */
export function toSnapshot(
  spec: ReportSpec,
  tables: readonly ResultTable[],
  min: number,
  today: string
): { snapshot: ImpactSnapshot; problems: [] } | { snapshot: null; problems: string[] } {
  const problems: string[] = [];
  const period = periodDates(spec);
  if (!period) problems.push('Choose a period first.');
  if (spec.compare !== 'none') problems.push('Turn off "compare with last year".');
  if (spec.scope) problems.push('The public page covers everyone: choose no scope.');
  if (Object.values(spec.filters).some(Boolean)) problems.push('Remove the filters.');
  if (spec.splits.length > 1) problems.push('Choose at most one split.');
  const split = spec.splits[0] ?? null;
  if (split && !(PUBLIC_SPLITS as readonly string[]).includes(split))
    problems.push(`${SPLIT_LABELS[split]} can't be shown on the public page.`);
  for (const id of spec.measures)
    if (!(PUBLIC_MEASURES as readonly string[]).includes(id))
      problems.push(`${measureById(id)?.label ?? id} can't be shown on the public page.`);
  for (const t of tables) if (t.error) problems.push(`${t.measure.label}: ${t.error}`);
  if (problems.length > 0 || !period) return { snapshot: null, problems };

  const out: ImpactTable[] = [];
  for (const id of spec.measures) {
    const mine = tables.filter((t) => t.measure.id === id);
    const t = mine[mine.length - 1];
    if (!t) continue;
    const s = (t.splits[0] ?? null) as PublicSplit | null;
    const dates =
      t.measure.counting === 'month'
        ? { from: `${t.period}-01`, to: monthsIn(period).at(-1)?.to ?? period.to }
        : period;
    const rows = t.rows
      .map((r) => ({
        key: s === null || r.cell[s] === null || r.cell[s] === undefined ? null : String(r.cell[s]),
        value: r.suppressed || r.value === null || r.value < min ? null : r.value
      }))
      .filter(
        (r) =>
          s !== 'kind' ||
          r.key === null ||
          (isCountryKind(t.measure.id as PublicMeasure, s) && /^[a-z]{2}$/.test(r.key)) ||
          PUBLIC_KINDS[t.measure.id as PublicMeasure]?.includes(r.key)
      );
    out.push({
      measure: id as PublicMeasure,
      split: s,
      ...dates,
      rows: s === null ? rows.slice(0, 1) : rows
    });
  }
  const snapshot: ImpactSnapshot = { taken: today, ...period, min_group: min, tables: out };
  const more = impactProblems(snapshot);
  return more.length > 0 ? { snapshot: null, problems: more } : { snapshot, problems: [] };
}
