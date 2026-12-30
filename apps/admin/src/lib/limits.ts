// Configuration → Modules → Limits (docs/specs/modules.md §5.7, MOD-23, MOD-28, MOD-30, MOD-32):
// the words and checks for the screen that is built from the register in packages/modules. The
// database decides and checks everything (migrations 0187, 0190); this only explains it.

import {
  LIMIT_BY_ID,
  LIMITS,
  type LimitDef,
  type LimitLevel,
  limitValueProblem,
  SUB_SWITCHES,
  type SubSwitchDef
} from '../../../../packages/modules/src/limits';

export { LIMIT_BY_ID, LIMITS, SUB_SWITCHES };
export type { LimitDef, LimitLevel, SubSwitchDef };

/** What each limit is, in plain words, for the screen (MOD-32: every declared limit has one). */
export const LIMIT_HELP: Record<string, string> = {
  'ai_helper.questions_per_person_day': 'Questions an adult may ask the AI helper in a day.',
  'ai_helper.questions_per_learner_class_day':
    'Questions a class may ask in a day, for each learner in it.',
  'ai_helper.questions_platform_month': 'Questions everyone together may ask in a month.',
  'ai_helper.rand_platform_month': 'What the AI helper may cost the platform in a month.',
  'impact_reports.runs_per_organisation_day':
    'How many times a day one foundation may run its impact report (MOD-g4bu). Exports are made on the phone from a report already shown and are not counted; owners looking from the back office are not counted either.',
  'ai_helper.rand_per_organisation_month':
    'What the AI helper may cost one organisation in a month (MOD-g4bt). A question counts against the organisation of the page it was asked from, else the person’s first organisation; personal learners and adults with no organisation count only against the platform’s month budget.',
  'ai_helper_children.questions_per_child_day':
    'Questions a child may ask in a day (safety: never above 5).',
  'ai_helper.questions_per_person_minute':
    'Questions an adult may ask the AI helper in one minute (1 to 60; MOD-g4bk), for the platform. Past it the helper says to wait a minute; nothing is counted.',
  'ai_helper_children.questions_per_child_minute':
    "Questions a child may ask the AI helper in one minute (safety: never above 10; MOD-g4bl), the tightest of the child's classes. Past it the helper says to wait a minute; nothing is counted.",
  'parent_whatsapp.messages_platform_month': 'WhatsApp messages to parents in a month.',
  'parent_whatsapp.rand_platform_month': 'What WhatsApp messages may cost in a month.',
  'parent_sms.messages_platform_month': 'SMS messages to parents in a month.',
  'parent_sms.rand_platform_month': 'What SMS messages may cost in a month.',
  'parent_email.messages_platform_month': 'Emails to parents in a month.',
  'parent_whatsapp.messages_org_month':
    "WhatsApp messages about one school's or club's learners in a month (0 to 10 000 000; MOD-g4bm). Past it, the message goes to the parent's next channel or the in-app inbox; the platform's month still applies.",
  'parent_sms.messages_org_month':
    "SMS messages about one school's or club's learners in a month (0 to 10 000 000; MOD-g4bm). Past it, the message goes to the parent's next channel or the in-app inbox; the platform's month still applies.",
  'parent_email.rand_platform_month': 'What emails to parents may cost in a month.',
  'parent_whatsapp.messages_per_minute':
    'WhatsApp messages to parents sent in one minute (1 to 1 000; MOD-g4bo), for the platform. Past it, the rest stay queued in order and go at the next run, every five minutes; nothing is skipped or sent another way, and the in-app inbox already has them.',
  'parent_sms.messages_per_minute':
    'SMS messages to parents sent in one minute (1 to 1 000; MOD-g4bo), for the platform. Past it, the rest stay queued in order and go at the next run, every five minutes; nothing is skipped or sent another way, and the in-app inbox already has them.',
  'parent_email.messages_per_minute':
    'Emails to parents sent in one minute (1 to 1 000; MOD-g4bo), for the platform. Past it, the rest stay queued in order and go at the next run, every five minutes; nothing is skipped or sent another way, and the in-app inbox already has them.',
  'parent_engagement.messages_per_parent_week':
    'Messages one parent gets in a week on a paid channel; more go to the in-app inbox only.',
  'kit_store.orders_per_person_day':
    'Kit store orders one adult may place in a day (1 to 10, a guard against misuse).',
  'competitions.entries_per_entrant':
    'The most entries an organiser may give each entrant in one competition (1 to 20; MOD-g4at). A new competition starts at 5 or this, whichever is fewer; competitions already set keep their number.',
  'competitions.reruns_per_hour':
    "Entries the competition service reruns in an hour, for the whole platform (CP-5b, MOD-g4av), while reruns run on the service. Past it, an entry waits for the organiser's device, as when the service can't rerun it; 0 sends every rerun there. Nothing is refused or deleted.",
  'community_projects.judge_runs_day':
    'Shares the AI judge checks in 24 hours, for the whole platform (project library §4b, MOD-g4aw), 0 to 5 760; today the job takes at most 1 440. Past it, the judge is handed nothing more and the shares wait as Being checked; 0 stops the judge without touching the kill switch.',
  'competitions.teams_per_event':
    'The most teams one event may take in its registration (2 to 500; MOD-g4au). Events already set keep their number until the organiser saves the settings again.',
  'competitions.events_at_once':
    'The most competitions and events one organisation may have open at once (1 to 1 000; MOD-g4ax). Past it, opening one more is refused until one ends or is cancelled; events already open stay open. Official events are not counted.',
  'community_projects.shares_per_week':
    'New projects one maker may share to the community library in 7 days (0 to 50; MOD-g4ay), read for the organisation the share is credited to. A re-share after changes were asked for is never counted. Past it, the share is refused in plain words; projects already shared stay.',
  'accounts.teachers_per_organisation':
    'Allowance: teachers who may teach a class at one school or club (AL-2; default 1). Checked only while allowances are switched on; teachers already teaching keep their classes.',
  'accounts.grades_per_organisation':
    'Allowance: grades (grade bands; a club’s age range) one school or club may teach (AL-2; default 1). A new grade, or a class moved to one, waits past it; nothing is deleted.',
  'accounts.teachers_per_grade':
    'Allowance: teachers per grade at one school or club (AL-2; default 1).',
  'accounts.classes_per_teacher':
    'Allowance: classes one teacher may teach at a school or club (AL-2; default 1). The organisation’s admin can narrow it for a teacher.',
  'accounts.learners_per_class':
    'Allowance: learners in one class, waiting enrolments included (AL-2; default 40). The organisation’s admin can narrow it for a class; learners already in it stay.',
  'accounts.learners_per_organisation':
    'Allowance: learners at one school or club (AL-2; default 40). Past it, new learners wait; learners already there keep their work and progress.',
  'build_together.people_per_room': 'People in one Build together room.',
  'build_together.learners_per_room': 'Learners in one Build together room.',
  'build_together.rooms_at_once':
    'The most Build together rooms one organisation may have open at the same time (1 to 1 000; MOD-g4bc). Past it, opening one more room is refused in plain words until one closes; joining a room already open is never refused, and rooms already open stay open.',
  'build_together.room_minutes':
    'How long a Build together room stays open, in minutes (15 to 120).',
  'build_together_voice.minutes_per_room':
    'How long people may talk in one Build together room, in minutes (5 to 120).',
  'build_together_voice.child_minutes_day':
    'How many minutes one child may talk by voice in Build together in a day (safety; children’s voice is behind its legal switch).',
  'submissions.file_bytes': 'The size of one handed-in file (fixed for now).',
  'submissions.video_seconds':
    'The longest a video hand-in may be, in seconds (5 to 15; MOD-g4bh). The tightest of the platform and every school or club of the hand-in applies; the phone stops recording there and the server refuses a longer clip. Clips already handed in stay.',
  'submissions.storage_per_organisation':
    "What a school or club's learners may have stored in hand-ins, in bytes (0 to 1 TB; MOD-g4bi), on top of each learner's own 50 MB. Past it, a new photo, program or clip is refused and the phone says the school's storage is full; formal school tasks always go through, learners with no school or club are never limited, and nothing is deleted.",
  'submissions.photos_per_hand_in':
    "The most photos in one of a learner's own lesson hand-ins (1 to 5; MOD-g4bj). The tightest of the platform and every school or club of the hand-in applies; the phone offers no more photo slots and asks for no more than this, and the server refuses one more photo. A school's formal tasks set their own photos and Collect mode is not counted; photos already handed in stay.",
  'certificates.per_day':
    'New badge certificates a school or club may make in a day (0 to 10 000; MOD-g4bn), counted from the codes dated today for its learners. Past it, a new certificate is refused in plain words until tomorrow; the badge is still awarded, a certificate that already has its code always prints again, and learners with no school or club are never limited.',
  'live_sessions.people_per_session':
    "The most learners one live help session may take (1 to 200; MOD-g4az), for the class's school or club or the organisation the session is for; public sessions read the platform's value. Past it, scheduling is refused in plain words; sessions already scheduled keep their size.",
  'live_sessions.sessions_at_once':
    "The most live help sessions one organisation may run at the same time (1 to 1 000; MOD-g4ba): sessions overlapping the new one's time, not cancelled or ended. Past it, scheduling is refused; sessions already booked stay. Public sessions are not counted; the live server's capacity (Capacity) still covers every session.",
  'live_sessions.session_minutes':
    'The longest a live help session may be, in minutes (15 to 180; MOD-g4bb). Past it, scheduling is refused; sessions already scheduled keep their length.',
  'ai_moderator.moderations_per_term':
    "A school's AI first moderations in one term (the calendar quarter), tasks and learners together (0 to 100 000; MOD-g4bd). The tightest of this and the term cap on AI moderation applies; past it the AI step waits and moderation carries on with people only. 0 hands nothing to the AI for that school.",
  'newsletter.issues_per_month':
    'The most newsletter issues one month may have, the regular issue and its specials together (1 to 7; MOD-g4be), for the platform. Past it, approving one more issue for that month is refused and it stays a draft; issues already published stay.',
  'ai_drafting.drafts_per_month':
    "AI drafts one foundation may ask for in a month (0 to 2 000; MOD-g4bf). The tightest of this and the month cap on the foundation's licence applies; past it, asking for one more is refused in plain words. Drafts already made stay.",
  'ai_drafting.rand_per_month':
    "What one foundation's AI drafts may cost in a month, in cents (0 to R100 000; MOD-g4bg). Once this month's drafts have cost that much, asking for one more is refused in plain words; a draft already waiting is still made.",
  'electronics_lab.volts': 'The electronics lab’s battery voltage cap (safety, fixed).',
  'electronics_lab.parts_per_circuit':
    'The most parts in one electronics lab circuit (fixed at 40; MOD-g4bq). A circuit with more is refused when it is opened, saved or handed in.',
  'live_sessions.top_quality':
    'The highest video quality anyone in a live help session is sent, as the picture’s height (fixed at 720p; MOD-g4bs). A coach may choose lower for a session, never higher.',
  'live_sessions.saver_top_quality':
    'With data saver on, the highest quality of a learner’s main view (fixed at 360p; MOD-g4bs); an extra view becomes still pictures.',
  'live_sessions.saver_least_quality':
    'The lowest video quality a live help session sends, data saver included (fixed at 180p; MOD-g4bs). Below it the build can’t be seen; a learner who needs less data chooses Audio + code only.',
  'junior.voice_seconds':
    'The longest line a child records in Junior stories, in seconds (safety, fixed at 5; MOD-g4bp). The phone stops recording there; the line is filtered to a cartoon voice and kept only on that phone.',
  'impact_reports.min_group': 'The smallest group a report shows a count for (safety).'
};

/** What each sub-switch is, in plain words. */
export const SUB_HELP: Record<string, string> = {
  'lessons.print_course': 'Printing a whole course as one PDF.',
  'lessons.counting': 'Counting prints and pages for impact reporting.',
  'editor.robot_world': 'The robot world in the block editor.',
  'editor.send_to_microbit': 'Sending a program to a micro:bit from the browser.',
  'price_list.project_kits': 'Project kits on the price list.',
  'certificates.badge_wall': 'The badge wall for learners and parents (BW-1 to BW-4).',
  'certificates.class_wall': 'The class badge wall in the teacher’s console (BW-5, BW-6).',
  'certificates.posters': 'Printed badge posters and the saved picture (BW-4, BW-7).',
  'libraries.read_to_me':
    'Read to me: the phone’s voice reads Cyber topics aloud, lighting up each word (CY-6).',
  'libraries.narration': 'Recorded narration, played before the phone’s voice (CY-7).',
  'voice.lessons': 'Read to me on lesson pages: the safety notes, then each step (VO-d1).',
  'voice.home':
    'Read to me for parents: Try at home pages (the question, then the steps; VO-d2a) and Listen on the weekly question in the inbox (VO-d2b).',
  'voice.topics':
    'Read to me on Machines and Electronics topics: how it works, read aloud (VO-d3).',
  'voice.courses': 'Read to me on teacher course modules, to listen to offline (VO-d4).',
  'voice.events': 'Spoken countdowns on the competition big screen (VO-d5).',
  'electronics_lab.saving': 'My circuits: circuits saved by name on the phone (MOD-g4e).',
  'electronics_lab.hand_in': 'Circuits from the lab handed in with lesson work (MOD-g4e).',
  'certificates.check_page': 'The public page that checks a certificate or badge code (MOD-g4f).',
  'guides.tour': 'The first-time tour the first time a tool opens on a phone (GD-3).',
  'guides.hints': 'The small ? on each panel of a tool, with Show me (GD-5).',
  'guides.counts': 'Anonymous counts of guides opened, finished and skipped (GD-12).',
  'junior.stories': 'Junior Stories: characters act out a story on a scene (MOD-g4c).',
  'lessons.caps_page': 'The CAPS reference page /caps/ and its links (off until further notice).',
  'lessons.use_counts':
    'Devices, lesson and tool use and learning actions counted anonymously (IR-8a; also needs the use_counts legal switch).',
  'lessons.answer_sheets': 'Answer sheets: the one-page printable sheet on each lesson (MOD-g4d).',
  'accounts.access_tiers':
    'Access tiers: signed out, the first 5 of each library, then Register free to keep going (AP-a1).',
  'accounts.whatsapp_code':
    'Adults may register and sign in with a one-time code by WhatsApp as well as email (AP-b4a). The parent messaging service checks it before every code (on unless switched off; the page follows the site switch).',
  'parent_engagement.badge_sharing':
    'Parents share a badge on its public page /badge/ (MOD-g4g). Off, the page shows nothing and the server refuses new shares; no share is deleted.',
  'parent_engagement.weekly_question':
    'The weekly question to parents, with its Try at home link (MOD-g4i). Off, no new weekly question is written or sent; badge notices and other parent messages still go.',
  'parent_engagement.try_at_home':
    'Try at home pages for families, /home/<lesson>/ (MOD-g4j). Off, the pages say so, their links go and the server takes no Home builder tick; ticks and parent badges already given stay.',
  'submissions.collect':
    "Collect mode, a teacher handing in the class's builds from one phone (/collect/, MOD-g4l). Off for the platform, a kind, a school or a class, the database refuses new Collect hand-ins; learners still hand in their own work, and hand-ins already collected stay.",
  'submissions.photos':
    "Photos in a learner's own hand-ins, a lesson's or a school task's (submissions §3.2, MOD-g4aj), read for the platform, a kind and the learner's school or club. Off, the hand-in screen asks for no photos and says so, and the database takes no new photo in those hand-ins; photos already handed in stay, and Collect, remote builds and event hand-ins keep their own photos.",
  'submissions.video':
    "Short video hand-ins (submissions §3.3, MOD-g4al), read for the platform, a kind and every school or club of the hand-in, on top of the video legal switch, the Video settings page and the parent's consent. Off, the phone is told video isn't allowed, so the record button goes and photos are asked for instead, and the database takes no new clip; clips already handed in stay.",
  'teacher_courses.sace_points':
    'SACE PD points for teacher courses (teacher PD PD-9, MOD-g4r), read for the platform. Off, the course page takes no new SACE number, the database refuses one and the monthly SACE export gives no rows; numbers already saved stay, and teachers can still remove theirs.',
  'impact_reports.public_page':
    'The public impact page, /impact/ (impact reporting IR-6, MOD-g4s). Off, the page says so and shows no figures and the footer link goes; the published snapshot and the reports in the back office stay.',
  'teacher_courses.certificates':
    'Teacher course certificates (TPD-2, MOD-g4m), read for the platform. Off, the course page says so and the database makes no new certificate code; progress is kept, and codes already given still check on /verify/.',
  'competitions.view_counts':
    'Anonymous view counts of a competition, its leaderboard and results (MOD-g4k). Off, nothing new is counted; counts already made stay in statistics and impact reporting.',
  'competitions.big_screen':
    'The competition big screen, /competitions/screen/ (competitions CP-17 to CP-19, event builder EV-69, MOD-g4ar), read for the platform since the page is static. Off, the page says so and loads nothing, and the event day and staff pass links to it go; the event day, judging and results carry on, and the follow page has its own switch.',
  'competitions.branding':
    "The branding of outside organisations on their events (event builder EV-26, the branding pack; MOD-g4as), read for the platform, a kind and the event's organiser. Off, the event shows as ours: no pack is given or set, the organiser's Branding panel goes and certificates print in our design. A foundation's own branding carries on; stored logos, names and colours stay.",
  'community_projects.home_featured':
    "The home page's featured makers strip, shown by school and team (landing page LP-10), read for the platform since the page is static. Off until the owner records the lawyer's answer on lawyer review §3.22; off, the strip isn't in the page. Never a child's name or nickname.",
  'formal_assessment.sa_sams':
    'The SA-SAMS capture sheet printed from the markbook (assessment §4.6, MOD-g4p). Off for the platform, a kind or a school, its button goes and the database gives the certificate service no rows for it; the record sheet, admission numbers and marks stay.',
  'newsletter.child_edition':
    "The newsletter's child edition, read by learners on News (newsletter NL-0, MOD-g4q), read for the platform. Off, a learner's News says so and the database gives learners no issues; the adult edition and issues already written stay.",
  'newsletter.email':
    'The newsletter by email (newsletter NL-a2a, NL-b2, MOD-g4an), read for the platform. Off, /newsletter/ offers no email sign-up, the database takes no new email subscriber, and the notify service sends no confirmation, issue, alert or STEM Brief by email; subscribers stay (they can still unsubscribe), test sends to staff carry on, and News in the app is not touched.',
  'newsletter.whatsapp':
    'The newsletter on WhatsApp (newsletter NL-a2b, NL-d3, MOD-g4ao), read for the platform. Off, /newsletter/ offers no WhatsApp sign-up, the database takes no new WhatsApp subscriber, and the notify service sends no confirmation, issue or alert on WhatsApp; subscribers stay and STOP still ends a subscription at once.',
  'community_projects.sharing':
    'Sharing to the community project library (project library PL-1, MOD-g4t), read for the platform, a kind and the organisation the share is credited to. Off, My projects has no Share button and the database takes no new share or re-share; projects already shared stay, the judge carries on, and makers can still withdraw or appeal.',
  'community_projects.ai_publish':
    "The AI judge publishing community projects by itself (project library §4b, MOD-g4ap), read for the platform, a kind and the organisation the share is credited to. The owner's kill switch (Content → Community projects, on only after a passing calibration) comes first; this can only keep the judge away from more shares. Off, the judge is handed no share from there, and an answer that comes back after it was switched off publishes nothing; the shares wait as Being checked, My projects says checks are paused, and the kill switch is not touched. Nothing is deleted; on again, the judge carries on.",
  'build_together.pictures':
    'Picture messages in Build together rooms (BT-9, MOD-g4u), read for the platform, a kind, the organisation and the class. Off, the rooms service drops them and the phone hides them.',
  'build_together.swap':
    'Ask for control and Pass in Build together rooms (BT-7, MOD-g4v), read for the platform, a kind, the organisation and the class. Off, whoever drives keeps driving until they leave; a teacher, coach or parent can still take control.',
  'build_together.family_circles':
    'Build together rooms in family groups (MOD-g4w), read for the platform, the family kind and the family. Off, the family has no circle, the database refuses its rooms and open ones end at the next check; nothing is deleted.',
  'live_sessions.hand_raise':
    "Learners raising a hand in a live help session (live sessions FR-12, MOD-g4x), read for the platform, a kind and the session's organisation. Off, the Raise my hand button goes, the database refuses a new raised hand and the coach's list is empty; lowering a hand still works and Q&A carries on.",
  'python.write_build':
    "The Python pathway's Write and Build stages (python pathway PY-2, stages 3 and 4; MOD-g4y), read for the platform, since lesson pages are static. Off, a stage 3 or 4 lesson's page says so in place of its Open in the editor link; the lesson's words stay to read, and programs already saved stay in My programs.",
  'community_projects.reactions':
    "Reactions on community projects (project library PL-6; §5.8 calls them comments, and the library has no comments; MOD-g4ac), read for the platform, since a project's readers come from every organisation. Off, the page has no 🙂 button and the database takes no new or changed reaction; reactions and counts already given stay and still show, and points from them stay.",
  'certificates.names':
    "Names on certificates (M5 FR-20 to FR-23, MOD-g4ad), read for the platform, a kind and the learner's school or club. Off, badge certificates, badge cards and the named badge wall poster print with the blank name line they have without the name consent; stored names, consents and codes stay, and the next print once it is on again carries the name. The teacher's Show names, the record and SA-SAMS sheets and named event results are not part of it.",
  'ai_helper.common_questions':
    "The AI helper's Common questions on lesson pages (M6 FR-15 to FR-19, MOD-g4ae), read for the platform, since each lesson's list is one public list. Off, the helper panel shows none, the helper service serves an empty list (its edge copy goes within 5 minutes) and the daily job drafts none, so no AI is paid for them; stored answers and their 👎 votes stay and show again once it is on. Asking the helper carries on.",
  'ai_helper.home_page':
    "Asking the AI helper from the adult's home page (M6 FR-1, MOD-g4af), read for the platform only, since the home page is the adult's own and an adult may work in several organisations (a kind or organisation value has no effect). Off, the account page has no helper button and the helper service answers questions not on a lesson page with a plain-words note (nothing counted); adults and children still ask on lesson pages. The helper keeps no questions, so nothing is stored or deleted.",
  'ai_helper.lesson_pages':
    "Adults asking the AI helper on lesson pages (M6 FR-1, MOD-g4am), read for the platform only, like the home page, since an adult may work in several organisations (a kind or organisation value has no effect). Off, the helper service answers an adult's question on a lesson page with a plain-words note (nothing counted) and the adult asks from the account page; children, who only ever ask on lesson pages, carry on, and so do the Common questions. The helper keeps no questions, so nothing is stored or deleted.",
  'accounts.teacher_learners':
    "Teachers and coaches creating learner accounts with the class's list (M5 step 4b, MOD-g4ag), read for the platform, a kind, the organisation and the class. Off, the class page has no Add learners form and the database makes no new enrolment request; requests already sent can still be confirmed by the parent, and nothing is deleted. Parents can still enrol their child from the class's link.",
  'accounts.parent_learners':
    "Parents creating an account for a new child (M5 FR-5 and family groups, MOD-g4ah), read for the platform, a kind, the organisation and the class or family. Off, the class's enrolment link and the family group take no new child; a parent can still link a child they already have to a class and confirm a school's request, and nothing is deleted.",
  'accounts.class_names':
    "Nicknames shown to classmates: the class's list of nicknames when its code is typed on the class sign-in page (M5 step 5a, MOD-g4ak), read for the platform, a kind, the organisation and the class. Off, the code lists no names, so nobody who knows it sees who is in the class; learners sign in with their robot name (Grade 3 and up) or picture name (Junior) and their picture PIN, or tap their nickname among those already signed in on that phone. Nicknames stay, and teachers, parents and the learner still see them.",
  'formal_assessment.moderation':
    "Moderation of a task's marks by people (assessment ASM-6c1 and ASM-6c2, MOD-g4ai), read for the platform, a kind and the school. Off, a DH or principal starts no new school moderation and makes no new moderator link for cluster, district or province moderators; moderations already open can still be marked and signed, links already given work until they end or are revoked, teachers still sign off tasks, and nothing is deleted. The AI first moderator is its own module.",
  'kit_store.sponsor':
    'Sponsor a kit (kit store KS-6, MOD-g4z), read for the platform, a kind and the school the request is for. Off, the school asks for no new kits, the public list of requests is empty and no sponsor order is made; requests already made stay (the school can still withdraw one), orders already placed are paid and delivered, and the school still confirms a delivery.',
  'kit_store.deliveries':
    'Deliveries in the kit store (MOD-g4bv), read for the platform. Owner, 2026-12-30: off stops new delivery orders only, and orders already paid are delivered as promised. Every order is delivered today, so off, no new order is made from the cart, a quote or a sponsor, and the store says ordering is paused; orders already placed can still be paid, cancelled, handed off and delivered.',
  'kit_store.checkout':
    'Checkout in the kit store (kit store KS-2, MOD-g4br), read for the platform, since an order is an adult’s own. Off, no new order is made from the cart, a quote or a sponsor; the store still shows kits and prices and adults can still ask for a quote; orders already placed can still be paid, cancelled, handed off and delivered.',
  'junior.voices':
    'Recorded voices in Junior stories (junior stories §5; MOD-g4ab), read for the platform: lines are filtered into cartoon voices and kept only on the phone. Off, the stories page has no microphone and records nothing new; lines already kept still play.',
  'parent_engagement.parent_badges':
    "Parent badges (parent engagement PE-18; MOD-g4aa), read for the platform, since a parent's badges are the parent's own. Off, no new badge is awarded and no badge note is sent; the account shows only badges already earned, which stay printable. What parents do meanwhile is kept, so badges earned while it was off are given at the next award once it is on again.",
  'community_projects.remixing':
    'Make my own version of a community project, credited to the original (MOD-g4h). Off, nothing new is marked as a remix; credits already given stay.',
  'inventory.consumable_alerts':
    'Running-low alerts when a consumable falls to its reorder level (IN-4).',
  'inventory.tools':
    'Tools: adult-only flags, sign out to an adult or a class and back in, overdue list (IN-5).',
  'inventory.reorder':
    'Reorder: a kit store basket or a shopping list from the items running low (IN-6).',
  'inventory.individual_stored':
    'Individual adults may keep My inventory on their account instead of only on their phone (IN-8). While off, lists already stored stay readable for export, moving to the phone and deletion.'
};

/**
 * Where each limit is enforced, and at which levels (MOD-25, MOD-32). A test fails when a limit
 * in the register has no entry here, or the service doesn't read it where this says. The screen
 * offers only these levels, so a value is never set where nothing reads it.
 */
export const ENFORCED: Record<
  string,
  { levels: readonly LimitLevel[]; file: string; find: RegExp }
> = {
  'ai_helper.questions_per_person_day': {
    levels: ['platform'],
    file: 'packages/db/migrations/0188_helper_limits.sql',
    find: /module_limit_value\('ai_helper\.questions_per_person_day'/
  },
  'ai_helper.questions_per_learner_class_day': {
    levels: ['platform', 'kind', 'organisation', 'unit'],
    file: 'packages/db/migrations/0188_helper_limits.sql',
    find: /'ai_helper\.questions_per_learner_class_day'/
  },
  'ai_helper.questions_platform_month': {
    levels: ['platform'],
    file: 'packages/db/migrations/0188_helper_limits.sql',
    find: /'ai_helper\.questions_platform_month'/
  },
  'ai_helper.rand_platform_month': {
    levels: ['platform'],
    file: 'packages/db/migrations/0188_helper_limits.sql',
    find: /'ai_helper\.rand_platform_month'/
  },
  'impact_reports.runs_per_organisation_day': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0573_store_deliveries_report_runs.sql',
    find: /public\.module_limit_value\('impact_reports\.runs_per_organisation_day', p_org\)/
  },
  'ai_helper.rand_per_organisation_month': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0572_helper_org_budget.sql',
    find: /public\.module_limit_value\('ai_helper\.rand_per_organisation_month', v_org\)/
  },
  'ai_helper_children.questions_per_child_day': {
    levels: ['platform', 'kind', 'organisation', 'unit'],
    file: 'packages/db/migrations/0188_helper_limits.sql',
    find: /'ai_helper_children\.questions_per_child_day'/
  },
  'ai_helper.questions_per_person_minute': {
    levels: ['platform'],
    file: 'packages/db/migrations/0543_helper_minute_limits.sql',
    find: /public\.module_limit_value\('ai_helper\.questions_per_person_minute'\)/
  },
  'ai_helper_children.questions_per_child_minute': {
    levels: ['platform', 'kind', 'organisation', 'unit'],
    file: 'packages/db/migrations/0543_helper_minute_limits.sql',
    find: /'ai_helper_children\.questions_per_child_minute',\s+c\.organisation_id, 'class', c\.id\)/
  },
  ...Object.fromEntries(
    ['whatsapp', 'sms', 'email'].map((ch) => [
      `parent_${ch}.messages_per_minute`,
      {
        levels: ['platform'] as const,
        file: 'packages/db/migrations/0549_channel_minute_limit.sql',
        find: /public\.module_limit_value\('parent_' \|\| p_channel::text \|\| '\.messages_per_minute'\)/
      }
    ])
  ),
  ...Object.fromEntries(
    ['whatsapp', 'sms'].map((ch) => [
      `parent_${ch}.messages_org_month`,
      {
        levels: ['platform', 'kind', 'organisation'] as const,
        file: 'packages/db/migrations/0547_channel_org_month_limit.sql',
        find: /'parent_' \|\| d\.channel::text \|\| '\.messages_org_month', o\.id\)/
      }
    ])
  ),
  ...Object.fromEntries(
    ['whatsapp', 'sms', 'email'].flatMap((ch) => [
      [
        `parent_${ch}.messages_platform_month`,
        {
          levels: ['platform'] as const,
          file: 'packages/db/migrations/0189_messaging_and_room_limits.sql',
          find: /'parent_' \|\| c\.channel::text \|\| '\.messages_platform_month'/
        }
      ],
      [
        `parent_${ch}.rand_platform_month`,
        {
          levels: ['platform'] as const,
          file: 'packages/db/migrations/0189_messaging_and_room_limits.sql',
          find: /'parent_' \|\| c\.channel::text \|\| '\.rand_platform_month'/
        }
      ]
    ])
  ),
  'parent_engagement.messages_per_parent_week': {
    levels: ['platform'],
    file: 'packages/db/migrations/0189_messaging_and_room_limits.sql',
    find: /'parent_engagement\.messages_per_parent_week'/
  },
  'kit_store.orders_per_person_day': {
    levels: ['platform'],
    file: 'packages/db/migrations/0201_kit_store_orders_limit.sql',
    find: /public\.module_limit_value\('kit_store\.orders_per_person_day'\)/
  },
  'competitions.entries_per_entrant': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0514_competition_entries_limit.sql',
    find: /public\.module_limit_value\('competitions\.entries_per_entrant', p_org\)/
  },
  'competitions.reruns_per_hour': {
    levels: ['platform'],
    file: 'packages/db/migrations/0515_competition_reruns_limit.sql',
    find: /public\.module_limit_value\('competitions\.reruns_per_hour'\)/
  },
  'community_projects.judge_runs_day': {
    levels: ['platform'],
    file: 'packages/db/migrations/0516_library_judge_runs_limit.sql',
    find: /public\.module_limit_value\('community_projects\.judge_runs_day'\)/
  },
  'accounts.teachers_per_organisation': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0538_allowances.sql',
    find: /public\.module_limit_value\('accounts\.teachers_per_organisation'/
  },
  'accounts.grades_per_organisation': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0538_allowances.sql',
    find: /public\.module_limit_value\('accounts\.grades_per_organisation'/
  },
  'accounts.teachers_per_grade': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0538_allowances.sql',
    find: /public\.module_limit_value\('accounts\.teachers_per_grade'/
  },
  'accounts.classes_per_teacher': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0538_allowances.sql',
    find: /public\.module_limit_value\('accounts\.classes_per_teacher'/
  },
  'accounts.learners_per_class': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0538_allowances.sql',
    find: /public\.module_limit_value\('accounts\.learners_per_class'/
  },
  'accounts.learners_per_organisation': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0538_allowances.sql',
    find: /public\.module_limit_value\('accounts\.learners_per_organisation'/
  },
  'competitions.teams_per_event': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0521_event_teams_limit.sql',
    find: /public\.module_limit_value\('competitions\.teams_per_event', p_org\)/
  },
  'competitions.events_at_once': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0519_events_at_once_limit.sql',
    find: /public\.module_limit_value\('competitions\.events_at_once', p_org\)/
  },
  'community_projects.shares_per_week': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0522_library_shares_week_limit.sql',
    find: /public\.module_limit_value\('community_projects\.shares_per_week', p_org\)/
  },
  'build_together.rooms_at_once': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0530_rooms_at_once_limit.sql',
    find: /public\.module_limit_value\('build_together\.rooms_at_once', p_org\)/
  },
  'build_together.people_per_room': {
    levels: ['platform', 'kind', 'organisation', 'unit'],
    file: 'packages/db/migrations/0189_messaging_and_room_limits.sql',
    find: /'build_together\.people_per_room'/
  },
  'build_together.learners_per_room': {
    levels: ['platform', 'kind', 'organisation', 'unit'],
    file: 'packages/db/migrations/0189_messaging_and_room_limits.sql',
    find: /'build_together\.learners_per_room'/
  },
  'build_together.room_minutes': {
    levels: ['platform', 'kind', 'organisation', 'unit'],
    file: 'packages/db/migrations/0200_room_length.sql',
    find: /'build_together\.room_minutes'/
  },
  'build_together_voice.minutes_per_room': {
    levels: ['platform', 'kind', 'organisation', 'unit'],
    file: 'packages/db/migrations/0258_build_together_voice.sql',
    find: /'build_together_voice\.minutes_per_room'/
  },
  'build_together_voice.child_minutes_day': {
    levels: ['platform'],
    file: 'packages/db/migrations/0259_children_voice.sql',
    find: /'build_together_voice\.child_minutes_day'/
  },
  'submissions.video_seconds': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0541_video_length_limit.sql',
    find: /public\.module_limit_value\('submissions\.video_seconds', o\.id\)/
  },
  'submissions.storage_per_organisation': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0542_organisation_storage_limit.sql',
    find: /public\.module_limit_value\('submissions\.storage_per_organisation', v_org\)/
  },
  'submissions.photos_per_hand_in': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0546_photos_per_hand_in_limit.sql',
    find: /public\.module_limit_value\('submissions\.photos_per_hand_in', o\.id\)/
  },
  'submissions.file_bytes': {
    levels: [],
    file: 'apps/files/src/handler.ts',
    find: /export const MAX_BYTES = 204_800;/
  },
  'live_sessions.people_per_session': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0529_live_session_limits.sql',
    find: /public\.module_limit_value\('live_sessions\.people_per_session', p_org\)/
  },
  'live_sessions.sessions_at_once': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0529_live_session_limits.sql',
    find: /public\.module_limit_value\('live_sessions\.sessions_at_once', p_org\)/
  },
  'live_sessions.session_minutes': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0529_live_session_limits.sql',
    find: /public\.module_limit_value\('live_sessions\.session_minutes', p_org\)/
  },
  'ai_moderator.moderations_per_term': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0531_ai_moderations_term_limit.sql',
    find: /public\.module_limit_value\('ai_moderator\.moderations_per_term', p_org\)/
  },
  'newsletter.issues_per_month': {
    levels: ['platform'],
    file: 'packages/db/migrations/0532_newsletter_issues_month_limit.sql',
    find: /public\.module_limit_value\('newsletter\.issues_per_month'\)/
  },
  'ai_drafting.drafts_per_month': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0540_foundation_drafting_limits.sql',
    find: /public\.module_limit_value\('ai_drafting\.drafts_per_month', p_org\)/
  },
  'ai_drafting.rand_per_month': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0540_foundation_drafting_limits.sql',
    find: /public\.module_limit_value\('ai_drafting\.rand_per_month', p_org\)/
  },
  'certificates.per_day': {
    levels: ['platform', 'kind', 'organisation'],
    file: 'packages/db/migrations/0548_certificates_per_day_limit.sql',
    find: /public\.module_limit_value\('certificates\.per_day', v_org\)/
  },
  'electronics_lab.volts': {
    levels: [],
    file: 'packages/circuit/src/parts.ts',
    find: /export const MAX_VOLTS = 6;/
  },
  'electronics_lab.parts_per_circuit': {
    levels: [],
    file: 'packages/circuit/src/model.ts',
    find: /export const LIMITS = \{ parts: 40, wires: 120 \} as const;/
  },
  'live_sessions.top_quality': {
    levels: [],
    file: 'packages/live/src/policy.ts',
    find: /maxQuality: 720,\n {2}dataSaverForced: false/
  },
  'live_sessions.saver_top_quality': {
    levels: [],
    file: 'packages/live/src/policy.ts',
    find: /const mainQuality = saver \? lower\(sized, 360\) : sized;/
  },
  'live_sessions.saver_least_quality': {
    levels: [],
    file: 'packages/live/src/policy.ts',
    find: /export const QUALITIES: readonly Quality\[\] = \[180, 360, 720\];/
  },
  'junior.voice_seconds': {
    levels: [],
    file: 'apps/web/src/junior/voices.ts',
    find: /export const MAX_MS = 5000;/
  },
  'impact_reports.min_group': {
    levels: ['platform'],
    file: 'packages/db/migrations/0040_reports.sql',
    find: /select min_group from public\.report_settings/
  }
};

/** A cap whose platform value is kept on its own screen (MOD-31), and that screen. */
export function ownScreen(l: LimitDef): { href: string; label: string } | null {
  if (l.source.startsWith('helper_settings')) return { href: '/helper/', label: 'AI helper' };
  if (l.source.startsWith('channel_settings') || l.source.startsWith('notify_settings'))
    return { href: '/communications/', label: 'Communications → Channels' };
  if (l.source.startsWith('report_settings')) return { href: '/reports/', label: 'Reports' };
  return null;
}

/** A limit is fixed when its floor and ceiling are the same: nothing to set. */
export const isFixed = (l: LimitDef): boolean => l.floor === l.ceiling;

/** The levels the screen offers for a limit: enforced, in the register, and not the own screen. */
export function settableLevels(l: LimitDef): LimitLevel[] {
  if (isFixed(l)) return [];
  const enforced = ENFORCED[l.id]?.levels ?? [];
  return l.levels.filter(
    (lv) => lv !== 'unit' && enforced.includes(lv) && !(lv === 'platform' && ownScreen(l) !== null)
  );
}

const UNIT_WORDS: Record<LimitDef['unit'], string> = {
  count: '',
  cents: '',
  bytes: 'bytes',
  seconds: 'seconds',
  minutes: 'minutes',
  people: 'people',
  volts: 'V',
  pixels: 'p'
};

/** A limit's value in words: rand for cents, KB for bytes. */
export function formatLimit(l: LimitDef, v: number | null | undefined): string {
  if (v === null || v === undefined) return '—';
  if (l.unit === 'cents') return `R${(v / 100).toFixed(2)}`;
  if (l.unit === 'bytes') return `${Math.round(v / 1024)} KB`;
  if (l.unit === 'pixels') return `${v}p`;
  if (l.id === 'impact_reports.min_group' || v >= 2_147_483_647) return `${v} or more`;
  return `${v}${UNIT_WORDS[l.unit] ? ` ${UNIT_WORDS[l.unit]}` : ''}`;
}

/** The bounds a level may set, in words (MOD-23). */
export function boundsWords(l: LimitDef): string {
  const lo = formatLimit(l, l.floor);
  const hi = l.ceiling >= 2_147_483_647 ? 'no top' : formatLimit(l, l.ceiling);
  const safety = l.safety
    ? ` Safety: never ${l.direction === 'max' ? 'above' : 'below'} ${formatLimit(l, l.default)}.`
    : '';
  return `Between ${lo} and ${hi}.${safety}`;
}

/**
 * The value typed on the form: rand (to the cent) for cents, a whole number otherwise. Returns
 * the value in the limit's unit, or why it can't be used.
 */
export function parseLimitValue(
  l: LimitDef,
  text: string
): { value: number; problem: null } | { value: null; problem: string } {
  const t = text.trim().replace(/^R\s*/i, '').replace(/\s/g, '');
  if (l.unit === 'cents') {
    if (!/^\d+(\.\d{1,2})?$/.test(t)) return { value: null, problem: 'Give an amount in rand.' };
    return { value: Math.round(Number(t) * 100), problem: null };
  }
  if (!/^\d+$/.test(t)) return { value: null, problem: 'Give a whole number.' };
  return { value: Number(t), problem: null };
}

/** Why a level can't set this value (the database checks it again), or null. */
export function valueProblem(
  l: LimitDef,
  value: number,
  level: LimitLevel,
  above: number | null
): string | null {
  if (!settableLevels(l).includes(level)) return 'This limit isn’t set at this level here.';
  const p = limitValueProblem(l, value, level, above);
  if (!p) return null;
  if (p.startsWith('between')) return boundsWords(l);
  if (p.includes('safety')) return 'A safety limit can only be tightened.';
  if (p.includes('above')) return `No looser than the level above (${formatLimit(l, above)}).`;
  return p;
}

/** The preview the database gives before a change (migration 0190). */
export interface LimitPreview {
  organisations: number;
  set_now: number | null;
  above: number | null;
  now: number | null;
}

/**
 * A change needs a second confirm (MOD-28) when it could cut off people using the feature now (a
 * value tighter than the one in use) and reaches more than one organisation, or when it tightens
 * the platform's value at all.
 */
export function limitNeedsSecondConfirm(
  l: LimitDef,
  value: number | null,
  level: LimitLevel,
  p: LimitPreview
): boolean {
  if (value === null || p.now === null) return false;
  const tightens = l.direction === 'max' ? value < p.now : value > p.now;
  return tightens && (level === 'platform' || p.organisations > 1);
}

/** One row of use against a limit (migration 0191): the platform, or one organisation. */
export interface LimitUsage {
  limit_id: string;
  organisation_id: string | null;
  used: number;
  cap: number;
}

/** Where a use stands (MOD-27): warned at 80%, full at 100%; a cap of 0 is a channel that is off. */
export type UsageState = 'ok' | 'warn' | 'full' | 'off';

export function usageState(used: number, cap: number): UsageState {
  if (cap <= 0) return used > 0 ? 'full' : 'off';
  if (used >= cap) return 'full';
  return used * 100 >= cap * 80 ? 'warn' : 'ok';
}

/** A use in words: "17000 of 20000 (85%)", with rand for spend. */
export function usageWords(u: LimitUsage): string {
  const l = LIMIT_BY_ID.get(u.limit_id);
  const f = (v: number) => (l ? formatLimit(l, v) : String(v));
  if (u.cap <= 0) return `${f(u.used)} (off: no cap set)`;
  return `${f(u.used)} of ${f(u.cap)} (${Math.floor((u.used * 100) / u.cap)}%)`;
}

/** What the busiest row measures, for the words beside it. */
export const USE_WHAT: Record<string, string> = {
  'ai_helper.questions_per_learner_class_day': 'the busiest class today',
  'build_together.people_per_room': 'the fullest room in the last 7 days'
};

/** The uses to warn about (MOD-27): full first, then at 80%, numbers parsed. */
export function usageWarnings(rows: readonly Record<string, unknown>[]): LimitUsage[] {
  const order: Record<UsageState, number> = { full: 0, warn: 1, ok: 2, off: 3 };
  return rows
    .map((r) => ({
      limit_id: String(r.limit_id),
      organisation_id: r.organisation_id ? String(r.organisation_id) : null,
      used: Number(r.used),
      cap: Number(r.cap)
    }))
    .filter((u) => {
      const s = usageState(u.used, u.cap);
      return s === 'full' || s === 'warn';
    })
    .sort((a, b) => order[usageState(a.used, a.cap)] - order[usageState(b.used, b.cap)]);
}
