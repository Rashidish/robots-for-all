# CLAUDE.md — Robots For All

> **Version:** 1.34 (draft) · **Date:** 2026-12-31 · **Owner:** Rashid Ishmail
> Keep the version line above current and log changes at the bottom.

Read this file before every task. It is the source of truth for what we build, the rules that cannot be broken, and how to work in this repo. If a request conflicts with this file, stop and ask.

---

## 1. What we are building

**Robots For All** is a free or ultra-low-cost STEM and robotics learning platform.
Tagline: *"From Cardboard to Innovation: Robotics Education for Everyone."*

Learners start with cardboard, popsicle sticks, straws and one motor. They move on to controlling robots with micro:bit/ESP boards, then to designing integrated robot projects. Teachers, robotics coaches and parents get ready-made lessons, templates, parts lists and AI help.

**Who it's for**
- Learners from **Grade R** upward (children and adult beginners); Grades R–2 have Junior lessons (phase 0) and the picture-block **Junior** tab (spec `docs/specs/junior.md`); lessons with written blocks start at Grade 3
- Teachers, robotics club coaches, STEM trainers
- Parents and guardians, homeschool families
- Schools, libraries, community centres, youth programmes

**Learning phases** (curriculum, not build milestones)
1. **Build**: one-motor robots using mechanisms (crank, gear, lever, linkage) linked to the school syllabus (CAPS maths, science, technology, history).
2. **Control**: add micro:bit / ESP boards for forward, stop, reverse, LEDs, sensors.
3. **Integrate**: cutout robot projects (e.g. rhino, drone) that combine components using the mechanics from Phases 1–2.

Each phase has many projects to choose from. Lessons follow **PRIMM** (Predict, Run, Investigate, Modify, Make) and the loop *Learn → Build → Test → Experiment → Improve → Share*.

---

## 2. Non-negotiables

Every change must keep these true. If one can't be met, say so in the PR and propose an alternative.

1. **Mobile-first, cheap phones.** Design for low-end Android, small screens and touch. Test at 360 px wide.
2. **Low data.** Aim for zero-rated educational access (e.g. Vodacom). Serve every asset from our own domain: no third-party CDNs, web fonts, trackers, ads or embedded external video unless the zero-rating terms are confirmed to cover them.
3. **Offline-capable.** Lessons, templates and the code editor keep working after first load (service worker + local storage). Progress syncs when a connection returns.
4. **Home languages.** All learner-facing text goes through i18n from day one. No hard-coded strings. English first; the language checklist is part of every project's "done".
5. **Child safety and privacy (POPIA).** Collect the minimum data. See §7.
6. **Free at the core.** Core learning never sits behind a paywall: registering is free, and anyone can try the first 5 of everything without registering (`docs/specs/access-and-profile.md`). Schools and clubs teach classes free **within an allowance** (owner, 2026-12-26: by default one teacher, one grade, up to 40 learners), set in the back office at every level; more is paid or sponsored (`docs/specs/allowances.md`). Lessons, tools, the adventure, teacher courses and learners and families on their own are never limited. Paid things (kits, certification, school dashboards, larger allowances) are add-ons.
7. **Accessible.** WCAG 2.2 AA: keyboard navigation, alt text, contrast, captions, readable fonts.
8. **Open where possible.** Prefer open-source dependencies with permissive licences. Record every licence. Our own code (owner, 2026-12-12) will be **free for non-commercial use** in a public repository, split off in **version 2, after launch** (owner, 2026-12-14); the back office then stays closed in a private one. Content in `content/` is **CC BY-NC-SA 4.0** (owner, 2026-12-13).

---

## 3. Product map

**Front office (public)**
- Lesson player: handbook (printable PDF) and on-screen slides views of the same lesson, plus a one-page printable answer sheet per lesson (spec: `docs/specs/answer-sheets.md`); recording sheets in the app comes with M5
- **Learn your way** (spec `docs/specs/learn-your-way.md`): two big buttons on Lessons, **For School** (by grade, with CAPS) and **For You** (by level, interest, time and kit, at your own pace), over the same lessons; five levels (Explorer, Builder, Maker, Innovator, Entrepreneur), a start quiz, learning paths with badges, family and club projects
- Project library filtered by phase, grade, subject, mechanism, cost and language, plus the **community project library** (share, remix, reviewed before public; spec `docs/specs/project-library.md`)
- Printable cutout templates (A4, true scale, fold/cut lines)
- **Machines** tab (Machine library): one topic per part or mechanism (gears, cranks, bushings…) with how it works, a cheap stand-in, the real part and its own lessons; every lesson links to the topics it uses (spec `docs/specs/machines.md`)
- **Robot parts next** (spec `docs/specs/robot-parts-next.md`): "What you need" kit lists with dated rand ranges and class kits from `content/parts/catalogue.json`; robot recipes (`content/recipes`) showing how parts combine; Junior part cards
- **Electronics** tab (Electronics library): the same format for electronic parts, in five families (brain, senses, muscles, nerves, power), with tap-to-explore maps; the lesson **Microcontroller basics** comes before any coding lesson (spec `docs/specs/electronics.md`)
- **AI Lab** tab (spec `docs/specs/ai-lab.md`): learners train small AI models on their own device (movement, drawing, words, sensors, prediction; sound and camera behind legal switches `ai_lab_sound` and `ai_lab_camera`), use them in programs, run robots that learn in the simulator, and learn what AI is through topics and unplugged cards; nothing leaves the device; AI Lab and Junior each have a platform switch in the back office
- Block coding editor plus micro:bit flashing from the browser
- **Build together** (spec `docs/specs/build-together.md`): live co-editing of block programs inside a class, team or family circle (driver and navigator, picture messages); voice for adults and families, and for children only with their own parent's yes for each session (parents accountable, listening muted)
- **Submission kit** (spec `docs/specs/submissions.md`): one way to hand in work (code, photos, notes, answer-sheet codes), with Collect mode
- **Formal assessment** for schools (spec `docs/specs/assessment.md`): programme, tasks, markbook, record sheet and SA-SAMS sheet, moderation with AI as an optional first moderator
- 2D robot and sensor simulator
- **Nuggets** (spec `docs/specs/nuggets.md`): 2–5 minute challenges with one goal and an automatic check, in every tool and for every audience; first use, the **Mpho and Bona coding adventure** (chapters for Grades 3–4, 5–6, 7–9 and Advanced, blocks to typed Python, building a bonus never a gate) and a **wall of fame** by grade band (nicknames only, children and adults apart; national boards with children behind the `nuggets_national_wall` legal switch)
- Teacher, coach and parent portal: classes, progress, badges
- **Teacher courses**: free, self-paced, SACE-endorsed professional development (four courses: Coding and Robotics with CAPS for the Foundation, Intermediate and Senior Phases, and AI and robotics with CAPS), with certificates and PD points reported to SACE (spec `docs/specs/teacher-pd.md`)
- AI helper for teachers, coaches, parents and adult learners, and for children on lesson pages with a parent's consent (advice and troubleshooting, ring-fenced to STEM education)
- **Competitions** (spec `docs/specs/competitions.md`): community competitions run by schools, clubs, teachers and classes (organiser chooses who sees the leaderboard) and official Robots For All competitions (public leaderboards); simulator challenges and real-robot events with an offline judge app; nicknames only; full statistics, including anonymous public view counts, into impact reporting; every kind of competition, who may organise and each organisation behind on/off switches in the back office (§4.7)
- **Event builder** (spec `docs/specs/event-builder.md`): any event built from a back-office library of event blocks (registration, categories, inspection, timers, score sheets, ranking, knockouts, branding, exports) and reviewed templates; external organisers run events from published templates; guest teams only behind the `guest_teams` legal switch; hosted events behind their own switch (EV-32); QR check-in with event passes, free and paid tickets in the app or on a public event page, door sales with cash-up, money for outside organisers' events paid straight to their own account, booking fees, and every event function priced with its own switch (EV-33 to EV-50; paid tickets behind the `event_payments` legal switch); our own events free by default
- Live group help sessions (virtual classroom) run by verified volunteer coaches on a laptop or tablet (spec `docs/specs/live-sessions.md`, approved; Later milestone)
- **Foundation workspaces** (spec `docs/specs/foundations.md`): foundations and NGOs get their own workspace (centres, staff, branding) managed in a Foundation console, programmes built from our lessons and their own, their own lessons locked to their members and released to the public library only as their licence allows and after our review, AI drafting behind a switch, and impact and monthly performance reports
- **Open designs library** (spec `docs/specs/open-designs.md`): outside cardboard designs under open licences rebuilt as full lessons to our rules (our controllers, safety, CAPS), each keeping its maker's licence and credit; free use only, never sold, always off for paying partners, behind the `open_designs` legal switch and module; a monthly finder in the back office and a public register
- Kit and supplies ordering (spec `docs/specs/kit-store.md`): an adult-only store behind a switch, hosted checkout, sponsor a kit
- **Parent engagement** (spec `docs/specs/parent-engagement.md`): a weekly question about the child's class with a Try at home activity, parent badges to show and share, buttons-only replies; channels WhatsApp, in-app inbox, email and SMS, each switched on or off and capped in the back office
- Newsletter: events, competitions, results, rankings (spec `docs/specs/newsletter.md`): in the app for everyone, with a child edition for learners; email and WhatsApp for adults who opt in; no tracking
- **Python pathway** (spec `docs/specs/python-pathway.md`): enrichment beyond CAPS, MicroPython only
- **Digital electronics lab** (spec `docs/specs/electronics-lab.md`): an on-screen breadboard, capped at 6 V

**Back office (admin only)**
- AI project generation: designs, cutout templates, wiring diagrams, illustrations, parts lists, documents, CAPS links, translations
- CAD and template tooling runs here, never exposed to the public
- Human review and publishing workflow for all AI-generated content
- Scoring completed challenge projects by phase/level (completion, function, presentation, etc.)
- Coach verification, content moderation, kit catalogue
- **Team** (spec `docs/specs/staff-kit.md`): staff identity kit and employee onboarding: each staff member's Hello page at `/<slug>` (the page their QR code opens, with a vCard), business card, email signature and letterhead, and the welcome package of links; uses the existing Back-office roles and adds none; staff pages come from `content/site/staff.json`, made from the staff profiles (migration 0570)
- **Modules** (spec `docs/specs/modules.md`, owner 2026-12-12): every feature is a module switched on or off for the platform, per kind of organisation and per organisation (schools, clubs, families, foundations within their licence, event organisers), with packages of modules; an organisation's admin manages its granted modules for its centres, classes and teachers; legal switches and consent always apply on top; core learning is never sold or withheld from an organisation
- **Impact reporting**: configurable reports for every audience (teachers, schools, clubs, the education department, funders, investors), counts only with a minimum group size of 10, covering every kind of user; anonymous print counts; gender (female or male) required once at enrolment for everyone (no opt-out; lawyer to confirm before go-live) and an age band; public `/impact/` page (spec `docs/specs/impact-reporting.md`); **paper use**: sheets printed (anonymous, or per school for formal assessment) and work done on paper against on screen, to show the paper saved by moving work online (spec `docs/specs/paper-use.md`)

---

## 4. Build milestones

Ship in order. Each milestone must be usable on its own before the next starts.

| # | Milestone | Done when |
|---|---|---|
| M1 | Offline shell | PWA installs on a low-end phone, works offline, i18n wired, deploys to free/static hosting |
| M2 | Make & learn | Lesson player + template generator + 10 Phase 1 lessons as data |
| M3 | Code | Block editor + micro:bit flashing + Phase 2 lessons |
| M4 | Simulate | 2D robot/sensor simulator runs block code |
| M5 | Teach | Accounts, classes, progress, offline sync, teacher/coach/parent views |
| M6 | AI helper | Front-office AI with cost caps and child-safe rules |
| Later | Live sessions, competitions, kit store, newsletter, back-office AI generation pipeline |

**Owner decision (2026-11-23):** the product's name is **Robots For All** (plural); user-facing text uses it (done 2026-11-23). The site lives on one hostname, **`robotsforall.org.za`**; `robotsforall.co.za`, `robotsforall.africa` and `www.` redirect to it (`docs/deploy.md` §4). Internal identifiers (the Cloudflare Pages project `robot-for-all`, the program file format `robot-for-all-program`) keep their old names so nothing breaks.

**Owner decision (2026-11-28):** **Junior stories** (ScratchJr-style characters, scenes and filtered voices) are approved and planned now: spec `docs/specs/junior-stories.md`, queued in `docs/next.md`. Children's voices are always filtered on the device before storage and never uploaded.

**Owner reminder (2026-11-22):** once all front-office functionality is complete, revisit the **extension folder format** (how extension packs are stored, contributed, reviewed and kept up to date; see M3 spec §15) before building it out.

Current milestone: **M6** (spec approved 2026-11-27: `docs/specs/M6-ai-helper.md`; ADR-0018). M2 lessons, the M3 editor, the six Phase 2 lessons, M4 and M5 (`docs/specs/M5-teach.md`, `docs/specs/M5-family-and-personal.md`) are built and wait for the people checks in `docs/test-plan.md`; M5's event batches in the background come with the competitions work.

---

## 5. Tech stack (decisions recorded in `docs/adr/`)

Reuse proven open source before writing our own.

| Need | Proposed choice | Why |
|---|---|---|
| Language | TypeScript (strict) | One language front to back |
| Web app | **Astro + Svelte islands** (ADR-0001) | Zero JS on content pages; Svelte only where interactive |
| Offline | Small hand-written service worker, generated at build (`apps/web/src/sw/`); IndexedDB for progress later | No dependency; every line auditable |
| Translations | **Paraglide JS 2**; English only at launch (ADR-0003) | Missing strings fail the build; tiny downloads |
| Lesson content | **Markdown + front matter, Zod-validated** (ADR-0004) | Free, reviewable, offline-friendly |
| Block coding | **Blockly**, our own small block set (ADR-0005) | Industry standard, open source |
| micro:bit | **MicroPython** .hex built in the browser (microbit-fs) + WebUSB (microbit-connection); firmware served from our domain (ADR-0005) | No third-party domain; fits our lessons and i18n |
| Python in browser | Pyodide (lazy-loaded, later milestones only) | No server cost |
| Simulator | **On-screen micro:bit + our 2D robot world** in `packages/sim` (ADR-0007); programs use robot calls through robot profiles, never pins (ADR-0008) | One engine for screen and real robot; no physics library; 2D before 3D |
| Database / auth | **Supabase** (Postgres + Auth, MFA for admins), roles by row-level security, audit log (ADR-0010); back-office accounts first, M5 accounts through `/db/` on our own domain (a Pages Function proxy with an allow-list, ADR-0017) | Free tier, row-level security, open source; zero-rated and same-origin |
| Back office | **`apps/admin`**: Astro, server-rendered in a **Cloudflare Worker** on `admin.robotsforall.org.za`, behind Cloudflare Access; content changes as pull requests through a GitHub App (ADR-0009, ADR-0011; spec `docs/specs/back-office.md`) | Never exposed in the front office; review gate kept |
| Hosting | **Cloudflare Pages**, one hostname for everything: `robotsforall.org.za` (ADR-0002) | Free unlimited static traffic; zero-rating friendly |
| AI | **Claude Haiku 5.5** first, other providers (free ones included) once they pass the provider checklist, all through our own helper Worker on `/helper/` (ADR-0018) | Keys never reach the browser; cost managed; children never sent to a provider that keeps their words |
| Offline platform option | Evaluate Kolibri for schools with no internet | Built for this case |

Before adding any dependency, check: bundle size, licence, works offline, works on low-end Android. Write the result in the PR.

---

## 6. Repo layout

```
/apps/web            Public front office (PWA)
/apps/admin          Back office (admin only)
/apps/cert           Certificate service: the only holder of the name key (Cloudflare Worker on /cert/, ADR-0015)
/apps/signin         Learner sign-in service: the only holder of Supabase's JWT secret (Worker on /signin/, ADR-0013)
/apps/notify         Parent messaging: the only holder of WhatsApp, SMS and email provider keys (Worker on /notify/, ADR-0021)
/apps/shop           Kit store: the only holder of payment provider keys (Worker on /shop/)
/apps/rooms          Build together rooms: the only holder of the rooms binding and media relay keys (Worker on /rooms/)
/apps/files          Submissions: the only holder of the evidence store binding (Worker on /files/)
/apps/helper         AI helper: the only holder of AI provider keys (Worker on /helper/, ADR-0018); prompts, safety test set
/apps/compete        Competition service: replays simulator entries and is the only writer of competition scores (Worker on /compete/, ADR-0025)
/apps/lessonstore    Foundation lesson store: the only writer of foundations' own lessons, which members read through it (Worker on /lesson-store/, ADR-0028)
/apps/live           Live help sessions: the only holder of the media server's key (Worker on /live/api/, ADR-0022)
/packages/ui         Shared, accessible UI: the guide engine (guides GD-1)
/packages/sim        2D simulator
/packages/rerun      Headless rerun of a competition entry's program (simulator firmware on a virtual clock), shared by apps/compete and the organiser's device
/packages/events     Event blocks: settings schemas, scoring, ranking, pairing and knockout logic (event builder spec)
/packages/live       Live sessions: the streaming switches and limits, what cameras send and learners receive, media server join tokens (ADR-0022)
/packages/circuit    Digital electronics lab: the on-screen breadboard
/packages/db         Supabase migrations (back-office roles, audit log), tested on PGlite
/packages/settings   Site settings checks, shared by the public build and the back office
/packages/modules    The module register and the one check (modules MOD-1, MOD-2), shared by the site, services and back office; mirrored in the database (migration 0178)
/packages/places     South Africa's provinces and its towns and suburbs (GeoNames) for the place maps: map points at a suburb's centre, shared by the back office and the Foundation console (impact reporting IR-35)
/packages/safety     The automatic safety check on words, shared by the AI helper and the lesson store (ADR-0029)
/packages/badges     Badge file checks and the rules that award badges (site and certificate service)
/packages/assess     Formal assessment: tasks, marks and record sheets
/packages/submit     The submission kit
/packages/blocks     Blockly blocks and generators
/packages/i18n       Translation keys and loaders
/content/lessons     Lessons as Markdown + front matter (one folder per lesson)
/content/projects    Project data, parts lists, templates (SVG)
/content/open-designs Open designs library: adapted outside designs as lessons, each with a `source` block (maker, link, licence, evidence, changes); never sold (open designs spec)
/content/worlds      Robot worlds and courses for the simulator (JSON, checked)
/content/circuits    Starting circuits for the electronics lab (JSON, checked; reviewed like worlds)
/content/controllers Controller profiles (micro:bit V2, Pico, ESP32): pins, voltages, flashing and firmware (JSON, checked; ADR-0030)
/content/junior      Junior missions (JSON, checked); stories/: Retell stories, plus scenes, characters and props as SVG paths without words
/content/machines    Machines topics: one folder per part or mechanism (index.md + picture.svg without words; index.<lang>.md translations)
/content/electronics Electronics topics (same format as machines) and maps/<id>/ (map.svg + map.json)
/content/cyber       Cyber topics (same engine; sections How it works, Red flags, Do this instead, If it already happened; no stand-ins); narration/<lang>.json + one audio file per page: reviewed Read to me recordings
/content/voice       Voice recordings of short fixed words: phrases/<lang>.json (reviewed clips of exact words) + one audio file per clip (voice VO-c1)
/content/ai          AI Lab topics (same format as Cyber) and trainer settings (AI Lab spec)
/content/nuggets     Nuggets: <id>/nugget.json (tool, goal, check, Bona's tip) and chapters/<id>.json for the coding adventure, checked at build; words in content/i18n (nuggets spec)
/content/paths       Learning paths: <id>/path.json (level, interests, kit, ordered lesson ids, badge), checked at build; words in content/i18n (learn your way LW-14)
/content/guides      How-to guides for the tools: <tool>/<id>.json (steps naming controls by `data-guide` id, checked at build); words in content/i18n (guides spec)
/content/courses     Teacher courses: <id>/course.json (SACE profile, module list), questions.json, sources.md; modules/<id>/index.md, each module once, shared by every course that lists it
/content/recipes     Robot recipes: one folder per robot (recipe.json + picture.svg without words); words in content/i18n as recipe_<id>_…
/content/parts       Parts catalogue (catalogue.json): every buyable part once, with a dated rand range, how it's shared, voltage and battery; lessons name parts by id; stores.json: the shops Where to buy links to (shown once a person checks them)
/content/home        Weekly national questions for parents (questions.json); Try at home lives in each lesson; voice/<lang>.json: reviewed voice notes of the weekly questions (VO-d2b)
/content/events      Event templates: <id>/template.json built from event blocks, plus pictures and printable sheets (reviewed)
/content/seasons     Seasons: three courses per theme, one per grade band, plus badge (JSON + SVG)
/content/badges      Badges: rule (JSON) + picture without words (SVG); words in content/i18n as badge_<id>_name/_about
/content/sheets      Every answer sheet code ever printed (`npm run sheet-codes` after a build; only grows)
/content/assessment-packs Formal assessment packs (assessment spec)
/content/caps        CAPS Coding and Robotics reference, one file per phase (foundation, intermediate, senior; JSON, checked); `npm run go-live-check` fails while a phase is draft
/content/site        Site settings (banner, feature switches) and the withdrawn list (set from the back office)
/content/i18n        Translations per language; languages.json lists the site's languages and their status
/docs/specs          One spec per feature (write before building)
/docs/adr            Architecture decision records
/tests               End-to-end tests
```

### Lesson content (see ADR-0004)
One folder per lesson: `index.md` (English source), `index.<lang>.md` for translations, `images/` for pictures. Pictures carry no words: numbered callouts explained in the lesson text, plus markings printed on real parts (pins, part names, voltages); a test fails on any other word.

Front matter is metadata only:
```yaml
id: p1-crank-01
title: Crank-powered waving rhino
phase: 1                 # 0 Junior (Grades R–2, ids j-…) | 1 Build | 2 Control | 3 Integrate
grades: [3, 4]           # Grade R is 0 (Junior only)
mechanism: crank         # crank | gear | lever | linkage | ...
history: "Cars were started with a hand crank until 1912." # one brief fact from history, at most 25 words (required)
home_question: "What did the crank do to make the rhino's head nod?" # with a ## Try at home section only: one question for parents (PE-1)
machines: [crank, bushing] # Machines topics it uses (content/machines/<id>); not words, so no translation
electronics: []          # Electronics topics it uses (content/electronics/<id>); not words
family: null             # a family project: { younger: [1–4 jobs], older: [1–4 jobs] }, shown together (learn your way LW-18)
cyber: []                # Cyber topics it uses (content/cyber/<id>); not words
ai: []                   # AI Lab topics and trainers it uses (content/ai/<id>); not words
level: null              # optional: explorer | builder | maker | innovator | entrepreneur; left out, the build works it out (learn your way LW-8)
journey: null            # optional: the build ticket's journey, e.g. "BOX → CAR" (words; the planning chat writes them); left out, the ticket shows the level in capitals (app pages revamp v1.1)
art: null                # optional: the build ticket's gold line art, car | mpho | follower | nugget | gears (docs/design/revamp/art; a fact, not words)
interests: []            # For You filters, from a checked list (animals, games, music, home, transport, space, nature)
syllabus_links:          # CAPS topic references
  - subject: Coding and Robotics (CAPS, Intermediate Phase)
    topic: R.5 Design a simple artefact based on design specifications
duration_minutes: 45
cost_estimate_zar: 15
parts:                   # substitute = a free or cheaper thing that works instead
  - { item: cardboard A4, qty: 2, part: cardboard-thick, substitute: cereal-box card } # part: a catalogue id, for prices (a fact)
  - { item: straw, qty: 3 }
outcomes: [...]          # 2–4 things learners will know or do
concepts: [crank, axle]  # vocabulary
safety:
  adult_help: true       # craft knife, skewer points, hot glue
  notes: [...]           # at least one; never coin/button cells, never mains
assessment: [...]        # 3–5 items, each starting "I can "
checks: []               # key lessons only: 3–5 { q, choices (2–4), answer (from 0) }, done before and after (impact reporting §4.3)
prerequisites: []        # lesson ids
next: p1-cam-01          # lesson id or null
templates: [rhino-parts]   # sheets in content/projects/<id>/templates/<name>.ts
starter_program: null    # Phase 2+: programs/<name>.rfa.json in the lesson folder
world: null              # Phase 2+: robot world it opens in: content/worlds/<id>.json
lab: null                # electronics lab on the page with this starting circuit: content/circuits/<id>.json
lab_view: null           # with lab: locks the lab to one view, breakout | board | diagram (electronics lab EL-16)
lab_stage: null          # with lab: how much of the lab shows, 1–4 (guides GD-7; null shows everything)
machine_drive: null      # with a starter_program: a Machines topic whose Try it machine the motor turns in the editor (machines TI-16)
hardware: none           # none | microbit | microbit-motor
controllers: [microbit-v2] # boards it works with: ids in content/controllers (default micro:bit V2)
track: blocks            # blocks | python (Python pathway, enrichment beyond CAPS)
stage: null              # python track only: 1 Read | 2 Edit | 3 Write | 4 Build (sets the editor's mode)
program_checks: []       # with a starter_program, at most 5, ticked in the editor: { check: runs } | { check: goal } (needs world) | { check: number, min, max }
evidence: null           # what learners hand in (submissions §3): { code, photos: { min, max, shots }, notes, answer_sheet, circuit (needs lab) }; notes off for Junior
junior_missions: []      # Junior only, at least one: missions in content/junior
junior_check: []         # Junior only, optional: 3–5 other missions the teacher runs before and after (impact reporting IR-5b)
caps: []                 # CAPS codes from content/caps (required on Junior), read with the grades in the build's CAPS report
caps_suggested_by: null  # ai when the back office saved codes an AI suggested (caps-reference CR-5)
status: draft            # draft | in_review | published
ai_generated: true
reviewed_by: null        # required to publish
build_tested_by: null    # required to publish: who built it from the printed lesson
```
A translation, `index.<lang>.md`, holds only the translated words (`title`, `history`, `outcomes`, `concepts`, `parts` item/substitute, `safety_notes`, `assessment`, `checks` (each question and its choices), `templates` (each sheet's title and part names/notes), `program_name` (the starter program's name), `home_question`, `family` (the same number of jobs), `shot_names` (the lesson's own photo shots), the body with the same `##` sections) plus `status`, `ai_generated`, `reviewed_by` and `translated_from` (`npm run translation-hash -- <id>`, covering `index.md` and the lesson's template files); facts come from `index.md` (spec `docs/specs/back-office-more-content.md` §2.7).

The body holds the five PRIMM steps as `##` headings in order: Predict, Run, Investigate, Modify, Make, optionally followed by `## Teacher notes` and `## Try at home` (for families: about 10 minutes, household things, safe; shown on `/home/<lesson>/`, parent engagement spec §10). Junior lessons have four: Predict, Run, Try, Make; they use the picture mission sheets instead of an answer sheet. Links to other lessons must point to lessons that exist (build fails otherwise).
Languages are worked out from the files present, never typed by hand.
Teachers and content editors must be able to add a lesson without touching code.

---

## 7. Security, privacy and child safety

- **POPIA first.** Learners under 18 are children under POPIA: get consent from a parent or guardian, and the school where relevant. Record the legal basis for every piece of personal data.
- **Collect the minimum.** No learner surnames, photos, ID numbers, exact birthdates or locations unless a spec justifies it and it's approved. Learners' **birth year and month** (no day), entered by the parent, are approved for age groups in impact reports and age categories in events (owner, 2026-12-16; `docs/specs/access-and-profile.md` AP-17a).
- **Learner accounts** can be created by a teacher or parent; learners may use a nickname.
- **No personal data to AI.** Strip names and identifiers before any call to the AI. Log prompts without personal data.
- **Live sessions:** only verified coaches host; coach camera on, learner cameras off. No private 1:1 chat between adults and learners.
- **Build together voice** follows `docs/specs/build-together.md` §2a and §6: never recorded; children only with their own parent's consent and a parent's yes for each session; parents listen muted; no teacher role.
- **Full names** appear only where a spec says so: badges, certificates and the teacher's console (M5), the printed record sheet and SA-SAMS capture sheet (assessment §4.6), and an event's results only under `docs/specs/event-names.md` (legal switch, a justified and approved request, each parent's opt-in). Adult staff's full names show on their own Hello page, business card, email signature and letterhead, with consent in their employment contract (owner, 2026-12-29; `docs/specs/staff-kit.md` §0); this never applies to learners.
- **User-generated content** (projects, challenge entries, comments) is moderated before it's public (community projects: fully automated by the AI judge with strict publish rules, a calibration gate and a kill switch; `docs/specs/project-library.md` §4b).
- **Foundation lessons** (owner decision 2026-12-11; `docs/specs/foundations.md`): the foundation is accountable for its own lessons under its licence. They are locked to its members, signed off by its own content checker, and pass the same automatic safety checks as our lessons; Robots For All can take any of them down at once, and reviews every one before it enters the public library. Everything is behind the `foundations` legal switch and per-foundation switches set from the licence.
- **Secrets** live in environment variables only. Never commit keys. Use least-privilege database roles and row-level security.
- **Threat model** every feature that touches accounts, payments, uploads or messaging (note it in the spec).
- **Legal requirements live in `docs/legal/lawyer-review.md`** (owner decision, 2026-12-05). The planning chat (*RFA Brainstorming*) writes every legal requirement there: what the law asks, the wording to check, and which switch waits for the lawyer. Claude Code doesn't draft legal requirements: it builds the feature behind its switch, links the build to its row, and lists any new legal question under *Legal questions for the planning chat* in `docs/next.md`.
- **Legal switches** (owner rule, 2026-12-06): anything that needs the lawyer's input is built behind a switch managed in the back office (*Legal switches*, migration 0091; a site feature switch as well where pages must hide). It starts off, can be switched on only after the owner records the lawyer's sign-off, and can always be switched off. The server checks it, not only the page.
- **Verified and consented first** (owner rule, 2026-12-06): nobody runs an event or takes part until they are verified and their consent is received (event organisers are verified before they make or open an event; a guest team takes part only once every member's consents are recorded).
- Run dependency and secret scanning in CI. Fix high and critical findings before merging.

---

## 8. AI rules

**Front office (helper; spec `docs/specs/M6-ai-helper.md`)**
- Adults (teachers, coaches, parents, adult learners) ask from their home page and lesson pages; children ask on lesson pages only, with a parent's consent and no class switched off.
- Advises and troubleshoots, **ring-fenced to STEM education**, safety first. It doesn't generate lessons or other public content.
- Child-safe system prompts (a stricter one for children), age-appropriate tone, refuses unsafe requests (e.g. mains electricity, coin cells, sharp tools without adult supervision); answers carry "Written by AI. AI can be wrong."
- No question text stored; personal data stripped before every call.
- Cost caps per person per day, a monthly cap for the platform, graceful fallback when a cap is reached or the user is offline.
- **Common questions** per lesson are AI-drafted and shown **without human review** (owner decision 2026-11-27), with the disclaimer, automatic safety checks and hiding after 3 👎. This is the only exception to the review rule below.

**Back office (generation)**
- Generates designs, templates, wiring diagrams, documents, parts lists, CAPS links and translations.
- **Nothing AI-generated is published without human review** (`status: in_review` → `published`, `reviewed_by` set), except the helper's Common questions (front office, above).
- **AI drafting for foundations** (owner decision 2026-12-11): behind a switch per foundation, set from its licence; drafts go through our helper service with caps, pass the automatic safety checks and need the foundation's own sign-off. Accountability stays with the foundation.
- **AI drafting for proposals and content** (owner decision 2026-12-25; `docs/specs/growth-engine.md`): proposals, newsletter issues and social posts may be drafted by AI behind the `funders_ai`, `newsletter_ai` and `social_ai` switches, through our helper service with caps and no personal data; drafts are checked against the approved claims list and a person approves and sends every one.
- Electrical designs must be checked for safe voltages and current (battery-only, low voltage).

---

## 9. How to work in this repo (Claude Code)

1. **Read** this file, the relevant spec in `/docs/specs`, and related ADRs.
2. **Plan first.** For anything bigger than a small fix, write a plan and wait for approval.
3. **No spec, no build.** If a feature has no spec, draft one (user journey, requirements, acceptance criteria, threat notes) and stop for review.
4. **Small PRs.** One feature or fix per PR, with a clear description and screenshots on a 360 px viewport.
5. **Tests are required.** Unit tests for logic, end-to-end tests for user journeys, an offline test for anything that must work offline.
6. **Performance budget:** first load of a lesson under 250 KB compressed (excluding the lesson's own images); Lighthouse mobile scores of 90+ for performance and accessibility.
7. **i18n:** every new string gets a translation key.
8. **Update docs** (spec, ADR, this file) in the same PR when behaviour or decisions change.
9. **Ask, don't guess,** when a requirement is unclear or touches money, children's data or safety.
10. **Deferred people checks:** anything only a person or real device can check (lesson review, build tests, printing, screen readers) goes into `docs/test-plan.md`, to be run when the full application is done. Automated tests still gate every merge.
11. **The build queue:** `docs/next.md` is the ordered list of what to build next. The owner plans with Claude on claude.ai (the planning chat writes specs and the queue, never code); Claude Code builds. When asked to "do the next item", pull `main`, take the first unticked item, and tick it (date, PR) in the same PR. Stop at ⏸. CI fails when an unticked item disappears from the queue without being ticked (QUEUE-1, `scripts/queue.test.ts`). **Version line and history:** only Claude Code changes this file's version line and adds its history rows. The planning chat edits the content only and lists the change under *CLAUDE.md changes to log* in `docs/next.md`; Claude Code logs each one as a history row in its next PR and deletes the line there.
12. **The open/closed boundary** (owner, 2026-12-12): nothing outside `apps/admin` depends on `apps/admin`; back-office-only logic (module grants, packages, bulk changes, reports, AI generation, the review workflow) lives in `apps/admin`, never in shared packages; shared packages, the site and Workers' code hold nothing that must stay private (no secrets, no real settings), so the public half can be split off cleanly in version 2 (`docs/next.md`, REPO-a to REPO-c). **Build with the split in mind** (owner, 2026-12-14): ADR-0029's classes apply to new work now: every new app, package, script, spec and migration is classed **public** or **private** when it is created (`docs/split-classes.json`); private parts (the back office, `apps/helper` and its prompts, back-office specs, the module grants and packages, AI generation, reports) are never imported by public code; a new migration keeps public and private objects apart (one class per migration) so the M3 baseline stays mechanical.

### Commands
Node 24 (see `.nvmrc`; minimum 22.17). Run from the repo root:
```
install:   npm ci                 # exact versions from package-lock.json
dev:       npm run dev            # http://localhost:4321
check:     npm run check          # format + lint + types + unit tests (what CI runs)
test:      npm test
e2e:       npm run build && npm run e2e   # browser tests on a 360 px phone (first time: npx playwright install chromium)
lighthouse: npm run lighthouse          # performance/accessibility must be 90+
gallery:   npm run build && npm run gallery   # 360 px picture of every page with the brand checks, in apps/web/dist/gallery (CI-1b)
lint:      npm run lint           # npm run format to auto-fix formatting
build:     npm run build          # static site in apps/web/dist
admin:     npm run build:admin    # back office (Cloudflare Worker) in apps/admin/dist
translate: npm run translation-hash -- <lesson, topic or map id>   # translated_from for a lesson, Machines or Electronics topic, or Electronics map translation
sheets:    npm run build && npm run sheet-codes   # after changing a lesson: keep its new sheet code
safety:    ANTHROPIC_API_KEY=... npm run helper-safety -- <model> [adult prompt] [child prompt]   # the helper's safety test set, live
calibrate: ANTHROPIC_API_KEY=... npm run library-calibrate -- --photos <folder> [--record]   # the library judge's calibration set, live (PL-22)
voice:     npm run voice-make -- --kind <cyber|machines|electronics|lessons|home|weekly|courses> --id <topic or lesson> --voice <voice> --credit "…" [--engine <kokoro|chatterbox>] [--sample <consented.wav>] [--pronunciations <list.json>]   # Read to me files, own machine only (VO-a2; engines ADR-0031)
load:      LOAD_TARGET=<staging> LOAD_CONFIRM=<its host> npm run load-test -- <scenario>   # load test, never the live site (RS-1, docs/load-tests.md)
```
Always commit `package-lock.json` changes; CI installs with `npm ci` and fails if it is out of date.

---

## 10. Don'ts

- Don't add third-party trackers, analytics SDKs, ads or external fonts/CDNs.
- Don't put AI keys or calls in client code.
- Don't expose CAD or AI generation tools in the front office.
- Don't publish AI-generated content without review.
- Don't hard-code learner-facing text.
- Don't add a heavy dependency when a few lines of code will do.
- Don't collect data "just in case".
- Don't use colours, fonts, icons or banners outside the corporate identity in `docs/brand.md` (white background, petrol, space banners, contrast rules). **Exception (owner decision, 2026-12-06):** events hosted for an outside organisation (event builder EV-26) carry that organisation's branding (its logos and colours, which must pass WCAG AA contrast) on the event's pages, big screen, badges, sheets and certificates; Robots For All appears smaller, as the service provider. The same applies to a foundation's own programme pages, certificates, badges and reports (`docs/specs/foundations.md` FO-4). Fonts and assets still come from our own domain.
- Don't write "LEGO" in public text: say "brick-system compatible". Use "micro:bit" as a word, never its logo. Robots For All and its own kit name, **Sakha**, are the only brands on renders and kit pictures (`docs/kit-design-rules.md`).

---

## 11. Glossary

- **CAPS**: South Africa's Curriculum and Assessment Policy Statement (school syllabus)
- **PRIMM**: Predict, Run, Investigate, Modify, Make: a teaching method for coding
- **Phase 1/2/3**: learning phases (Build, Control, Integrate)
- **M1–M6**: build milestones
- **Coach**: verified volunteer who runs clubs or live help sessions
- **Zero-rated**: data costs waived by a mobile network for approved educational sites

---

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-11-21 | First draft |
| 0.2 | 2026-11-21 | Lesson content rules aligned with ADR-0004 (PRIMM in body, computed languages) |
| 0.3 | 2026-11-21 | Tech stack updated from accepted ADRs 0001–0004 |
| 0.4 | 2026-11-21 | Commands filled in (M1 step 2) |
| 0.5 | 2026-11-22 | Offline: hand-written service worker instead of Workbox (M1 step 6) |
| 0.6 | 2026-11-22 | Browser tests, accessibility checks, Lighthouse and size budgets run in CI (M1 step 9) |
| 0.7 | 2026-11-22 | M2: lesson format v2 (outcomes, safety, assessment, substitutes, links, build testing) |
| 0.8 | 2026-11-22 | People-based checks deferred to `docs/test-plan.md` (owner decision) |
| 0.9 | 2026-11-22 | Current milestone M3; M3 spec approved (micro:bit row to be updated by ADR-0005) |
| 0.10 | 2026-11-22 | ADR-0005 accepted: Blockly + MicroPython + WebUSB instead of MakeCode |
| 0.11 | 2026-11-22 | Owner reminder: revisit the extension folder format after the front office is complete |
| 0.12 | 2026-11-22 | Lesson format: `starter_program` and `hardware` for Phase 2 lessons |
| 0.13 | 2026-11-23 | Answer sheets (printable now; in-app records with M5) |
| 0.14 | 2026-11-23 | Current milestone M4; simulator row from ADR-0007 and ADR-0008 (robot calls, not pins); `content/worlds` |
| 0.15 | 2026-11-23 | Owner decision: rename the product to Robots For All during the UI work |
| 0.16 | 2026-11-23 | Renamed to Robots For All in user-facing text; hostname `robotsforall.org.za`, other domains redirect |
| 0.17 | 2026-11-23 | Lesson format: `world` (the robot world a starter program opens in, M4) |
| 0.18 | 2026-11-24 | `content/seasons` (M4 FR-20) |
| 0.19 | 2026-11-24 | Back office approved (spec `docs/specs/back-office.md`): admin app, Supabase accounts and roles (ADR-0009, ADR-0010 accepted) |
| 0.20 | 2026-11-24 | Back office runs as a Cloudflare Worker (ADR-0011); `npm run build:admin` |
| 0.21 | 2026-11-24 | Repo layout: `content/site`, `packages/db`, `packages/settings` |
| 0.22 | 2026-11-24 | `content/site/withdrawn.json`: withdraw any live lesson, template, world, season or language (back office) |
| 0.23 | 2026-11-24 | `content/i18n/languages.json`: languages added and removed from the back office (more content spec §2.5) |
| 0.24 | 2026-11-24 | Lesson translations `index.<lang>.md`: words only, `translated_from` (more content spec §2.7) |
| 0.25 | 2026-11-24 | Lesson pictures carry no words (translate-templates-and-programs spec §2.5) |
| 0.26 | 2026-11-24 | Template sheets in other languages: `templates` in lesson translations (translate-templates spec §2.1–2.4) |
| 0.27 | 2026-11-24 | `program_name` in lesson translations (translate-templates spec §2.6) |
| 0.28 | 2026-11-24 | M5 spec approved (`docs/specs/M5-teach.md`) |
| 0.29 | 2026-11-25 | Account data through `/db/` on our own domain (ADR-0017) |
| 0.30 | 2026-11-25 | M5 spec v0.5: email-only confirmations for now, names also on badges and the teacher's console, one vaulted key, confirmed deletion of dormant accounts |
| 0.31 | 2026-11-25 | `apps/cert`: the certificate service (name key, Show names) |
| 0.32 | 2026-11-25 | `apps/signin`: learner sign-in (ADR-0013 amendment: sessions signed with Supabase's JWT secret) |
| 0.33 | 2026-11-25 | `content/sheets` and `npm run sheet-codes`: answer sheet codes for recording sheets (M5 step 5b) |
| 0.34 | 2026-11-25 | `content/badges` and `packages/badges` (M5 step 7a) |
| 0.35 | 2026-11-25 | Family groups and personal learners approved (`docs/specs/M5-family-and-personal.md`) |
| 0.36 | 2026-11-27 | M6 owner decisions: helper ring-fenced to STEM education; children on lesson pages with parent consent; Common questions without review; Claude Haiku 5.5 first, other providers behind a checklist (ADR-0018, proposed) |
| 0.37 | 2026-11-27 | M6 spec approved, ADR-0018 accepted; current milestone M6 |
| 0.38 | 2026-11-27 | `apps/helper`: the AI helper service (M6 step 3); `npm run helper-safety` |
| 0.39 | 2026-11-27 | Junior approved: learners from Grade R (Junior tab, after M6); reminder to revisit stories |
| 0.40 | 2026-11-27 | Live help sessions spec approved (`docs/specs/live-sessions.md`), coach on laptop or tablet |
| 0.41 | 2026-11-27 | `content/junior` (Junior missions; ADR-0019: tap-to-add row on `/code/junior/`) |
| 0.42 | 2026-11-28 | Machines approved and started (`docs/specs/machines.md`): `content/machines`, the Machines tab, `machines` in lesson front matter |
| 0.43 | 2026-11-28 | `docs/next.md`: the build queue; planning chat writes specs and the queue, Claude Code builds (§9.11) |
| 0.44 | 2026-11-28 | Machines topics in the back office review flow and the withdrawn list; topic translations; `translation-hash` takes a topic id |
| 0.45 | 2026-11-28 | Junior stories planned now (spec `docs/specs/junior-stories.md`, draft), replacing the "after launch" reminder |
| 0.46 | 2026-11-28 | Junior lessons: phase 0, Grade R as 0, `junior_missions`, `caps`, Predict–Run–Try–Make (Junior spec step 8) |
| 0.47 | 2026-11-29 | Junior teacher observations (seen / not yet, optional level, offline-first; migration 0031); Grade R (0) and the `R-2` band in accounts |
| 0.48 | 2026-11-29 | Electronics approved (`docs/specs/electronics.md`): `content/electronics`, the Electronics tab, `electronics` in lesson front matter, Microcontroller basics before coding |
| 0.49 | 2026-11-29 | Impact reporting approved (`docs/specs/impact-reporting.md`): back-office reports, anonymous print counts, optional gender and age band, `/impact/` |
| 0.50 | 2026-11-29 | Owner decision: gender required on every enrolment form (impact reporting spec v0.2) |
| 0.51 | 2026-11-29 | Repo layout: `content/junior` and `content/junior/stories` (Junior stories step 1) |
| 0.52 | 2026-11-29 | Logged from the planning chat (#169): impact reporting spec v0.3 (gender required, no "prefer not to say"; the lawyer confirms before go-live, §3) and §9.11 (only Claude Code changes the version line and history). Repo layout: `content/junior/stories` holds the Retell stories and props too (Junior stories step 2) |
| 0.53 | 2026-11-29 | Logged from the planning chat (#170): impact reporting spec v0.4, gender choices female or male only (§3) |
| 0.54 | 2026-11-29 | Logged from the planning chat: §3 front office "Robot parts next" line (kit lists, class kits, recipes, Junior part cards; spec `docs/specs/robot-parts-next.md`) |
| 0.55 | 2026-11-29 | Logged from the planning chat (#185): §3 front office "Teacher courses" line (SACE-endorsed teacher professional development, spec `docs/specs/teacher-pd.md`); §6 repo layout `content/courses` |
| 0.56 | 2026-11-29 | Electronics topics and maps in the back office review flow and the withdrawn list (migration 0034); map translations; `translation-hash` takes an Electronics topic or map id |
| 0.57 | 2026-11-29 | Logged from the planning chat: §3 front office "Teacher courses" line, four courses (one per phase plus AI and robotics; teacher PD spec v0.4) |
| 0.58 | 2026-11-30 | Owner decision (2026-11-29): every lesson, Machines and Electronics topic and Electronics map has `history`, one brief fact from history (at most 25 words), shown in a "From history" box; reviewers tick "history fact checked" (migration 0036) |
| 0.59 | 2026-11-30 | `content/parts/catalogue.json` (robot-parts-next RP-1): the parts catalogue; lesson `parts` entries name a catalogue `part`; "You will need" shows prices and both totals |
| 0.60 | 2026-12-02 | Logged from the planning chat: §3 "Parent engagement" line (weekly question, Try at home, private parent badges, four channels managed in the back office; spec `docs/specs/parent-engagement.md`); §6 repo layout `apps/notify` and `content/home`; §3 "Competitions" line (community and official competitions, simulator and real-robot events, leaderboard visibility, statistics; spec `docs/specs/competitions.md`) |
| 0.61 | 2026-12-02 | `content/parts/stores.json` (robot-parts-next RP-2b): the shops Where to buy links to; catalogue parts carry `buy` links |
| 0.62 | 2026-12-02 | Repo layout: `content/recipes` (robot-parts-next RP-4: robot recipes, words in `content/i18n`) |
| 0.63 | 2026-12-03 | Logged from the planning chat: §3 community project library, kit store, newsletter, Python pathway and digital electronics lab lines (specs `project-library.md`, `kit-store.md`, `newsletter.md`, `python-pathway.md`, `electronics-lab.md`); §6 repo layout `apps/shop` and `packages/circuit`; §7 community projects moderated by the AI judge (project library spec §4b). Also from 2026-11-30 and 2026-12-02: §3 Build together, submission kit and formal assessment lines; §6 `apps/rooms`, `apps/files`, `packages/assess`, `packages/submit`, `content/assessment-packs`; §7 Build together voice and full names on the record and SA-SAMS sheets |
| 0.64 | 2026-12-03 | Lesson format: `checks` (before-and-after checks on key lessons, impact reporting IR-5); translations carry their words |
| 0.65 | 2026-12-03 | Lesson format: `junior_check` (the Junior picture check, impact reporting IR-5b) |
| 0.66 | 2026-12-03 | Repo layout: `content/courses` modules live once in `content/courses/modules/<id>/` (teacher PD TPD-1) |
| 0.67 | 2026-12-03 | Repo layout: `apps/compete`, the competition service (competitions CPT-2, ADR-0025) |
| 0.68 | 2026-12-04 | Lesson format: `## Try at home` and `home_question` (parent engagement PE-a); `content/home/questions.json` checked at build |
| 0.69 | 2026-12-05 | Owner decisions: parent badges are for showing (parent's account, child's page, shared public page), no longer private; submission photos blur faces automatically, uniforms allowed, a back-office face blur switch needing a justification |
| 0.70 | 2026-12-05 | Repo layout: `packages/rerun` (competitions CPT-2b: an entry's program rerun on the competition service or the organiser's device, chosen by a back-office switch) |
| 0.71 | 2026-12-05 | Lesson format: `evidence` (submissions SUB-1a) and `shot_names` in translations |
| 0.72 | 2026-12-05 | Owner decision: legal requirements live in `docs/legal/lawyer-review.md`, written by the planning chat (RFA Brainstorming); Claude Code lists new legal questions in `docs/next.md` (§7) |
| 0.73 | 2026-12-06 | Owner rule: anything needing the lawyer's input is built behind a back-office legal switch, off until the lawyer's sign-off is recorded (§7) |
| 0.74 | 2026-12-06 | Logged from the planning chat (#319): §3 front office "Event builder" line (spec `docs/specs/event-builder.md`) |
| 0.75 | 2026-12-06 | Logged from the planning chat (#322): §10 Don'ts, no "LEGO" in public text, "micro:bit" as a word never its logo, Robots For All the only brand on renders (`docs/kit-design-rules.md`) |
| 0.76 | 2026-12-06 | Owner request: paper use (spec `docs/specs/paper-use.md`): sheets and copies on every counted print, formal prints counted per school, `paper_sheets` in impact reporting (§3) |
| 0.77 | 2026-12-06 | Owner rule (§7): verified and consented first. Event organisers are a new kind of organisation (event builder EV-30) |
| 0.78 | 2026-12-06 | Owner decision: events hosted for an outside organisation carry its branding (logos and colours, WCAG AA contrast), Robots For All smaller as the service provider (§10 exception; event builder EV-26) |
| 0.79 | 2026-12-08 | Logged from the planning chat (2026-12-06): §10 Don'ts, no colours, fonts, icons or banners outside the corporate identity in `docs/brand.md` |
| 0.80 | 2026-12-08 | Lesson format: `track` and `stage` (Python pathway PY-a1) |
| 0.81 | 2026-12-08 | Lesson format: `program_checks` (Python pathway PY-b2: checks ticked in the editor) |
| 0.82 | 2026-12-08 | Lesson format: `lab` (electronics lab EL-b2: a starting circuit on the page); repo layout `content/circuits` |
| 0.83 | 2026-12-08 | Lesson format: `evidence.circuit` (electronics lab EL-d3: a circuit from the lesson's lab handed in) |
| 0.84 | 2026-12-10 | Repo layout: `content/caps`, the CAPS reference for Grades R–9 (caps-reference CR-1, CR-2); `npm run go-live-check` |
| 0.85 | 2026-12-10 | Lesson format: `caps` on every lesson, read with its grades in the build's CAPS report (caps-reference CR-3, CR-6) |
| 0.86 | 2026-12-10 | Lesson format: `caps_suggested_by` (caps-reference CR-5: back-office picker, AI suggestions answered by the helper service, batch run) |
| 0.87 | 2026-12-10 | Repo layout: `packages/live` (live sessions LS-1); ADR-0022 proposed (self-hosted LiveKit) |
| 0.88 | 2026-12-11 | Logged from the planning chat (#444): §3 front office "Foundation workspaces" line (spec `docs/specs/foundations.md`); §7 foundation lessons are the foundation's responsibility under its licence (own checker, automatic checks, takedown, our review before public release); §8 AI drafting for foundations behind a switch; §10 the branding exception extends to foundations |
| 0.89 | 2026-12-11 | Repo layout: `apps/lessonstore`, the foundation lesson store (foundations FO-c1, ADR-0028) |
| 0.90 | 2026-12-12 | Logged from the planning chat: §3 "Competitions" and "Event builder" lines, every kind of competition and hosted event behind on/off switches (competitions §4.7, event builder EV-32), including foundations |
| 0.91 | 2026-12-12 | Logged from the planning chat: §2.8 our own code free for non-commercial use in a public repository, the back office closed; §9.12 the open/closed boundary; §3 back office "Modules" line (spec `docs/specs/modules.md`) |
| 0.92 | 2026-12-12 | LIC-1: the code all rights reserved (`LICENSE`, `UNLICENSED` in every `package.json`) until the public licence; the boundary checked by `scripts/boundary.test.ts` |
| 0.93 | 2026-12-13 | Owner decision: content in `content/` moves from CC BY-SA 4.0 to CC BY-NC-SA 4.0 (§2.8, `content/LICENSE.md`) |
| 0.94 | 2026-12-13 | Repo layout: `packages/modules`, the module register and check (modules MOD-a, migration 0178) |
| 0.95 | 2026-12-13 | Commands: `npm run library-calibrate`, the community library judge's calibration run (project library PL-a5a) |
| 0.96 | 2026-12-13 | Commands: `npm run load-test`, the load test runner (resilience and security RS-f1) |
| 0.97 | 2026-12-14 | Owner decision: ADR-0029 accepted (AI helper and back-office specs private, migrations re-cut into a public and a private baseline (M3), a new GitHub organisation for the public repository); repo layout `packages/safety` |
| 0.98 | 2026-12-14 | Logged from the planning chat (#520): §2.8 and §9.12, the repository split moves to version 2, after launch; §9.12 build with the split in mind, every new part classed in `docs/split-classes.json` (checked by `scripts/split-classes.test.ts`, SPLIT-1), one class per migration |
| 0.99 | 2026-12-14 | Lesson format: `lab_view` (electronics lab EL-f2: a lesson locks the lab to one view); the lab opens in Breakout first |
| 1.00 | 2026-12-15 | Lesson format: `cyber` (Cyber topics a lesson uses); repo layout `content/cyber` (cyber CY-a1) |
| 1.01 | 2026-12-15 | Lesson format: `machine_drive` (machines TI-c2e1: a Try it machine turned by the program's motor in the editor) |
| 1.02 | 2026-12-15 | Repo layout: `content/cyber/<id>/narration/` (cyber CY-b2: reviewed recordings with word timings for Read to me) |
| 1.03 | 2026-12-15 | Commands: `npm run helper-safety` takes the prompt versions to test (cyber CY-d1: `adult-v2`, `child-v2`) |
| 1.04 | 2026-12-15 | Owner decision: ADR-0030 accepted (ESP32 firmware from a computer or from the phone); repo layout `content/controllers` (electronics lab EL-j2a) |
| 1.05 | 2026-12-15 | Lesson format: `controllers` (the boards a lesson works with, electronics lab EL-j2e); controller profiles reviewed and withdrawn in the back office (migration 0221) |
| 1.06 | 2026-12-16 | Commands: `npm run gallery`, the brand gallery for the owner (CI-1b) |
| 1.07 | 2026-12-16 | Repo layout: `apps/live`, the live sessions service (LS-2b) |
| 1.08 | 2026-12-16 | Repo layout: `content/voice` (voice VO-c1: reviewed phrase recordings, played before the phone's voice) |
| 1.09 | 2026-12-16 | Commands: `npm run voice-make`, Read to me files made on our own machine with Kokoro (voice VO-a2a) |
| 1.10 | 2026-12-16 | Commands: `npm run voice-make` makes lesson files too (safety notes first; voice VO-a2b1) |
| 1.11 | 2026-12-16 | Commands: `npm run voice-make --kind home` makes Try at home files (the parent's question, then the steps; voice VO-d2a) |
| 1.12 | 2026-12-16 | Repo layout: `content/home/voice` (voice VO-d2b: the weekly questions' voice notes); commands: `voice-make --kind weekly` |
| 1.13 | 2026-12-16 | Commands: `voice-make --kind courses` makes teacher course module files (in `content/courses/modules/<id>/narration`; voice VO-d4) |
| 1.14 | 2026-12-17 | Logged from the planning chat: §6 repo layout `content/guides`, how-to guides for the tools (spec `docs/specs/guides.md`); guides GD-a: the guide engine in `packages/ui` |
| 1.15 | 2026-12-17 | Lesson format: `lab_stage` (guides GD-b1: the lab's four stages; a lesson sets the stage and raises the device's) |
| 1.16 | 2026-12-17 | Guides reviewed and withdrawn in the back office (guides GD-a2, migration 0266) |
| 1.17 | 2026-12-17 | Logged from the planning chat (#619): §2.6 registering is free and anyone can try the first 5 of everything (`docs/specs/access-and-profile.md`); §7 learners' birth year and month approved for impact age groups and event categories; §7 full names at events only under `docs/specs/event-names.md` |
| 1.18 | 2026-12-18 | Logged from the planning chat: §3 front office "AI Lab" line (spec `docs/specs/ai-lab.md`); §6 repo layout `content/ai` (AI topics, same format as Cyber); lesson format `ai: []` (AI topics and trainers a lesson uses) |
| 1.19 | 2026-12-18 | Logged from the planning chat: §3 front office "Event builder" line: QR check-in, tickets (free and paid) and door sales, money straight to outside organisers, booking fees, event services priced with switches (event builder §4.4) |
| 1.20 | 2026-12-18 | AI Lab AI-a1: the `ai_lab` and `junior` site switches and modules, `ai_lab_sound` and `ai_lab_camera` behind their legal switches (migration 0277); `ai: []` names AI Lab trainers until the topics come |
| 1.21 | 2026-12-18 | Logged from the planning chat: §3 front office "Learn your way" line (spec `docs/specs/learn-your-way.md`); §6 repo layout `content/paths`; lesson format `level` (optional override) and `interests` |
| 1.22 | 2026-12-19 | Lesson format: optional `level` (learn your way LW-8); left out, the build works it out from phase, grades, hardware, AI and prerequisites and lists each lesson's level in the build log |
| 1.23 | 2026-12-19 | Lesson format: `interests` built (learn your way LW-13), facts left out of `translated_from`; a repeated `level` line removed |
| 1.24 | 2026-12-19 | Lesson format: `family` (family projects, learn your way LW-18): a younger and an older role in the same build; translations carry their words |
| 1.25 | 2026-12-21 | §9.11: the queue check (QUEUE-1, `scripts/queue.test.ts`): CI fails when an unticked item leaves `docs/next.md` without being ticked or named as removed |
| 1.26 | 2026-12-22 | Logged from the planning chat (#739): §3 "Build together" line, children's voice only with their own parent's yes for each session (parents accountable, listening muted); §7 "Build together voice" line, no teacher role. BT-D built (migrations 0375–0377) |
| 1.27 | 2026-12-24 | Commands: `voice-make --engine` names an engine from `scripts/voice-make/engines.ts` (code and weights allow commercial use; Kokoro, Chatterbox) and `--sample` a consented adult's voice (voice VO-P1, ADR-0031) |
| 1.28 | 2026-12-25 | Logged from the planning chat: §3 front office "Open designs library" line; §6 repo layout `content/open-designs` (spec `docs/specs/open-designs.md`). OD-a1 built: the source block and licence check, the `open_designs` switches and module (migration 0485) |
| 1.29 | 2026-12-25 | Logged from the planning chat: §8 back office "AI drafting for proposals and content" (spec `docs/specs/growth-engine.md`) |
| 1.30 | 2026-12-26 | Logged from the planning chat: §2.6 free at the core, schools and clubs teach classes free within an allowance (by default one teacher, one grade, up to 40 learners), more paid or sponsored (spec `docs/specs/allowances.md`); §3 front office "Nuggets" line; §6 repo layout `content/nuggets` (spec `docs/specs/nuggets.md`). NG-a built: the Nugget format checked at build, the `/nuggets/` pages, the three goals in the code editor, the `nuggets` switch and module (migration 0512) |
| 1.31 | 2026-12-27 | Owner decision: Sakha is part of Robots For All, so the kit name may show on renders, kit pictures and public pages (§10; `docs/kit-design-rules.md` §3) |
| 1.32 | 2026-12-29 | Lesson format: optional `journey` and `art` for the build ticket (app pages revamp v1.1, `docs/design/revamp/README.md` §1); `art` is a fact, left out of `translated_from` |
| 1.33 | 2026-12-29 | Logged from the planning chat (#984): §3 back office "Team" line (staff identity kit and employee onboarding, existing Back-office roles; spec `docs/specs/staff-kit.md`); §7 "Full names": adult staff's full names on their Hello page, card, signature and letterhead, consent in the employment contract. SK-1 built: staff profiles (migration 0570, private), `content/site/staff.json`, Rashid's Hello page at `/rashid` with its vCard |
| 1.34 | 2026-12-31 | Repo layout: `packages/places`, the provinces and places table for the place maps, moved from the back office so the Foundation console's map can use it (impact reporting IR-7b2b2b2) |
