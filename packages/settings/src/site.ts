// Site settings (docs/specs/back-office.md §6.7): content/site/settings.json, changed from the
// back office through a pull request and built into the static site. One check for both: the
// public build fails on a bad file, and the back office refuses to send one.

/** Parts of the public site that can be switched off. Off hides the part; nothing is deleted. */
export const FEATURES = [
  'robot_world',
  'print_course',
  'seasons',
  'send_to_microbit',
  // M5: sign-in, classes and progress (off until the owner opens them; the drafts preview shows them).
  'accounts',
  // M6: the AI helper panel (off until the owner opens it; its own kill switch is in the database).
  'ai_helper',
  // Impact reporting IR-2: the anonymous print counter and "I taught this" (spec §4.2, §9).
  'counting',
  // Competitions CPT-7 (spec §4.6): sponsors on official competitions and prizes (off until the
  // owner opens them).
  'sponsors',
  'prizes',
  // Parent engagement PE-b: choosing WhatsApp, SMS or email for the weekly question (off until the
  // lawyer signs off the opt-in wording and the providers; the in-app inbox works without it).
  'parent_channels',
  // Assessment ASM-3a: formal enrolment for schools (off until the lawyer signs off the school
  // compliance statement and the data-processing agreement, lawyer review §3.2).
  'formal_assessment',
  // Event builder EV-c: guest teams without accounts (the registration page and the organiser's
  // guest panel; off until the lawyer signs off, like the guest_teams legal switch the server checks).
  'guest_teams',
  // Kit store KS-a: the store pages, cart and "Get this as a kit" links for adults (off until the
  // lawyer signs off the checkout wording, like the kit_store legal switch the server checks).
  'store',
  // Newsletter NL-a2a: the /newsletter/ sign-up page for adults (off until the lawyer signs off the
  // opt-in wording, like the newsletter_subscriptions legal switch the server checks).
  'newsletter',
  // Community project library PL-a3: the share screens on /projects/mine/ (learners also need the
  // community_projects_children legal switch, which the server checks).
  'projects',
  // Project library PL-d4: "Get the parts as a kit" on a project's page when every part is in a kit
  // (revenue; off). Shows only while the store is on too (the server's kit_store legal switch).
  'project_kits',
  // Foundations FO-a2: the Foundation console on /foundation/ (off until the lawyer signs off the
  // licence template, like the foundations legal switch the server checks).
  'foundations',
  // Competitions CPT-8 (spec §4.7, CP-36): the competitions pages, links and event pages (off on
  // the live site; each kind, who may organise and each organisation have their own switches in
  // the database, which the server checks).
  'competitions',
  // Badge wall BW-c2 (spec BW-11): the learner's and the parent's badge wall, the class wall in the
  // teacher's console, and the printed posters; sub-switches of the certificates module, on.
  'badge_wall',
  'class_wall',
  'posters',
  // Cyber CY-b1 (spec CY-6, CY-14): Read to me, the device's voice reading a Cyber topic aloud with
  // each word lit up; a sub-switch of the libraries module, on.
  'read_to_me',
  // Cyber CY-b2 (spec CY-7, CY-14): reviewed recorded narration plays before the device's voice;
  // a sub-switch of the libraries module, on (only narration a person has listened to is built).
  'narration',
  // Live help sessions LS-3b (spec docs/specs/live-sessions.md): the /live/ pages (off until the
  // lawyer signs off coach verification, like the live_sessions legal switch the server checks).
  'live_sessions',
  // Inventory IN-a1 (spec docs/specs/inventory.md IN-13): the inventory pages (off until the owner
  // opens them; the server checks the inventory module), and its running-low alerts, on.
  'inventory',
  'inventory_alerts',
  // IN-c2 (IN-8, IN-13): individual adults may keep My inventory on their account; off until the
  // owner opens it (the server checks the inventory.individual_stored sub-switch).
  'inventory_stored',
  // IN-b2 (IN-5): tools signed out to an adult or a class, on (the server checks inventory.tools).
  'inventory_tools',
  // IN-b3 (IN-6): reorder from the items running low, on (the server checks inventory.reorder).
  'inventory_reorder',
  // Voice VO-11 (docs/specs/voice.md): the shared Read to me player, on (the phone's own voice is
  // free and offline); the voice module is also switched per organisation.
  'voice',
  // VO-d1 (VO-11): Read to me on lesson pages (safety notes, then each step); a sub-switch of the
  // voice module, on.
  'voice_lessons',
  // VO-d2a, VO-d2b (VO-11): Read to me for parents, on Try at home pages (the question, then the
  // steps) and Listen on the weekly question in the inbox; a sub-switch of the voice module, on.
  'voice_home',
  // VO-d3 (VO-11): Read to me on Machines and Electronics topics (how it works, read aloud); a
  // sub-switch of the voice module, on.
  'voice_topics',
  // Modules MOD-g4c (§5.8): Junior's Stories, a sub-switch of the Junior module, on.
  'junior_stories',
  // Modules MOD-g4d (§5.8): the lesson page's answer sheet link, a sub-switch of the lessons
  // module, on (sheets already printed keep their codes).
  'answer_sheets',
  // VO-d4 (VO-11): Read to me on teacher course modules; a sub-switch of the voice module, on.
  'voice_courses',
  // VO-d5 (VO-11): spoken countdowns on the competition big screen; a sub-switch of the voice
  // module, on.
  'voice_events',
  // Modules MOD-g4e (§5.8): the electronics lab's sub-switches, on. Saving: My circuits on the
  // phone. Hand in: a lesson's hand-in asks for a circuit from the lab.
  'lab_saving',
  'lab_hand_in',
  // Modules MOD-g4f (§5.8): the public certificate check page (/verify/), a sub-switch of the
  // certificates module, on.
  'cert_check',
  // Guides GD-13 (docs/specs/guides.md): how-to guides in the tools, and the first-time tour.
  'guides',
  'guides_tour',
  // Guides GD-5: the ? hints on a tool's panels, with Show me.
  'guides_hints',
  // Guides GD-12: anonymous counts of guides opened, finished and skipped (migration 0269).
  'guides_counts',
  // The teachers' CAPS reference page /caps/ and its links (owner, 2026-12-17: blocked until
  // further notice, on the live site and the drafts preview alike).
  'caps_page',
  // AI Lab AI-3 (docs/specs/ai-lab.md): the AI Lab tab, its home tile, lessons and blocks (the
  // ai_lab module's platform switch on the site; off until its trainers are in), and the Junior
  // tab's (the junior module's; on).
  'ai_lab',
  'junior',
  // Nuggets NG-50 (docs/specs/nuggets.md): the /nuggets/ pages and the Nugget goals in the code
  // editor (the nuggets module's platform switch on the site; off until the first Nuggets are
  // reviewed; the drafts preview shows them).
  'nuggets',
  // NG-h1 (NG-7): the Nugget builder in the class console and the class's own Nuggets on
  // /nuggets/ (the nuggets_builder module's platform switch on the site; off).
  'nuggets_builder',
  // Open designs OD-4 (docs/specs/open-designs.md): the library pages /open-designs/ (the
  // open_designs module's platform switch on the site; off until the lawyer signs off). The
  // public register /open-designs/register/ is always on.
  'open_designs',
  // Impact reporting IR-8a (migration 0345): devices, lesson and tool use and learning actions,
  // counted anonymously from the phone (a sub-switch of the lessons module; off until the lawyer
  // signs off §3.12, like the use_counts legal switch the server checks).
  'use_counts',
  // Access tiers AP-a1 (docs/specs/access-and-profile.md AP-1 to AP-5): signed out, the first 5 of
  // each library, then Register free to keep going; a sub-switch of the accounts module, off until
  // the owner opens accounts (the drafts site previews it with the owner's flag).
  'access_tiers',
  // Access and profile AP-b4a (migration 0398): adults may get their one-time code by WhatsApp;
  // a sub-switch of the accounts module, off until Meta approves the authentication template and
  // phone sign-in is set up in Supabase (docs/deploy.md §11 step 10).
  'whatsapp_code',
  // Modules MOD-g4g (§5.8): sharing a parent badge on its public page (/badge/?c=), a sub-switch
  // of the parent engagement module, on. Off, nothing is shared or shown; no share is deleted.
  'badge_sharing',
  // Modules MOD-g4h (§5.8): Make my own version in the community project library (PL-7), a
  // sub-switch of the community projects module, on. Off, nothing new is marked as a remix;
  // credits already given stay.
  'project_remix',
  // Modules MOD-g4i (§5.8): the weekly question to parents (PE-2), a sub-switch of the parent
  // engagement module, on. Off, the notify service writes no new weekly question; badge notices
  // and other messages still go.
  'weekly_question',
  // Modules MOD-g4j (§5.8): Try at home pages for families (/home/<lesson>/, PE-1), a sub-switch
  // of the parent engagement module, on. Off, the pages say so, their links go and the server
  // takes no Home builder tick; ticks and badges already given stay.
  'try_at_home',
  // Modules MOD-g4l (§5.8): Collect mode (/collect/, submissions §4.2), a sub-switch of the
  // submissions module, on. Off, the page says so, the class's Collect link goes and the database
  // refuses new Collect hand-ins; learners still hand in their own work.
  'collect',
  // Modules MOD-g4m (§5.8): teacher course certificates (TPD-2), a sub-switch of the teacher
  // courses module, on. Off, the course page says so and the database makes no new certificate
  // code; codes already given still check on /verify/.
  'course_certificates',
  // Modules MOD-g4k (§5.8): anonymous view counts of competitions (CPT-6), a sub-switch of the
  // competitions module, on. Off, nothing new is counted; counts already made stay.
  'competition_views',
  // Modules MOD-g4o (§5.8): the Where to buy links on lesson, recipe and class kit pages
  // (robot-parts-next §2.6), the where_to_buy module's platform switch, on. Off, no shop link is
  // shown; prices and stand-ins stay.
  'where_to_buy',
  // Modules MOD-g4o (§5.8): the class kit page /kit/ (robot-parts-next §2.3), the class_kits
  // module's platform switch, on. Off, the page says so and the links to it go.
  'class_kits',
  // Modules MOD-g4aq (§5.8): the parts catalogue's rand ranges and totals on lesson, recipe, class
  // kit, Try it print and lab wiring pages (robot-parts-next §2.2), the price_list module's
  // platform switch, on. Off, the parts and their stand-ins are listed with no price or total.
  'price_list',
  // Modules MOD-g4p (§5.8): the SA-SAMS capture sheet (assessment §4.6), a sub-switch of the
  // formal assessment module, on. Off, the markbook hides it and the database gives no rows for
  // it; the record sheet stays.
  'sa_sams',
  // Modules MOD-g4q (§5.8): the newsletter's child edition (newsletter spec NL-0), a sub-switch of
  // the newsletter module, on. Off, a learner's News says so and the database gives learners no
  // issues; the adult edition carries on.
  'newsletter_child',
  // Modules MOD-g4r (§5.8): SACE PD points for teacher courses (teacher PD PD-9), a sub-switch of
  // the teacher courses module, on. Off, the course page takes no new SACE number and the monthly
  // SACE export gives no rows; numbers already saved stay the teacher's to remove.
  'sace_points',
  // Modules MOD-g4s (§5.8): the public impact page /impact/ (impact reporting IR-6), a sub-switch
  // of the impact reports module, on. Off, the page says so and shows no figures, and the footer
  // link goes; the snapshot and every report in the back office stay.
  'impact_page',
  // Modules MOD-g4t (§5.8): sharing to the community project library (project library PL-1), a
  // sub-switch of the community projects module, on. Off, My projects has no Share button and the
  // database takes no new share; projects already shared stay.
  'project_sharing',
  // Modules MOD-g4u, MOD-g4v and MOD-g4w (§5.8): Build together's picture messages, passing the
  // driving (Ask for control and Pass) and rooms in family groups, sub-switches of the Build
  // together module, all on. The rooms service and the database read them per organisation and
  // class; the site switch is the platform's and hides the buttons.
  'room_pictures',
  'room_swap',
  'family_rooms',
  // Modules MOD-g4x (§5.8): learners raising a hand in a live help session (live sessions FR-12),
  // a sub-switch of the live sessions module, on. The database reads it for the session's
  // organisation too; off, the Raise my hand button goes and the coach's raised hands are empty.
  'live_hand',
  // Modules MOD-g4y (§5.8): the Python pathway's Write and Build stages (python pathway PY-2,
  // stages 3 and 4), a sub-switch of the Python pathway module, on, read for the platform. Off, a
  // stage 3 or 4 lesson's page says so in place of its Open in the editor link; the lesson's words
  // stay to read, and programs already saved stay in My programs.
  'python_write_build',
  // Modules MOD-g4z (§5.8): sponsor a kit (kit store KS-6), a sub-switch of the kit store module,
  // on. The database reads it for the school too; off, the store hides its sponsor link and the
  // school's request form, /sponsor/kits/ says so, and no new request or sponsor's order is made.
  'sponsor_kits',
  // Modules MOD-g4aa (§5.8): parent badges (parent engagement PE-18), a sub-switch of the parent
  // engagement module, on, read for the platform. Off, no new parent badge is awarded and the
  // account page shows only badges already earned; nothing is deleted.
  'parent_badges',
  // Modules MOD-g4ab (§5.8): recorded voices in Junior stories, a sub-switch of the Junior module,
  // on, read for the platform. Off, the stories page has no microphone; lines already kept on a
  // phone stay and still play (they never leave the phone).
  'junior_voices',
  // Modules MOD-g4ac (§5.8): reactions in the community project library (project library PL-6),
  // a sub-switch of the community projects module, on, read for the platform. Off, a project's
  // page has no 🙂 button and the database takes no new or changed reaction; reactions and
  // counts already given stay.
  'project_reactions',
  // Modules MOD-g4ad (§5.8): names on certificates (M5 FR-20 to FR-23), a sub-switch of the
  // certificates module, on, read for the platform, a kind and the learner's school. Off, badge
  // certificates, cards and the named poster print with a blank name line; the stored name stays.
  'cert_names',
  // Modules MOD-g4ae (§5.8): the AI helper's Common questions (M6 FR-15 to FR-19), a sub-switch of
  // the AI helper module, on, read for the platform. Off, lesson pages' helper panel has no
  // Common questions, the helper service serves none and drafts none; stored answers stay.
  'helper_faq',
  // Modules MOD-g4af (§5.8): asking the AI helper from the adult's home page (M6 FR-1), a
  // sub-switch of the AI helper module, on, read for the platform. Off, the account page has no
  // helper button and the helper service refuses questions not on a lesson page; lessons carry on.
  'helper_home',
  // Modules MOD-g4ag (§5.8): teachers creating learner accounts (the teacher's list, M5 step 4b),
  // a sub-switch of accounts, on, read for the platform, kind, organisation and class. Off, the
  // class page has no Add learners form and the database makes no new enrolment request.
  'teacher_learners',
  // Modules MOD-g4ah (§5.8): parents creating accounts for a new child (a class's enrolment link
  // and family groups), a sub-switch of accounts, on, read the same way. Off, a parent can still
  // link a child they already have and confirm a school's request.
  'parent_learners',
  // Modules MOD-g4ak (§5.8): nicknames shown to classmates, the class's list of nicknames after
  // its code is typed on /class/, a sub-switch of accounts, on, read for the platform, kind,
  // organisation and class. Off, the list is empty and learners sign in with their robot name or
  // their pictures; nicknames stay, and teachers and parents still see them.
  'class_names',
  // Modules MOD-g4ai (§5.8): moderation by people (assessment ASM-6c1, ASM-6c2), a sub-switch of
  // formal assessment, on, read for the platform, a kind and the school. Off, no new moderation is
  // started and no new moderator link is made; open moderations and links already given carry on.
  'school_moderation',
  // Modules MOD-g4aj (§5.8): photos in a learner's own hand-ins (a lesson's or a school task's,
  // submissions §3.2), a sub-switch of submissions, on, read for the platform, a kind and the
  // learner's school or club. Off, the hand-in asks for no photos and the database takes none;
  // Collect, remote builds and event hand-ins keep their own photos.
  'submission_photos',
  // Modules MOD-g4an (§5.8): the newsletter by email (newsletter NL-a2a, NL-b2), a sub-switch of
  // the newsletter module, on, read for the platform. Off, /newsletter/ offers no email sign-up,
  // the database takes no new email subscriber and the notify service sends no confirmation,
  // issue or alert by email; subscribers stay, and News in the app carries on.
  'newsletter_email',
  // Modules MOD-g4ao (§5.8): the newsletter on WhatsApp (NL-a2b, NL-d3), a sub-switch of the
  // newsletter module, on, read for the platform, the same way for WhatsApp.
  'newsletter_whatsapp',
  // Modules MOD-g4al (§5.8): short video hand-ins (submissions §3.3), a sub-switch of submissions,
  // on, read for the platform, a kind and each school or club of the hand-in, on top of the video
  // legal switch, the video settings and the parent's consent. Off, the phone is told video isn't
  // allowed (so it asks for photos) and the database takes no new clip; clips already in stay.
  'submission_video',
  // Modules MOD-g4am (§5.8): adults asking the AI helper on lesson pages (M6 FR-1), a sub-switch
  // of the AI helper module, on, read for the platform. Off, the helper service refuses an adult's
  // question on a lesson page (they ask from the account page); children and Common questions
  // carry on.
  'helper_lessons',
  // Modules MOD-g4ap (§5.8): the AI judge publishing community projects by itself (project library
  // §4b), a sub-switch of community projects, on, read for the platform, a kind and the
  // organisation a share is credited to, after the owner's kill switch. Off, the judge is handed
  // no share from there and an answer arriving after it was switched off publishes nothing; the
  // shares wait, and My projects says checks are paused.
  'project_ai_publish',
  // Modules MOD-g4ar (§5.8): the competition big screen, /competitions/screen/ (competitions
  // CP-17 to CP-19, event builder EV-69), a sub-switch of the competitions module, on, read for the
  // platform since the page is static. Off, the page says so and loads nothing, and the event day
  // and staff pass links to it go; the event day, judging and results carry on.
  'big_screen',
  // Modules MOD-g4as (§5.8): the branding of outside organisations on their events (event builder
  // EV-26, the branding pack), a sub-switch of the competitions module, on, read for the platform,
  // a kind and the organiser by the database. Off, events show as ours: the pack isn't given or
  // set, and certificates print in our design; stored branding stays.
  'event_branding',
  // Landing page LP-10 (docs/specs/landing-redesign.md): the home page's featured makers strip,
  // "shown by school and team", a sub-switch of the community projects module; off until the owner
  // records the lawyer's answer on lawyer review §3.22. Off, the strip isn't in the page at all.
  'home_featured_makers',
  // Modules MOD-g4br (§5.8): checkout in the kit store (kit store KS-2), a sub-switch of the kit
  // store module, on, read for the platform. Off, the store hides Check out and Order this quote,
  // /store/checkout/ and /sponsor/kits/ say paying is paused, and the database makes no new order;
  // quotes, orders already placed, their payment and delivery carry on.
  'store_checkout',
  // Modules MOD-g4bv (§5.8): deliveries in the kit store, a sub-switch of the kit store module,
  // on, read for the platform. Every order is delivered, so off, the store says ordering is
  // paused as with checkout off and the database makes no new order; orders already paid are
  // still handed off and delivered.
  'store_deliveries'
] as const;
export type Feature = (typeof FEATURES)[number];

/** Languages the banner may be written in; English is required (CLAUDE.md §2.4). */
export const BANNER_LANGUAGES = ['en'] as const;
export const BANNER_MAX = 160;

export interface Announcement {
  /** First and last day it shows, YYYY-MM-DD, South African dates. */
  from: string;
  to: string;
  /** The words, per language; pages in other languages fall back to English. */
  text: Record<string, string>;
  /** Optional page on this site, e.g. "/code/". */
  link?: string;
}

/**
 * How many items of each library a signed-out visitor may try (access and profile AP-1, AP-5;
 * AP-a3a): one figure for the platform, set from the back office. At least 1, so the core stays
 * free to try (CLAUDE.md §2.6); at most 20, beyond which registering stops meaning much.
 */
export const TRIES_MIN = 1;
export const TRIES_MAX = 20;
export const TRIES_DEFAULT = 5;

export interface SiteSettings {
  announcement: Announcement | null;
  features: Record<Feature, boolean>;
  /**
   * Signed out, the first this many of each library (AP-1); the rest ask to register. Left out of
   * the file, TRIES_DEFAULT.
   */
  tries: number;
}

export interface SettingsProblem {
  path: string;
  message: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (s: unknown): s is string =>
  typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** Every problem with a settings file. */
export function checkSettings(spec: unknown): SettingsProblem[] {
  const out: SettingsProblem[] = [];
  const err = (path: string, message: string) => out.push({ path, message });
  if (!isObject(spec)) return [{ path: '$', message: 'must be an object' }];
  for (const k of Object.keys(spec))
    if (k !== 'announcement' && k !== 'features' && k !== 'tries')
      err(`$.${k}`, 'is not a site setting');

  const a = spec['announcement'];
  if (a !== null) {
    if (!isObject(a)) {
      err('$.announcement', 'must be null (no banner) or a banner');
    } else {
      for (const k of Object.keys(a))
        if (!['from', 'to', 'text', 'link'].includes(k))
          err(`$.announcement.${k}`, 'is not a banner field');
      if (!isDate(a['from'])) err('$.announcement.from', 'must be a date like 2027-01-06');
      if (!isDate(a['to'])) err('$.announcement.to', 'must be a date like 2027-01-13');
      if (isDate(a['from']) && isDate(a['to']) && a['to'] < a['from'])
        err('$.announcement.to', 'must not be before the start');
      const text = a['text'];
      if (!isObject(text)) {
        err('$.announcement.text', 'must give the words per language, e.g. { "en": "…" }');
      } else {
        if (typeof text['en'] !== 'string' || text['en'].trim() === '')
          err('$.announcement.text.en', 'English is required');
        for (const [lang, words] of Object.entries(text)) {
          if (!(BANNER_LANGUAGES as readonly string[]).includes(lang))
            err(
              `$.announcement.text.${lang}`,
              `is not a site language (${BANNER_LANGUAGES.join(', ')})`
            );
          else if (typeof words !== 'string') err(`$.announcement.text.${lang}`, 'must be text');
          else if (words.length > BANNER_MAX)
            err(`$.announcement.text.${lang}`, `must be at most ${BANNER_MAX} characters`);
          else if (/[<>]/.test(words))
            err(`$.announcement.text.${lang}`, 'must not contain < or >');
        }
      }
      const link = a['link'];
      if (
        link !== undefined &&
        (typeof link !== 'string' || !/^\/(?!\/)[a-z0-9\-/#?=&.]*$/i.test(link))
      )
        err('$.announcement.link', 'must be a page on this site, starting with / (e.g. /code/)');
    }
  }

  const f = spec['features'];
  if (!isObject(f)) {
    err('$.features', `must switch each part on or off: ${FEATURES.join(', ')}`);
  } else {
    for (const k of Object.keys(f))
      if (!(FEATURES as readonly string[]).includes(k)) err(`$.features.${k}`, 'is not a switch');
    for (const k of FEATURES)
      if (typeof f[k] !== 'boolean') err(`$.features.${k}`, 'must be true (on) or false (off)');
  }

  const tries = spec['tries'];
  if (
    tries !== undefined &&
    (typeof tries !== 'number' ||
      !Number.isInteger(tries) ||
      tries < TRIES_MIN ||
      tries > TRIES_MAX)
  )
    err(
      '$.tries',
      `must be a whole number from ${TRIES_MIN} to ${TRIES_MAX}: how many of each library a signed-out visitor may try`
    );
  return out;
}

/** A checked settings file (throws with every problem on a bad one). */
export function buildSettings(spec: unknown): SiteSettings {
  const problems = checkSettings(spec);
  if (problems.length > 0)
    throw new Error(
      problems.map((p) => `content/site/settings.json ${p.path}: ${p.message}`).join('\n')
    );
  const file = spec as Omit<SiteSettings, 'tries'> & { tries?: number };
  return { ...file, tries: file.tries ?? TRIES_DEFAULT };
}

/** The banner's words for a page language (falls back to English). */
export const bannerText = (a: Announcement, lang: string): string =>
  a.text[lang] ?? a.text['en'] ?? '';

/** A short id for "the learner closed this banner": a new banner shows again. */
export function bannerId(a: Announcement): string {
  let h = 5381;
  for (const c of JSON.stringify(a)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}
