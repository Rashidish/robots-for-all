# Spec: Modules: every feature switched on or off, per organisation

> **Version:** 0.83 · **Date:** 2026-12-30 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-12, planning chat)
> Builds on: site feature switches (`content/site/settings.json`), legal switches (migration 0091), competition switches (competitions §4.7, CPT-8, migration 0176), foundation licence switches (foundations FO-20, migration 0169), organisations and roles (M5), the back office.

## 1. Purpose

Owner (2026-12-12): *"Functionalities must be modular, with the ability to switch them on or off across the platform. I want to manage per organisation. If it's on for a specific organisation, they can manage it for their organisation. This lets us provide functionality on a need basis."*

So every feature of the platform becomes a **module**. From the back office we decide which modules each organisation (school, club, family group, foundation, event organiser) has; inside an organisation, its own admin decides where the granted modules are used (centres, classes, teachers).

This replaces one-off switches with one system. The competition switches (CPT-8) and the foundation licence switches become modules in it, with no change in behaviour.

## 2. Levels and the order they are checked

A module is available to a person only if **every** level allows it:

1. **Legal switch** (where the module has one): off until the lawyer's sign-off is recorded (CLAUDE.md §7). Never overridden by any level below.
2. **Platform**: the module's site switch in the back office. Off hides it everywhere.
3. **Organisation**: the organisation's own setting in the back office, **on or off**, if one is set; otherwise the **default for its kind** (schools, clubs, families, foundations, event organisers, and people with no organisation).
4. **Licence** (foundations only): what its licence allows (foundations FO-20); the back office cannot grant more than the licence.
5. **Inside the organisation**: the organisation's admin can switch a granted module on or off for a centre, class or teacher. They can narrow what we granted, never widen it.
6. **Consent and the module's own rules** still apply on top: for example, children's voice in Build together needs the teacher's switch and a parent's consent; the AI helper for children needs a parent's consent.

Personal learners and families with no organisation get the defaults for their kind.

## 3. Kinds of module

| Kind | Rule |
|---|---|
| **Core learning** | Free at the core (CLAUDE.md §2.6). We can switch it off only for the whole platform (for example maintenance or a safety problem), never sell it or withhold it from one organisation. An organisation's own admin may hide it for its classes (for example a school that doesn't want Junior). |
| **Add-on** | Can be granted per organisation, by default or as part of a package (§6). |
| **Legal** | Also needs its legal switch (level 1). |

## 4. The module list (first version)

| Group | Module | Kind | Notes |
|---|---|---|---|
| Learning | Lessons and library, templates and answer sheets | Core | |
| | Junior (picture blocks, missions, stories) | Core | Platform switch in the back office (AI Lab AI-3) |
| | AI Lab: trainers, robots that learn, AI topics (`ai_lab`) | Core | Platform switch (`docs/specs/ai-lab.md` AI-3) |
| | AI Lab sound trainer (`ai_lab_sound`) | Add-on + legal | `ai_lab_sound`; teacher's switch and parent consent for children |
| | AI Lab camera trainer (`ai_lab_camera`) | Add-on + legal | `ai_lab_camera`; objects only, faces refused |
| | Machines and Electronics libraries | Core | |
| | Block editor, micro:bit flashing, simulator and robot worlds | Core | |
| | Python pathway | Core | |
| | Electronics lab | Core | |
| | Seasons | Add-on | |
| Teaching | Classes, progress and badges (accounts) | Core | Its size is limited by allowances (`docs/specs/allowances.md`, owner 2026-12-26): free within the allowance, more by package or sponsor |
| | Certificates | Add-on | |
| | Submissions | Add-on | |
| | Formal assessment (markbook, SA-SAMS, moderation) | Add-on | AI first moderator is its own module below |
| | Teacher courses (SACE) | Core | |
| AI | AI helper for adults | Add-on | Cost caps per person and per organisation |
| | AI helper for children | Add-on + legal | Parent consent |
| | AI first moderator in assessment | Add-on | |
| | AI drafting of lessons | Add-on | Foundations, under licence (FO-26) |
| Working together | Build together (buddy sessions, driver and navigator) | Add-on | |
| | Build together voice | Add-on + legal | Teacher's switch and parent consent for children |
| | Community project library | Add-on | |
| | Live help sessions (coaching) | Add-on | Verified coaches only |
| Competitions and events | Competitions: each kind (community, official, simulator, real-robot, match play) | Add-on | From CPT-8 |
| | Hosted events (event builder) | Add-on | From CPT-8 / EV-32 |
| | Event QR check-in (`event_checkin_qr`) | Add-on | EV-33 to EV-38 |
| | Event tickets (`event_tickets`) | Add-on + legal | `event_payments` for paid tickets; `event_payments_external` for outside organisers (EV-39 to EV-50) |
| | Event door sales (`event_door_sales`) | Add-on + legal | `event_payments` |
| | Event booking fee (`event_booking_fee`) | Add-on | Rates per kind of organiser (EV-46) |
| | Event services pricing (`event_services_pricing`) | Add-on | Each event function priced and switched (EV-47) |
| | Guest teams | Add-on + legal | `guest_teams` |
| | Sponsors, prizes | Add-on + legal | |
| Families | Parent engagement: weekly question, Try at home | Add-on | |
| | Parent channels: WhatsApp, SMS, email (each its own) | Add-on | Message caps per organisation |
| | Newsletter | Add-on | |
| Parts and kits | Price list (prices and totals in *What you need*) | Add-on | |
| | Where to buy | Add-on | |
| | Class kits | Add-on | |
| | Kit store and sponsor a kit | Add-on + legal | |
| Foundations | Foundation workspace, own lessons, programmes | Add-on + legal | `foundations`; licence switches |
| Reports | Impact reports for the organisation | Add-on | |
| | Monthly performance reports | Add-on | |
| | Paper use | Add-on | |

New features add their module to this list in their own spec. Claude Code keeps the list in one checked file used by the site, the services and the back office: `packages/modules/src/modules.ts` (MOD-a), mirrored in the database by migration 0178 and kept the same by a test. Built as 43 modules: the channels are `parent_whatsapp`, `parent_sms` and `parent_email`; competitions are a master `competitions` module with one module per kind; the AI helper for children, Build together voice, sponsors and prizes have no legal switch: parental consent and their own switches cover them (owner decision, 2026-12-13), so the *+ legal* in §4 means consent for these, not a legal switch.

## 5. Requirements

### 5.1 The module register and checks

| ID | Requirement |
|---|---|
| MOD-1 | **One register** of modules (id, name, group, kind, legal switch if any, modules it depends on, default per kind of organisation), in one checked file shared by the site, every service and the back office. A module that depends on another is off whenever that one is off (for example Build together voice needs Build together). |
| MOD-2 | **One check** answers "is module X on for this person, here?", in the order of §2, used by every page, the site's offline code and every service (helper, notify, rooms, files, shop, compete, lesson store, cert, signin). |
| MOD-3 | **The server checks**, not only the page: a service refuses a call for a module that is off, and database rules or triggers block writes for it (as CPT-8 does for competitions). |
| MOD-4 | **Existing switches move in** without changing behaviour: the site feature switches become platform level; CPT-8's kind, organiser and per-organisation switches and the foundations licence switches become module settings. |

### 5.2 Back office

| ID | Requirement |
|---|---|
| MOD-5 | **Modules screen per organisation**: every module with its state at each level and why (for example *Off: platform switch*, *On: package Programme*), an on, off or *use default* choice per add-on module, and a reason for every change. |
| MOD-6 | **Defaults per kind of organisation** on one screen (schools, clubs, families, foundations, event organisers, no organisation). |
| MOD-7 | **Bulk changes**: apply a setting to a list of organisations (for example the pilot schools) or to a whole kind, with a preview of who changes. |
| MOD-8 | **Platform switches** for every module on one screen, with legal switches shown and linked to their sign-off. |
| MOD-9 | Every change is in the **audit log** (who, when, what, why), and an owner role is needed for platform switches and packages. |

### 5.3 Inside the organisation

| ID | Requirement |
|---|---|
| MOD-10 | The organisation's admin (school admin, club lead, family group owner, foundation admin, event organiser admin) gets a **Modules** page in their console listing the modules granted to them. |
| MOD-11 | They can switch a granted module on or off for **centres, classes or teachers**, and set the module's own settings where it has them (for example AI helper caps per teacher within the organisation's cap, which parent channels the classes use). |
| MOD-12 | They see modules we haven't granted as *Not included*, with a way to ask for it (a request to our back office), never a price unless the funding model sets one. |
| MOD-13 | Teachers see in their class settings which modules the class has, and can switch off (not on) a module for their own class where the organisation allows it. |

### 5.4 What switching off does

| ID | Requirement |
|---|---|
| MOD-14 | The module's pages, buttons and links disappear, and its services refuse new work. |
| MOD-15 | **Nothing is deleted.** Work already done stays and is read-only where that makes sense (results, certificates already issued, submissions, reports); switching back on carries on where it stopped (as CP-39). |
| MOD-16 | The people affected are told in plain words (*Your school has switched off Build together*), never with an error. |
| MOD-17 | **Offline**: the device keeps the person's module list with their sign-in and uses it offline; changes apply at the next connection. Lessons kept offline stay readable (core learning). |

### 5.5 Packages

| ID | Requirement |
|---|---|
| MOD-18 | A **package** is a named set of add-on modules (for example *Community*, *Programme*, *Partner*) set in the back office and applied to an organisation in one step; an organisation can have one package plus its own extra settings. |
| MOD-19 | Packages carry **no price** until the funding model sets one (parked); the back office shows which organisations have which package, for reporting and later billing. |

### 5.6 Reports

| ID | Requirement |
|---|---|
| MOD-20 | The back office can report which modules and packages each organisation has, and how much each module is used (counts only, as impact reporting), to decide what to offer and, later, to bill. |

### 5.7 Sub-switches and limits (v0.3)

Owner (2026-12-12): *"For each function and sub-function I would like an on/off switch and a throttle (max and min), to better manage the platform and make the back office complete."* Decided: switches only where a sub-function costs money, carries risk or may be sold separately (about 60 to 80 in all, §5.8), not on every item of the platform map.

| ID | Requirement |
|---|---|
| MOD-21 | **Sub-switches**: a module can declare sub-switches in the register (MOD-1), each with an id, a name, a default per kind of organisation and the module it belongs to. A sub-switch is checked by the same check (MOD-2) through the same levels (§2), and is off whenever its module is off. |
| MOD-22 | **Limits**: a module or sub-switch can declare limits in the register, each of one of five kinds: **rate** (per minute or hour), **quota** (per day or month, counts or rand), **size** (file size, length, people in a room), **at once** (how many running together) and **quality** (for example video bitrate). Each limit has a unit, what it is counted per (person, class, organisation, platform) and a default. |
| MOD-23 | **Bounds in code**: each limit declares a **hard floor and ceiling** in the register. The back office sets values only inside them. Safety limits (for example the electronics lab's 6 V cap, the minimum group of 10 in reports, children's stricter AI caps) are bounds the back office can tighten, never loosen. A minimum is set only where it means something (for example the lowest bitrate that keeps a live session usable). |
| MOD-24 | **Levels for limits**: platform, then each kind of organisation, then each organisation, then inside the organisation (centre, class, teacher). Each level can only set a value **within** the level above (an organisation's admin narrows, never widens). The value used is the tightest of all levels. |
| MOD-25 | **The server enforces every limit**, not only the page. Counts live where the service already keeps them (database or the service's own store); settings are cached at the edge with a short life so checking adds no noticeable delay or cost. |
| MOD-26 | **Reaching a limit is never a dead end**: the person is told in plain words what happened and when it resets (*Your class has used today's AI questions; they come back tomorrow*), and the module falls back where it can (cached answers, the in-app inbox instead of SMS, a queue, a lower video quality, offline work). No error codes. |
| MOD-27 | **Usage against limits** in the back office for each module and organisation (counts only, MOD-20), with a warning at 80% and at 100%, shown on the back-office home and, for an organisation's own limits, on its admin's Modules page. |
| MOD-28 | **Preview before saving**: every change to a switch or limit shows who it affects and their current usage against the new value. A change that would cut off people using the feature now, or switch a module off for more than one organisation, needs a second confirm. |
| MOD-29 | **Emergency stop** per module and sub-switch at platform level (owner role): off at once everywhere, with a reason, shown on the back-office home until it is lifted. It is a platform switch (MOD-8) with a one-click path. |
| MOD-30 | Every change to a sub-switch or limit is in the **audit log** (MOD-9) with the old and new value and a reason. |
| MOD-31 | **Existing caps move in** without changing behaviour: the helper's caps (M6), parent-channel caps (parent engagement), message caps, room and session limits, upload sizes and the live data saver become limits in the register. |
| MOD-32 | **Back-office screens are built from the register**: a new sub-switch or limit declared by a feature appears in the back office, with its bounds and help text, without hand-building a screen. A test fails if a declared limit is not enforced by its service. |

### 5.8 The sub-switches and limits (first version)

Each feature's own spec can add to this list. Limits marked **safety** have bounds the back office can only tighten.

| Module | Sub-switches | Limits |
|---|---|---|
| Lessons and library | Printable PDFs; answer sheets; offline download of a whole phase | Pages per print job (size) |
| Junior | Stories; recorded voices (filtered on the device) | Voice clip length (size, **safety**) |
| Block editor and simulator | micro:bit flashing; robot worlds; seasons | Programs saved per learner (quota) |
| Python pathway | Write and Build stages | — |
| Electronics lab | Saving circuits; handing in circuits | Voltage cap 6 V (**safety**); parts per circuit (size) |
| Classes and accounts | Teachers creating learner accounts; parents creating accounts; nicknames shown to classmates | Learners per class (size); classes per teacher (size) |
| Certificates | Names on certificates; public check page; badge wall; class wall; posters (badge wall spec) | Certificates per day per organisation (quota) |
| Submissions | Photos; video; face blur (**safety**, legal); Collect mode | Photo size and count (size); video length (size); storage per organisation (quota) |
| Formal assessment | SA-SAMS sheet; moderation; AI first moderator | AI moderations per term (quota) |
| AI helper (adults) | Lesson pages; home page; Common questions; troubleshooting photos | Questions per person per day (quota); rand per organisation per month (quota); rand for the platform per month (quota); questions per minute (rate) |
| AI helper (children) | Lesson pages only (no other) | Questions per child per day (quota, **safety**); per minute (rate, **safety**) |
| AI drafting (foundations) | Drafting; translations | Drafts per month (quota); rand per month (quota) |
| Build together | Picture messages; driver and navigator swap; family circles; voice (legal, **safety**) | People per room (size); rooms at once per organisation (at once); session length (size) |
| Community project library | Sharing; remixing; reactions (the library has no comments, PL-6); AI judge auto-publish | Shares per learner per week (quota); AI judge runs per day (quota) |
| Live help sessions | Group sessions; recording off (fixed); learner hand-raise | Sessions at once (at once); people per session (size); video quality, data saver minimum and ceiling (quality); session length (size) |
| Competitions | Each kind (CPT-8); public leaderboards; anonymous view counts | Entries per learner per competition (quota); reruns per hour on the service (rate) |
| Event builder | Hosted events; guest teams (legal); branding of outside organisations; big screen | Events at once per organiser (at once); teams per event (size) |
| Parent engagement | Weekly question; Try at home; parent badges; public badge page | Questions per parent per week (quota) |
| Parent channels | WhatsApp; SMS; email; in-app inbox (always on as the fallback) | Messages per organisation per month for each paid channel (quota); rand per month (quota); messages per minute (rate) |
| Newsletter | Child edition; email; WhatsApp | Issues per month (quota) |
| Parts and kits | Price list; Where to buy; class kits | — |
| Kit store | Checkout (legal); sponsor a kit; deliveries | Orders per day (quota) |
| Foundations | Own lessons; programmes; release to public (licence); branding; AI drafting | Own lessons (size, from licence); **sites** (schools and centres, size, from licence); members never limited (licences per site only, owner 2026-12-20) |
| Reports | Organisation impact; monthly performance; paper use; public `/impact/` | Minimum group size 10 (**safety**); report runs per organisation per day (quota; exports stay free, owner 2026-12-30) |
| Teacher courses | Certificates; PD points to SACE | — |

## 6. Rules that don't change

- **Free at the core:** core learning is never part of a paid package (§3).
- **Child safety:** switching a module on never skips a legal switch, a parent's consent or a module's own safety rules.
- **Privacy:** module settings hold no learner data; usage is counted, not tracked per person.
- **Open and closed parts** (CLAUDE.md §9.12): the module register and the check (MOD-1, MOD-2) are shared code that can go public; managing grants, packages, bulk changes and module reports (MOD-5 to MOD-9, MOD-18 to MOD-20) lives only in `apps/admin`. The protection never depends on the check's code being secret: grants live in our database and our servers enforce them.

## 7. Threat notes

- **Someone switching on more than granted:** the check (MOD-2) runs on the server; an organisation's admin can only narrow; services refuse calls for modules that are off.
- **Stale settings on a phone:** offline lists expire at the next connection; servers always use the current setting.
- **Mistakes in the back office:** reasons, the audit log, bulk previews and an owner role for platform and package changes.

## 8. Acceptance criteria

1. Switching Build together off for one school hides it for that school only; its classes are told; nothing is deleted; switching it on again restores the rooms as they were.
2. With the AI helper on for a foundation's whole organisation, its admin can switch it off for one centre, and learners there no longer see it; the helper service refuses their calls.
3. A school's admin cannot switch on a module we haven't granted, through the page or the service.
4. A legal module stays off for an organisation set to on, until its legal switch is on.
5. Applying the *Programme* package to five pilot schools in one step shows a preview, logs the change, and gives all five the same modules.
6. A core module can't be switched off for one organisation from the back office; it can be hidden by that organisation's own admin.
7. Competitions and foundation licence switches behave exactly as before after the move (MOD-4).
8. Setting a school's AI helper quota to 20 questions a day stops the 21st question on the server, tells the teacher when it comes back, and offers cached answers; the school's admin can lower it for one class but not raise it above 20.
9. The back office refuses a children's AI cap above its ceiling and an impact report group below 10.
10. Lowering rooms at once for a school that has rooms running shows who is affected and needs a second confirm.
11. An emergency stop on SMS switches it off everywhere at once; parents get messages in the in-app inbox instead.
12. A new limit declared in the register appears in the back office with its bounds without a new screen, and the test fails if its service does not enforce it.

## 9. Work plan (queued in `docs/next.md`)

- **MOD-a** the register, the check and the move of existing switches (MOD-1 to MOD-4).
- **MOD-b** back office: per organisation, defaults per kind, platform switches, bulk changes, audit (MOD-5 to MOD-9).
- **MOD-c** every service and page uses the check; switching off as MOD-14 to MOD-17. In four parts: c1 the person's module list (kept offline) and Build together; c2 the AI helper, live sessions and parent engagement; c3 submissions, formal assessment, certificates and reports; c4 competitions, events, community projects, the newsletter and the parts pages.
- **MOD-d** inside the organisation: the Modules page for organisation admins, class and teacher level (MOD-10 to MOD-13).
- **MOD-e** packages and module reports (MOD-18 to MOD-20).
- **MOD-f** sub-switches and limits in the register and the check, bounds, server enforcement, existing caps moved in (MOD-21 to MOD-26, MOD-31).
- **MOD-g** back office for sub-switches and limits: screens built from the register, usage against limits, preview and second confirm, emergency stop, audit (MOD-27 to MOD-30, MOD-32), then the §5.8 list wired module by module.
- ⏸ Owner review on the drafts preview.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-12 | First draft from the planning chat (owner, 2026-12-12) |
| 0.2 | 2026-12-12 | §6: the open and closed parts (CLAUDE.md §9.12) |
| 0.13 | 2026-12-13 | MOD-d3 built: module requests in the back office (grant or decline with a reason) |
| 0.14 | 2026-12-13 | MOD-e1 built: packages (one per organisation, after its own setting and before the kind default) |
| 0.15 | 2026-12-13 | MOD-e2 built: module report (packages and add-ons per organisation, uses per module, small counts empty) |
| 0.16 | 2026-12-13 | MOD-f1 built: the sub-switch and limit register (today's switches and caps, with their bounds) |
| 0.17 | 2026-12-13 | MOD-f2 built: sub-switches and limits in the database (values per level, the server's checks, today's caps read unchanged) |
| 0.18 | 2026-12-13 | MOD-f3a built: the AI helper's caps through the module limits (class values, children's safe maximum) |
| 0.19 | 2026-12-13 | MOD-f3b built: parent-channel caps, the per-parent limit and Build together room sizes through the module limits; fixed limits kept in code and tested against the register |
| 0.20 | 2026-12-13 | MOD-g1 built: the limits screen from the register, preview and second confirm, the enforcement test; MOD-g split into g1 to g4 |
| 0.21 | 2026-12-13 | MOD-g2a built: use against limits in the back office (platform month, busiest class, fullest room), warnings at 80% and 100% |
| 0.22 | 2026-12-13 | MOD-g3 built: the emergency stop per module (sub-switches with MOD-g4) |
| 0.23 | 2026-12-13 | MOD-g2b built: the organisation admin's use against its limits and its own class values |
| 0.24 | 2026-12-14 | MOD-g4a built: Build together's room length read by the rooms service, 15 minutes to 2 hours (migration 0200) |
| 0.25 | 2026-12-14 | MOD-g4b built: the kit store's orders a day per adult, 1 to 10, platform only (migration 0201) |
| 0.26 | 2026-12-16 | MOD-g4c built: Junior's Stories is a sub-switch of the Junior module (`junior.stories`, site switch `junior_stories`, on; migration 0252). Off, `/code/junior/stories/` says so and loads nothing, and the Junior page hides its link. |
| 0.64 | 2026-12-27 | MOD-g4at built: entries per learner per competition (§5.8, Competitions) is the limit `competitions.entries_per_entrant` (migration 0514), set for the platform, a kind or the organiser's organisation (official competitions read the platform's value) between 1 and 20, default 20, so nothing changes today; counted per competition, not per day, so declared as a size. `set_competition_attempts` refuses above the value in plain words and a new competition starts at 5 or the value, whichever is fewer; competitions already set keep their number, so nobody's entries change while one is open |
| 0.65 | 2026-12-27 | MOD-g4av and MOD-g4aw built. Reruns per hour on the service (§5.8, Competitions) is the limit `competitions.reruns_per_hour` (migration 0515), a rate for the platform, default 10 000 so nothing changes today: past it, `service_rerun_plan` sends the entry to the organiser's device, as when the service can't rerun it, so nothing is refused. AI judge runs per day (§5.8, Community project library) is the limit `community_projects.judge_runs_day` (migration 0516), a quota for the platform between 0 and 5 760, default 1 440 (the most the five-minute job takes today): counted over the last 24 hours, past it `library_judge_take` hands out nothing and the shares wait as Being checked; 0 stops the judge without touching the owner's kill switch |
| 0.66 | 2026-12-27 | MOD-g4au and MOD-g4ax built. Teams per event: teams per event (§5.8, Event builder; the event builder sits in the competitions module, as the branding pack does) is the limit `competitions.teams_per_event` (migration 0521), a size set for the platform, a kind or the organiser's organisation (official events read the platform's value) between 2 and 500, default 500 (the registration block's own ceiling), so nothing changes today. `set_event_settings` refuses a registration block asking for more teams than the value in use, in plain words; events already set keep their number until the organiser saves the settings again, so no registered team loses its place; nothing is deleted. Events at once per organiser (§5.8, Event builder) is the limit `competitions.events_at_once` (migration 0519), at once for the platform, a kind or one organisation between 1 and 1 000, default 1 000 so nothing changes today: an event counts while it is open and not yet closed (official events have no organisation and aren't counted); opening one more past the value is refused in plain words (when one ends, or cancel one), and events already open stay open when the value is tightened |
| 0.67 | 2026-12-27 | MOD-g4ay built: shares per learner per week (§5.8, Community project library) is the limit `community_projects.shares_per_week` (migration 0522), a quota per person over the last 7 days, set for the platform, a kind or the organisation the share is credited to (a learner's school or club, or the adult's chosen organisation) between 0 and 50, default 50 so nothing changes today. Counted per maker (learner, or adult sharing directly) from the new projects first shared in the last 7 days (`first_shared_at`, which a re-share doesn't move); a re-share after changes were asked for is never counted or refused. Past it the share is refused in plain words and the share screen says to share again in a few days; 0 takes no new project; projects already shared stay and nothing is deleted |
| 0.68 | 2026-12-27 | MOD-g4az, MOD-g4ba and MOD-g4bb built (§5.8, Live help sessions). People per session is the limit `live_sessions.people_per_session` (migration 0529), a size for the platform, a kind or the session's organisation (the class's school or club, or the organisation it is for; public sessions read the platform's value) between 1 and 200, default 50 (the platform's `live_settings.max_learners`, which it replaces), so nothing changes today; past it, `live_schedule` refuses in plain words, where before the host's number was quietly cut. Sessions at once is `live_sessions.sessions_at_once`, at once for the same levels between 1 and 1 000, default 1 000: the organisation's sessions overlapping the new one's time and neither cancelled nor ended (public sessions belong to no organisation and aren't counted; the live server's capacity, RS-6, still covers every session). Session length is `live_sessions.session_minutes`, a size between 15 and 180 minutes, default 180. Sessions already scheduled keep their size and length; nothing is deleted. Video quality and the data saver (quality) stay in `packages/live` |
| 0.69 | 2026-12-27 | MOD-g4bc built: rooms at once per organisation (§5.8, Build together) is the limit `build_together.rooms_at_once` (migration 0530), at once for the platform, a kind or the organisation between 1 and 1 000 (default 1 000, so nothing changes today). Counted from the organisation's rooms not closed and opened in the last 2 hours; only opening a new room is refused, in plain words, joining one already open never is, so lowering it closes no room and cuts nobody off (acceptance 10's second confirm still applies to a platform change). Build together's session length is `build_together.room_minutes` (MOD-g4a) |
| 0.70 | 2026-12-28 | MOD-g4bd built: AI moderations per term (§5.8, Formal assessment; the AI first moderator is its own add-on module, `ai_moderator`) is the limit `ai_moderator.moderations_per_term` (migration 0531), a quota per school over the term (the calendar quarter, as `term_of`; limits gain the window `term`), set for the platform, a kind or the school between 0 and 100 000, default 100 000 so nothing changes today. Counted as the owner's term cap already was (the school's AI task reviews and marking views and runs handed out, tasks and learners together); the tightest of the limit and the owner's term cap in *AI moderation* applies, and the daily cap stays. Past it, `ai_task_review_take` and `ai_marking_take` hand out nothing for that school, so the AI step waits and moderation carries on with people only (H-5); 0 hands nothing to the AI there; nothing already moderated is touched |
| 0.71 | 2026-12-28 | MOD-g4be built: issues per month (§5.8, Newsletter) is the limit `newsletter.issues_per_month` (migration 0532), a quota for the platform only (the newsletter is one for everyone) between 1 and 7, default 7 (a month's regular issue and its six specials), so nothing changes today. Counted from the issues already published for that issue's own month; past it, `newsletter_issue_publish` refuses in plain words and the issue stays a draft; issues already published stay and nothing is withdrawn |
| 0.72 | 2026-12-28 | MOD-g4bf and MOD-g4bg built (§5.8, AI drafting (foundations); the module `ai_drafting`). Drafts per month is the limit `ai_drafting.drafts_per_month` and rand per month `ai_drafting.rand_per_month` (migration 0540), quotas per foundation over the calendar month, set for the platform, a kind or one foundation; drafts between 0 and 2 000 (default 2 000, the licence cap's own ceiling), rand in cents between 0 and 10 000 000 (R100 000, default), so nothing changes today. Counted as the licence caps (FO-29) already were: the month's drafts asked for (not those failed because the switch went off) and their cost. The tightest of the licence's month cap and drafts per month applies, and `foundation_drafting_usage` shows it; past either limit, `ask_foundation_draft` refuses in plain words. A draft's cost is known once it is made, so the rand limit stops the next ask, never a draft already waiting; the day cap and the helper's platform budget stay; nothing is deleted |
| 0.73 | 2026-12-28 | MOD-g4bh built: video length (§5.8, Submissions) is the limit `submissions.video_seconds` (migration 0541; limits gain the unit `seconds`), a size for the platform, a kind or one school or club between 5 and 15 seconds, default 15 (the fixed length until now), so nothing changes today. The tightest of the platform and every school or club of the hand-in (for the phone, of the learner's classes and the task) applies: `my_video_rules` gives it as `max_seconds`, the phone stops recording there and its words say the number, and `begin_video_upload` refuses a longer clip in plain words. Clips already handed in stay; nothing is deleted |
| 0.74 | 2026-12-28 | MOD-g4bi built: storage per organisation (§5.8, Submissions) is the limit `submissions.storage_per_organisation` (migration 0542), in bytes for the platform, a kind or one school or club between 0 and 1 TB, default 1 TB so nothing changes today. Declared a size, not a quota: it is what is stored, with no window. Counted as the bytes stored for the learners in the organisation's classes (each learner's own 50 MB, FR-S12, stays), so a deleted file frees its space. Past it a new photo, program or clip ticket is refused with a quota message; the files service answers storage full (507) and the phone says the school's storage is full (i18n). Formal school tasks always go through, as with the learner's own quota, and a learner with no school or club (a family's or a personal learner) is never limited (CLAUDE.md §2.6); nothing is deleted |
| 0.75 | 2026-12-28 | MOD-g4bk and MOD-g4bl built: questions per minute (§5.8, AI helper (adults) and AI helper (children)), counted per person in the clock's minute (migration 0543). An adult's is the limit `ai_helper.questions_per_person_minute`, a rate for the platform only (as their daily cap: an adult may work in several organisations) between 1 and 60, default 10 (the helper service's address limit, which stays). A child's is `ai_helper_children.questions_per_child_minute`, a safety rate (only tightened) for the platform, a kind, the organisation and the class, the tightest of the child's classes, between 1 and 10, default 10; a child asks at most 5 a day, so nothing changes today. Past it, `helper_take` answers `slow_down` before anything else is counted, and the page already says to wait a minute; only questions the helper takes are counted, and nothing about a question is kept |
| 0.76 | 2026-12-28 | MOD-g4bj built: photo count (§5.8, Submissions) is the limit `submissions.photos_per_hand_in` (migration 0546), a size for the platform, a kind or one school or club between 1 and 5, default 5 (the most a lesson may ask for), so nothing changes today. It counts a learner's own lesson hand-ins only: a school's formal task sets its own photos (1 to 5) and Collect mode is the teacher's camera, as formal work also goes past a full storage quota (FR-S12). The tightest of the platform and every school or club of the hand-in applies: `my_photo_rules` gives it as `max_photos`, the phone offers no more photo slots than that and asks for no more (the lesson's least lowered with it, its guided shots first), and a ticket for one more photo is refused in plain words; a photo sent again to its place is never one more. Photos already handed in stay; nothing is deleted. Photo size stays fixed (`submissions.file_bytes`) |
| 0.77 | 2026-12-28 | MOD-g4bm built: messages per organisation per month for each paid channel (§5.8, Parent channels) are the limits `parent_whatsapp.messages_org_month` and `parent_sms.messages_org_month` (migration 0547), quotas per school or club over the calendar month, set for the platform, a kind or one organisation between 0 and 10 000 000, default 10 000 000, so nothing changes today; email costs nothing and has none. Counted from the month's messages sent on that channel about the organisation's learners (a learner in two schools counts for both); messages about no learner belong to no organisation and only the platform's month covers them. Past it, `notify_due` skips the delivery as *organisation limit* and the message goes on to the parent's next channel (checked the same way), or stays in the in-app inbox; nothing sent is touched |
| 0.78 | 2026-12-28 | MOD-g4bn built: certificates per day per organisation (§5.8, Certificates) is the limit `certificates.per_day` (migration 0548), a quota per school or club over the day for the platform, a kind or one organisation between 0 and 10 000, default 10 000, so nothing changes today. Counted from the badge certificate codes dated today for the learners of the school or club (`learner_school`); course, competition and parent badge certificates are never counted. Past it, a new code is refused in plain words and the certificate service answers 429 with those words; the badge is still awarded, a certificate that already has its code always prints again, and learners with no school or club are never limited (CLAUDE.md §2.6). |
| 0.79 | 2026-12-28 | MOD-g4bo built: messages per minute (§5.8, Parent channels) are the limits `parent_whatsapp.messages_per_minute`, `parent_sms.messages_per_minute` and `parent_email.messages_per_minute` (migration 0549), rates for the platform only (a provider's sending rate is the platform's) between 1 and 1 000, default 1 000, far above the 150 a run sends today, so nothing changes today. Counted from the deliveries sent on that channel in the last minute; past it, `notify_due` hands out no more on that channel and the rest stay queued, in order, for the next run. Nothing is skipped, sent another way or deleted, and the in-app inbox (no rate) already has every message |
| 0.80 | 2026-12-28 | MOD-g4bp and MOD-g4bq built: voice clip length (§5.8, Junior) is the safety limit `junior.voice_seconds` and parts per circuit (§5.8, Electronics lab) is `electronics_lab.parts_per_circuit` (migration 0550), both fixed at today's values (5 seconds, the phone's recording cap; 40 parts, the circuit check's), like the lab's 6 V cap: registered and shown in *Modules → Limits* with nothing to set until a service reads them. Nothing changes today |
| 0.81 | 2026-12-28 | MOD-g4br built: checkout (§5.8, Kit store; kit store KS-2) is the sub-switch `kit_store.checkout` (site switch `store_checkout`, on; migration 0551), read for the platform, since an order is an adult's own. Off, the database makes no new order of any kind (from the cart, a quote or a sponsor: sponsoring pays through checkout), the store hides *Check out* and *Order this quote* and says ordering is paused, and `/store/checkout/` and `/sponsor/kits/` say so in place of the form. Kits, prices and quotes stay; orders already placed can still be paid, cancelled, handed off and delivered. The `kit_store` legal switch stays on top. Deliveries, the third kit store sub-switch, waits: once an order is paid the kits are the buyer's, so what switching deliveries off should do needs the owner's word |
| 0.82 | 2026-12-28 | MOD-g4bs built: video quality and data saver's minimum and ceiling (§5.8, Live help sessions) are the quality limits `live_sessions.top_quality` (720p, the highest anyone is sent), `live_sessions.saver_top_quality` (360p, data saver's main view) and `live_sessions.saver_least_quality` (180p, the lowest layer; a least, so higher is tighter) (migration 0552; limits gain the unit `pixels`, a picture's height). All three live in `packages/live` policy, which the session service, studio and learner view share, so they are fixed at today's values, like the lab's 6 V cap: registered and shown in *Modules → Limits* with nothing to set until the session service reads them. Nothing changes today |
| 0.83 | 2026-12-30 | Owner answers (2026-12-30) built. MOD-g4bt: rand per organisation per month (`ai_helper.rand_per_organisation_month`, migration 0572), counted against the organisation of the page asked from (the helper service passes it, the database uses it only if the asker belongs), else the adult's first organisation or the child's first class's; personal learners and adults with no organisation count only against the platform's budget; default R500 like the platform's, so nothing changes until a lower value is set; past it the helper answers *budget*. MOD-g4bu: *exports per day* is report runs per organisation per day (`impact_reports.runs_per_organisation_day`, default 200, migration 0573): each run of a foundation's impact report is counted, exports from a report already shown stay free, owners aren't counted. MOD-g4bv: deliveries (`kit_store.deliveries`, site switch `store_deliveries`, on, migration 0573): every order is delivered, so off, no new order is made and the store says ordering is paused, as with checkout off; orders already placed are still paid, handed off and delivered |
| 0.62 | 2026-12-26 | MOD-g4as built: the branding of outside organisations on their events (event builder EV-26, the branding pack; §5.8 lists it under the event builder, and the pack is set on a competition, so it sits with competitions) is a sub-switch of competitions (`competitions.branding`, site switch `event_branding`, on; migration 0508), read for the platform, a kind and the event's organiser; off, `competition_branding_of` gives no pack and the organiser can't edit it, `set_competition_branding` refuses in plain words, the Branding panel goes and certificates print in our design. A foundation's own branding (FO-40) is the foundations module's and carries on; nothing is deleted |
| 0.61 | 2026-12-26 | MOD-g4ar built: the competition big screen (§5.8 lists "big screen" under the event builder; the screen, `/competitions/screen/`, serves every competition's event day, so it sits with competitions) is a sub-switch of competitions (`competitions.big_screen`, site switch `big_screen`, on; migration 0506), read for the platform since the page is static and shows only what the follow and results pages already show; off, the page says so and loads nothing and the event day and staff pass links to it go; the event day, judging and results carry on |
| 0.60 | 2026-12-26 | MOD-g4aq built: the price list (robot-parts-next §2.2, the catalogue's dated rand ranges and totals), already a module of its own (§5.8 lists it under Parts and kits), gets its site switch as its platform switch (`price_list`, on; migration 0504), read for the platform since the pages are static; off, lesson, recipe and class kit pages, the Try it print and the lab's wiring sheet list the parts and stand-ins with no price or total. The lesson's own cost estimate, the For You cost filter and the kit store's prices stay |
| 0.59 | 2026-12-26 | MOD-g4ap built: the AI judge publishing community projects by itself (project library §4b) is a sub-switch of community projects (`community_projects.ai_publish`, site switch `project_ai_publish`, on; migration 0503), read for the platform, a kind and the organisation the share is credited to, after the owner's kill switch, which it never changes; off, `library_judge_take` hands the judge no share from there and an answer arriving after it was switched off publishes nothing, so the shares wait as Being checked and My projects says checks are paused; the service's own gate still asks for changes; nothing is deleted |
| 0.58 | 2026-12-25 | MOD-g4am built: adults asking the AI helper on lesson pages (M6 FR-1) is a sub-switch of the AI helper (`ai_helper.lesson_pages`, site switch `helper_lessons`, on; migration 0498), read for the platform only, like the home page, since an adult may work in several organisations; off, `helper_take` answers `lessons_off` (nothing counted) for an adult's question on a lesson page, said in plain words, and the adult asks from the account page; children, who ask on lesson pages only, and the Common questions carry on |
| 0.57 | 2026-12-25 | MOD-g4al built: short video hand-ins (submissions §3.3) are a sub-switch of submissions (`submissions.video`, site switch `submission_video`, on; migration 0497), read for the platform, a kind and every school or club of the hand-in, on top of the `video` legal switch, the video settings and the parent's consent; off, the phone is told video isn't allowed (so it asks for photos) and the database takes no new clip; clips already handed in stay |
| 0.56 | 2026-12-25 | MOD-g4ak built: nicknames shown to classmates (§5.8, Classes and accounts), the class's list of nicknames when its code is typed on `/class/` (M5 step 5a), are a sub-switch of accounts (`accounts.class_names`, site switch `class_names`, on; migration 0496), read for the platform, a kind, the organisation and the class; off, `sign_in_roster` gives no names for that class and the page says to sign in with the robot name (AP-c1) or picture name (AP-c2) and picture PIN, or to tap a nickname already signed in on that phone; nicknames stay, and teachers, parents and the learner still see them |
| 0.55 | 2026-12-25 | MOD-g4an and MOD-g4ao built: the newsletter by email (`newsletter.email`, site switch `newsletter_email`) and on WhatsApp (`newsletter.whatsapp`, site switch `newsletter_whatsapp`) are sub-switches of the newsletter module, both on (migration 0483), read for the platform; off, `/newsletter/` offers no sign-up on that channel (and says so when both are off), the database takes no new subscriber on it, and the notify service asks `newsletter_channel_on` before sending any confirmation, issue, alert, invitation or STEM Brief on it; subscribers stay and can still leave (STOP too), test sends to staff carry on, and News in the app is not touched |
| 0.54 | 2026-12-25 | MOD-g4aj built: photos in a learner's own hand-ins, a lesson's or a school task's (submissions §3.2), are a sub-switch of submissions (`submissions.photos`, site switch `submission_photos`, on; migration 0465), read for the platform, a kind and the learner's school or club; off, the hand-in screen asks for no photos and says so, and the database takes no new photo in those hand-ins; photos already in stay, and Collect, remote builds, challenges and event documents keep their own photos |
| 0.53 | 2026-12-25 | MOD-g4ai built: moderation by people (assessment ASM-6c1 and ASM-6c2) is a sub-switch of formal assessment (`formal_assessment.moderation`, site switch `school_moderation`, on; migration 0458), read for the platform, a kind and the school; off, a DH or principal starts no new school moderation and makes no new moderator link, said in plain words; moderations already open can still be marked and signed, links already given work until they end or are revoked, teachers still sign off tasks, and nothing is deleted. The AI first moderator stays its own module |
| 0.52 | 2026-12-25 | MOD-g4ag and MOD-g4ah built: teachers creating learner accounts (`accounts.teacher_learners`, site switch `teacher_learners`) and parents creating accounts for a new child (`accounts.parent_learners`, site switch `parent_learners`) are sub-switches of accounts, both on (migration 0457), read for the platform, a kind, the organisation and the class or family; off, the class page has no Add learners form and `create_pending_enrolment` refuses, or the enrolment link and family group take no new child; requests already sent can still be confirmed, parents can still link a child they already have, and nothing is deleted |
| 0.51 | 2026-12-25 | MOD-g4af built: asking the AI helper from the adult's home page (M6 FR-1) is a sub-switch of the AI helper (`ai_helper.home_page`, site switch `helper_home`, on; migration 0454), read for the platform only, since the home page is the adult's own and an adult may work in several organisations; off, the account page has no helper button and `helper_take` answers `home_off` (nothing counted) for an adult's question off a lesson page, said in plain words; lesson pages carry on for adults and children |
| 0.50 | 2026-12-25 | MOD-g4ae built: the AI helper's Common questions (M6 FR-15 to FR-19) are a sub-switch of the AI helper (`ai_helper.common_questions`, site switch `helper_faq`, on; migration 0453), read for the platform, since each lesson's list is one public list; off, the helper panel on lesson pages has no Common questions, `helper_faq_for` gives none, the daily job drafts none and storing is refused; stored answers and their votes stay, and asking the helper carries on |
| 0.49 | 2026-12-25 | MOD-g4ad built: names on certificates (M5 FR-20 to FR-23) are a sub-switch of certificates (`certificates.names`, site switch `cert_names`, on; migration 0452), read for the platform, a kind and the learner's school or club; off, badge certificates, badge cards and the named badge wall poster print with the blank name line they have without the name consent, and the parent's account says so; stored names, consents and codes stay. The teacher's Show names, the record and SA-SAMS sheets, course certificates and named event results are not part of it |
| 0.48 | 2026-12-25 | MOD-g4ac built: reactions on community projects (project library PL-6; §5.8's "comments", as the library has reactions and no comments) are a sub-switch of community projects (`community_projects.reactions`, site switch `project_reactions`, on; migration 0451), read for the platform, since a project's readers come from every organisation; off, a project's page has no reaction button and says so, and the database takes no new or changed reaction; reactions, counts and points already given stay |
| 0.47 | 2026-12-25 | MOD-g4aa and MOD-g4ab built: parent badges are a sub-switch of parent engagement (`parent_engagement.parent_badges`, site switch `parent_badges`, on; migration 0442), read for the platform; off, no new parent badge is awarded and no badge note is sent, the account lists only badges already earned (still printable), and what parents do meanwhile is kept, so the next award once it is on again gives badges earned while it was off. Recorded voices in Junior stories are a sub-switch of Junior (`junior.voices`, site switch `junior_voices`, on; migration 0443), read for the platform; off, the stories page has no microphone, and cartoon lines already kept on a phone stay and still play |
| 0.46 | 2026-12-24 | MOD-g4z built: sponsor a kit is a sub-switch of the kit store (`kit_store.sponsor`, site switch `sponsor_kits`, on; migration 0437), read for the platform, a kind and the school the request is for; off, the store hides its sponsor link and the school's request form, `/sponsor/kits/` says so, the database takes no new request or sponsor's order and the public list is empty; requests already made stay, orders already placed are paid and delivered, and the school still confirms a delivery |
| 0.45 | 2026-12-24 | MOD-g4y built: the Python pathway's Write and Build stages (3 and 4) are a sub-switch of the Python pathway module (`python.write_build`, site switch `python_write_build`, on; migration 0434), read for the platform since lesson pages are static; off, a stage 3 or 4 lesson's page says so in place of its Open in the editor link; the lesson's words stay to read and saved programs stay in My programs |
| 0.44 | 2026-12-24 | MOD-g4x built: learners raising a hand in a live help session is a sub-switch of live sessions (`live_sessions.hand_raise`, site switch `live_hand`, on; migration 0433), read for the platform, a kind and the session's organisation; off, the Raise my hand button goes (the learner is told they can still ask a question), the database refuses a new raised hand and the coach's list is empty; lowering a hand still works and Q&A carries on |
| 0.43 | 2026-12-24 | MOD-g4u, MOD-g4v and MOD-g4w built: Build together's picture messages (`build_together.pictures`, site switch `room_pictures`), passing the driving (`build_together.swap`, `room_swap`) and rooms in family groups (`build_together.family_circles`, `family_rooms`) are sub-switches, all on (migration 0432), read for the platform, a kind, the organisation and the class; the room's ticket carries the first two to the rooms service, which drops what is off (a teacher, coach or parent can still take control), and the phone hides the buttons; off, family groups have no circle, `room_join` refuses them and open family rooms end at the next check; nothing is deleted |
| 0.42 | 2026-12-24 | MOD-g4t built: sharing to the community project library is a sub-switch of community projects (`community_projects.sharing`, site switch `project_sharing`, on; migration 0431), read for the platform, a kind and the organisation the share is credited to; off, My projects has no Share button and the database takes no new share or re-share; projects already shared stay |
| 0.41 | 2026-12-24 | MOD-g4r and MOD-g4s built: SACE PD points are a sub-switch of teacher courses (`teacher_courses.sace_points`, site switch `sace_points`, on), read for the platform; off, the course page says so and takes no new SACE number, the database refuses one and the monthly SACE export gives no rows; saved numbers stay and teachers can still remove them. The public impact page is a sub-switch of impact reports (`impact_reports.public_page`, site switch `impact_page`, on); off, `/impact/` says so and shows no figures and the footer link goes; the snapshot and back-office reports stay (migration 0429) |
| 0.40 | 2026-12-24 | MOD-g4q built: the newsletter's child edition is a sub-switch of the newsletter module (`newsletter.child_edition`, site switch `newsletter_child`, on; migration 0427), read for the platform; off, a learner's News says so and the database gives learners no issues (and no new-issue dot); the adult edition carries on, and issues keep their child edition |
| 0.39 | 2026-12-24 | MOD-g4p built: the SA-SAMS capture sheet is a sub-switch of formal assessment (`formal_assessment.sa_sams`, site switch `sa_sams`, on; migration 0426), read for the platform, a kind and the school; off, the markbook hides its button and the database gives the certificate service no rows for it, so no new sheet is printed; the record sheet, admission numbers and marks stay |
| 0.38 | 2026-12-24 | MOD-g4o built: Where to buy and class kits, already modules of their own (§5.8 lists them under Parts and kits), get their site switches as their platform switches (`where_to_buy`, `class_kits`, both on; migration 0425), read for the platform since the pages are static; off, lesson, recipe and class kit pages show no shop links (prices, totals and stand-ins stay), or `/kit/` says so and the *Make a class kit* links go |
| 0.37 | 2026-12-24 | MOD-g4k built: anonymous view counts of competitions are a sub-switch of the competitions module (`competitions.view_counts`, site switch `competition_views`, on; migration 0424), read for the platform, a kind and the organiser's organisation; off, the page sends nothing and the server counts nothing new; counts already made stay |
| 0.36 | 2026-12-24 | MOD-g4m built: teacher course certificates are a sub-switch of teacher courses (`teacher_courses.certificates`, site switch `course_certificates`, on; migration 0423), read for the platform; off, the course page says so and the database makes no new certificate code; progress stays and codes already given still check |
| 0.35 | 2026-12-24 | MOD-g4l built: Collect mode is a sub-switch of submissions (`submissions.collect`, site switch `collect`, on; migration 0422), read for the platform, a kind, the school or club and the class; off, `/collect/` says so, the class card's Collect link goes and the database refuses new Collect hand-ins; learners still hand in their own work, and hand-ins already collected stay |
| 0.34 | 2026-12-24 | MOD-g4j built: Try at home pages for families are a sub-switch of parent engagement (`parent_engagement.try_at_home`, site switch `try_at_home`, on; migration 0420); off, `/home/<lesson>/` says so, the lesson, Cyber talk kit and inbox links go, and the server takes no Home builder tick; ticks and badges already given stay |
| 0.33 | 2026-12-24 | MOD-g4i built: the weekly question is a sub-switch of parent engagement (`parent_engagement.weekly_question`, site switch `weekly_question`, on; migration 0419), read for the platform, a kind, the child's school or club and class; off, the job writes no new question and the parent's account says so; badge notices and other messages still go |
| 0.32 | 2026-12-24 | MOD-g4h built: Make my own version in the community project library is a sub-switch of community projects (`community_projects.remixing`, site switch `project_remix`, on; migration 0416); off, the remix buttons go and the server marks nothing new as a remix, credits already given stay |
| 0.31 | 2026-12-24 | MOD-g4g built: sharing a parent badge on its public page is a sub-switch of parent engagement (`parent_engagement.badge_sharing`, site switch `badge_sharing`, on; migration 0415); off, the page and the Share button go and the server refuses, deleting nothing |
| 0.30 | 2026-12-20 | §5.7: a foundation's size limit counts sites, never members (licences per site only, owner) |
| 0.29 | 2026-12-16 | MOD-g4f built: the public certificate check page (`/verify/`) is a sub-switch of the certificates module (`certificates.check_page`, site switch `cert_check`, on; migration 0263). Off, the page says checking isn't available; certificates and badges themselves are unchanged. |
| 0.28 | 2026-12-16 | MOD-g4e built: the electronics lab's two sub-switches (§5.8), both on, with migration 0262. **Saving circuits** (`electronics_lab.saving`, site switch `lab_saving`): off, the lab hides *My circuits* (the lab still keeps the circuit being worked on). **Handing in circuits** (`electronics_lab.hand_in`, site switch `lab_hand_in`): off, a lesson's hand-in no longer asks for a circuit (other evidence is still asked for). Both live on the phone, so nothing new is stored on the server. |
| 0.27 | 2026-12-16 | MOD-g4d built: answer sheets are a sub-switch of the lessons module (`lessons.answer_sheets`, site switch `answer_sheets`, on; migration 0253). Off, lesson pages drop the answer sheet link; codes on printed sheets still work. |
| 0.12 | 2026-12-13 | MOD-d2 built: the admin's Modules page (school, club, family and foundation consoles) and Modules for each class |
| 0.11 | 2026-12-13 | MOD-d1 built (migration 0184): off for centres, classes and teachers, teachers' own class, requests for modules not included |
| 0.10 | 2026-12-13 | MOD-c4 built (migration 0183): each kind of competition per organisation, community projects; the newsletter and parts pages keep their platform switches |
| 0.9 | 2026-12-13 | MOD-c3 built (migration 0182): submissions, formal assessment, certificates and foundations' reports use the check; work already done stays readable |
| 0.8 | 2026-12-13 | MOD-c2 built (migration 0181): the helper and the weekly question use the check; a learner has a module only when every organisation of their classes has it, an adult when any organisation they work in has it |
| 0.7 | 2026-12-13 | MOD-c split into four parts; MOD-c1 built: `my_modules()` and the site's kept list (migration 0180), Build together uses the check |
| 0.6 | 2026-12-13 | MOD-b built: the back office's Modules screens (migration 0179) |
| 0.5 | 2026-12-13 | Owner: no legal switch for the children's helper, Build together voice, sponsors and prizes; consent covers them |
| 0.4 | 2026-12-13 | MOD-a built: the register's file and its database copy (§4) |
| 0.63 | 2026-12-26 | Classes: core, with its size limited by allowances (`docs/specs/allowances.md`) |
| 0.3 | 2026-12-12 | §5.7–5.8: sub-switches and limits (rate, quota, size, at once, quality) with bounds in code, emergency stop, usage view; MOD-21 to MOD-32; MOD-f, MOD-g (owner, 2026-12-12) |
