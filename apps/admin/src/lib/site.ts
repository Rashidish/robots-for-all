// Configuration → Site (docs/specs/back-office.md §6.7): turn the form into a checked
// content/site/settings.json, ready for a pull request. Same checks as the public build.
import { prettyJson } from '../../../../packages/settings/src/json';
import {
  checkSettings,
  FEATURES,
  TRIES_DEFAULT,
  type SettingsProblem
} from '../../../../packages/settings/src/site';

export const SITE_SETTINGS_PATH = 'content/site/settings.json';

/** Names of the switches as admins see them. */
export const FEATURE_LABELS: Record<(typeof FEATURES)[number], string> = {
  robot_world: 'Robot tab in the code editor (robot worlds and courses)',
  print_course: 'Print course button',
  seasons: 'Seasons (grouping and banner in the Robot tab)',
  send_to_microbit: 'Send to micro:bit button',
  accounts: 'Accounts: sign-in, classes and progress (M5)',
  ai_helper:
    'AI helper panel on the home page and lesson pages (M6; also switch it on in AI → Helper settings)',
  counting: 'Impact counters: anonymous print counts and “I taught this” on lesson pages',
  sponsors: 'Sponsors on official competition and results pages (CPT-7)',
  prizes: 'Prizes on competition pages, with hand-over by schools and clubs (CPT-7)',
  parent_channels:
    'Parents can choose WhatsApp, SMS or email for the weekly question (PE-b; after the lawyer signs off the opt-in wording)',
  formal_assessment:
    'Formal assessment for schools: the compliance statement and the principal’s opt-ins (ASM-3; after the lawyer signs off the statement)',
  guest_teams:
    'Guest teams without accounts: the registration page and the organiser’s guest panel (EV-c; the server also needs the guest_teams legal switch)',
  store:
    'Kit store for adults: store pages, cart, quotes and “Get this as a kit” links (KS-a; the server also needs the kit_store legal switch)',
  newsletter:
    'Newsletter sign-up for adults by email on /newsletter/ (NL-a2a; the server also needs the newsletter_subscriptions legal switch)',
  projects:
    'Community project library share screens on /projects/mine/ (PL-a3; learners also need the community_projects_children legal switch)',
  project_kits:
    'Community projects: “Get the parts as a kit” when every part of a project is in a kit (PL-d4; shows only while the kit store is on too)',
  foundations:
    'Foundation console on /foundation/ for foundations and NGOs (FO-a2; the server also needs the foundations legal switch)',
  badge_wall:
    'Badge wall: next badges and the glow on My page, and the child’s wall for parents (BW-11; off leaves a plain list of badges)',
  class_wall: 'Class badge wall in the teacher’s console, with projector mode (BW-11)',
  posters: 'Badge posters printed from the phone and the parent’s saved picture (BW-11)',
  read_to_me:
    'Read to me: the phone’s voice reads Cyber topics aloud, lighting up each word (CY-6)',
  narration:
    'Recorded narration for Read to me, played before the phone’s voice (only reviewed recordings; CY-7)',
  live_sessions:
    'Live help sessions pages on /live/ (LS-3b; needs accounts on; the server also needs the live_sessions legal switch)',
  inventory:
    'Inventory pages for adults: kits, parts and consumables (IN-13; needs accounts on; the server also checks the inventory module)',
  inventory_alerts: 'Inventory running-low alerts for consumables (IN-4)',
  inventory_stored:
    'My inventory stored by Robots For All for individual adults who choose it (IN-8)',
  inventory_tools: 'Inventory tools: sign out to an adult or a class, overdue list (IN-5)',
  inventory_reorder: 'Inventory reorder: kit store basket or shopping list from low items (IN-6)',
  voice:
    'Voice: the shared Read to me player everywhere it is offered (VO-11; organisations can hide it for their members)',
  voice_lessons: 'Read to me on lesson pages: the safety notes, then each step (VO-d1)',
  voice_home:
    'Read to me for parents: Try at home pages (VO-d2a) and Listen on the weekly question in the inbox (VO-d2b)',
  voice_topics: 'Read to me on Machines and Electronics topics: how it works, read aloud (VO-d3)',
  voice_courses: 'Read to me on teacher course modules, to listen to offline (VO-d4)',
  voice_events:
    'Spoken countdowns on the competition big screen (VO-d5) and Read aloud on event passes, My event and Follow (EV-VA-c)',
  lab_saving: 'My circuits saved on the phone in the electronics lab (MOD-g4e)',
  lab_hand_in: 'Circuits from the electronics lab handed in with lesson work (MOD-g4e)',
  cert_check: 'The public certificate check page, /verify/ (MOD-g4f)',
  guides:
    'How-to guides in the tools: Help, How do I…? and the tour (GD-13; the tools work without them)',
  guides_tour: 'The first-time tour when someone opens a tool on a phone for the first time (GD-3)',
  guides_hints:
    'The small ? on each panel of a tool: one line, then Show me opens the walkthrough (GD-5)',
  guides_counts:
    'Anonymous counts of guides opened, finished and skipped, per tool and step; the back office shows groups of 10 or more (GD-12)',
  ai_lab:
    'AI Lab: the /ai/ tab, its home tile, lessons and blocks (AI-3; off until its trainers are in)',
  open_designs:
    'Open designs library: /open-designs/ pages, free use only and never for paying partners (OD-4, OD-5; off until the lawyer signs off; the server checks the open_designs legal switch too)',
  nuggets:
    'Nuggets: /nuggets/, short challenges with one goal, and their three goals in the code editor (NG-50; off until the first Nuggets are reviewed)',
  nuggets_builder:
    "The Nugget builder (NG-7): a class's teachers and coaches make Nuggets for their own class in the class console, and its learners find them on /nuggets/ (off, the builder and the class's Nuggets are hidden; Nuggets already made stay)",
  junior: 'The Junior tab for Grades R–2: /junior/, its home tile and Junior lessons (AI-3, JT-1)',
  junior_stories: 'Junior Stories: characters act out a story on a scene (MOD-g4c)',
  use_counts:
    'Devices, lesson and tool use and learning actions counted anonymously from phones (impact reporting IR-8a; off until the lawyer signs off; the use_counts legal switch is checked by the server too)',
  caps_page:
    'The CAPS reference page /caps/ and its links (owner, 2026-12-17: off until further notice; off hides it on the drafts preview too)',
  answer_sheets: 'Answer sheets: the printable sheet link on each lesson page (MOD-g4d)',
  access_tiers:
    'Access tiers: signed out, the first few of each library (how many is set below), then Register free to keep going (AP-a1; turn on with accounts; the server part comes with AP-a3b)',
  whatsapp_code:
    'Adults get their one-time code by WhatsApp as well as email (AP-b4a; turn on once Meta approves the authentication template and the Send SMS hook is set in Supabase; see docs/deploy.md §11 step 10)',
  badge_sharing:
    'Parents share a badge on its public page /badge/ (MOD-g4g; off, the page and the Share button go and the server refuses; existing shares come back when it is on again)',
  project_remix:
    'Make my own version of a community project (MOD-g4h; off, the remix buttons go and the server marks nothing new as a remix; credits already given stay)',
  weekly_question:
    'The weekly question to parents (MOD-g4i; off, the notify service writes no new weekly question and the parent account says so; badge notices and other messages still go)',
  try_at_home:
    'Try at home pages for families (MOD-g4j; off, /home/<lesson>/ says so, the lesson, Cyber talk kit and inbox links go and the server takes no Home builder tick)',
  collect:
    'Collect mode, /collect/ (MOD-g4l; off, the page says so, the class Collect link goes and the database refuses new Collect hand-ins; learners still hand in their own work)',
  submission_photos:
    "Photos in learners' own hand-ins (MOD-g4aj; off, a lesson's or school task's hand-in asks for no photos and the database takes none; photos already in stay, and Collect keeps its own)",
  submission_video:
    "Short video hand-ins (MOD-g4al; off, the phone is told video isn't allowed and asks for photos, and the database takes no new clip; clips already in stay. The video legal switch, the video settings and parent consent still apply)",
  course_certificates:
    'Teacher course certificates (MOD-g4m; off, the course page says so and the database makes no new certificate code; codes already given still check)',
  competition_views:
    'Anonymous view counts of competitions, leaderboards and results (MOD-g4k; off, the page sends nothing and the server counts nothing new; counts already made stay)',
  where_to_buy:
    'Where to buy links on lesson, recipe and class kit pages (MOD-g4o; off, no shop link is shown; prices and stand-ins stay)',
  class_kits:
    'The class kit page, /kit/ (MOD-g4o; off, the page says so and the Make a class kit links go)',
  price_list:
    "Prices from the parts catalogue on lesson, recipe, class kit, Try it print and lab wiring pages (MOD-g4aq; off, parts and stand-ins are listed with no price or total; the lesson's own cost estimate and the For You cost filter stay)",
  sa_sams:
    'The SA-SAMS capture sheet in the markbook (MOD-g4p; off, its button goes and the database gives no rows for it; the record sheet stays)',
  newsletter_child:
    "The newsletter's child edition on News for learners (MOD-g4q; off, a learner's News says so and the database gives learners no issues; the adult edition carries on)",
  sace_points:
    'SACE PD points for teacher courses (MOD-g4r; off, the course page takes no new SACE number and the monthly SACE export gives no rows; saved numbers stay and can be removed)',
  impact_page:
    'The public impact page, /impact/ (MOD-g4s; off, the page says so and shows no figures, and the footer link goes; reports in the back office stay)',
  project_sharing:
    'Sharing to the community project library (MOD-g4t; off, My projects has no Share button and the database takes no new share; projects already shared stay)',
  room_pictures:
    'Build together picture messages (MOD-g4u; off, the room drops them and the phone hides them; the database reads it per organisation and class too)',
  room_swap:
    'Build together Ask for control and Pass (MOD-g4v; off, whoever drives keeps driving until they leave; a teacher, coach or parent can still take control)',
  family_rooms:
    'Build together in family groups (MOD-g4w; off, families have no rooms and open family rooms end within 20 seconds; nothing is deleted)',
  live_hand:
    'Raising a hand in a live help session (MOD-g4x; off, the Raise my hand button goes and the coach sees no raised hands; questions carry on; the database reads it per organisation too)',
  python_write_build:
    "The Python pathway's Write and Build stages (MOD-g4y; off, a stage 3 or 4 lesson's page says so in place of its Open in the editor link; the lesson's words and saved programs stay)",
  sponsor_kits:
    'Sponsor a kit for a no-fee school (MOD-g4z; off, the store hides its sponsor link and the request form, /sponsor/kits/ says so, and the database takes no new request or sponsor; orders already placed carry on; read per school too)',
  junior_voices:
    'Recorded voices in Junior stories (MOD-g4ab; off, the stories page has no microphone; cartoon lines already kept on a phone stay and still play)',
  parent_badges:
    "Parent badges (MOD-g4aa; off, no new parent badge is awarded and the parent's account shows only badges already earned; nothing is deleted)",
  project_reactions:
    "Reactions on community projects (MOD-g4ac; off, a project's page has no 🙂 button and the database takes no new or changed reaction; reactions and counts already given stay)",
  cert_names:
    "Names on certificates (MOD-g4ad; off, badge certificates, badge cards and the named poster print with a blank name line; the parent's account says so and stored names stay)",
  helper_faq:
    "The AI helper's Common questions (MOD-g4ae; off, the helper panel on lesson pages has no Common questions, the helper serves and drafts none; stored answers and their votes stay)",
  helper_home:
    "Asking the AI helper from the adult's home page (MOD-g4af; off, the account page has no helper button and the helper refuses questions not on a lesson page; lesson pages carry on)",
  teacher_learners:
    'Teachers creating learner accounts (MOD-g4ag; off, the class page has no Add learners form and the database makes no new enrolment request; requests already sent can still be confirmed)',
  parent_learners:
    "Parents creating accounts for a new child (MOD-g4ah; off, the enrolment link and family groups take no new child; parents still link a child they have and confirm a school's request)",
  class_names:
    'Nicknames shown to classmates on the class-code sign-in, /class/ (MOD-g4ak; off, typing a class code lists no names and learners sign in with their robot name or pictures; nicknames stay and teachers and parents still see them)',
  project_ai_publish:
    "The AI judge publishing community projects by itself (MOD-g4ap; after the owner's kill switch; off, the judge is handed no share and publishes nothing, shares wait and My projects says checks are paused)",
  big_screen:
    'The competition big screen, /competitions/screen/ (MOD-g4ar; off, the page says so and loads nothing, and the event day and staff pass links to it go; the event day, judging and results carry on)',
  event_branding:
    "The branding of outside organisations on their events (MOD-g4as; off, events show as ours, the organiser's Branding panel goes and certificates print in our design; a foundation's own branding carries on and nothing is deleted)",
  helper_lessons:
    "Adults asking the AI helper on lesson pages (MOD-g4am; off, the helper refuses an adult's question on a lesson page and says to ask from the account page; children and Common questions carry on)",
  school_moderation:
    'Moderation by people at school and moderator links (MOD-g4ai; off, no new moderation is started and no new moderator link is made; open moderations, links already given and sign-off carry on)',
  newsletter_email:
    'The newsletter by email (MOD-g4an; off, /newsletter/ offers no email sign-up, the database takes no new email subscriber and no confirmation, issue or alert goes by email; subscribers stay and News in the app carries on)',
  newsletter_whatsapp:
    'The newsletter on WhatsApp (MOD-g4ao; off, /newsletter/ offers no WhatsApp sign-up, the database takes no new WhatsApp subscriber and no confirmation, issue or alert goes on WhatsApp; subscribers stay and STOP still works)',
  home_featured_makers:
    "The home page's featured makers strip, shown by school and team (landing page LP-10; off until the owner records the lawyer's answer on lawyer review §3.22; never a child's name)",
  store_deliveries:
    'Deliveries in the kit store (MOD-g4bv; every order is delivered, so off, the store says ordering is paused and the database makes no new order or sponsor order; orders already paid are still handed off and delivered)',
  store_checkout:
    'Checkout in the kit store (MOD-g4br; off, the store hides Check out and Order this quote, /store/checkout/ and /sponsor/kits/ say paying is paused and the database makes no new order or sponsor order; quotes, orders already placed, their payment and delivery carry on)',
  competitions:
    'Competitions pages, links and event pages (CPT-8; needs accounts on; each kind of competition, who may organise and each organisation are switched on the Competition switches page, which the server checks)'
};

/** The settings file from the form's fields; problems are listed, nothing is thrown. */
export function settingsFromForm(form: FormData): { text: string; problems: SettingsProblem[] } {
  const field = (k: string) => String(form.get(k) ?? '').trim();
  const link = field('link');
  const announcement =
    form.get('banner') === 'on'
      ? {
          from: field('from'),
          to: field('to'),
          text: { en: field('text_en') },
          ...(link ? { link } : {})
        }
      : null;
  const features = Object.fromEntries(FEATURES.map((f) => [f, form.get(`feature_${f}`) === 'on']));
  // Access tiers AP-a3a: how many of each library a signed-out visitor may try. Left empty, the
  // default; anything else is kept as typed so the check names the problem.
  const triesField = field('tries');
  const tries =
    triesField === '' ? TRIES_DEFAULT : /^\d+$/.test(triesField) ? Number(triesField) : triesField;
  const spec = { announcement, features, tries };
  return { text: prettyJson(spec), problems: checkSettings(spec) };
}
