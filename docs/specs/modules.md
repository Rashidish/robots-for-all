# Spec: Modules: every feature switched on or off, per organisation

> **Version:** 0.2 · **Date:** 2026-12-12 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-12, planning chat)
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
| | Junior (picture blocks, missions, stories) | Core | |
| | Machines and Electronics libraries | Core | |
| | Block editor, micro:bit flashing, simulator and robot worlds | Core | |
| | Python pathway | Core | |
| | Electronics lab | Core | |
| | Seasons | Add-on | |
| Teaching | Classes, progress and badges (accounts) | Core | |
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

New features add their module to this list in their own spec. Claude Code keeps the list in one checked file used by the site, the services and the back office.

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

## 9. Work plan (queued in `docs/next.md`)

- **MOD-a** the register, the check and the move of existing switches (MOD-1 to MOD-4).
- **MOD-b** back office: per organisation, defaults per kind, platform switches, bulk changes, audit (MOD-5 to MOD-9).
- **MOD-c** every service and page uses the check; switching off as MOD-14 to MOD-17.
- **MOD-d** inside the organisation: the Modules page for organisation admins, class and teacher level (MOD-10 to MOD-13).
- **MOD-e** packages and module reports (MOD-18 to MOD-20).
- ⏸ Owner review on the drafts preview.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-12 | First draft from the planning chat (owner, 2026-12-12) |
| 0.2 | 2026-12-12 | §6: the open and closed parts (CLAUDE.md §9.12) |
