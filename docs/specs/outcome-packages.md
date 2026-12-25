# Outcome packages

> **Version:** 0.5 · **Date:** 2026-12-25 · **Owner:** Rashid Ishmail · class: private (commercial)

## 1. Why
Schools, foundations, sponsors and event organisers don't buy features ("the event builder"); they buy outcomes ("our school runs a robotics club and a science fair in Term 1"). We already have the parts in four kinds (owner brainstorm, 2026-12-25):

- **Education:** lessons, learning paths, teacher courses (SACE), the research project path, the Cyber library.
- **Tools:** event builder, assessment and markbook, inventory, simulator and lab, impact reports.
- **Community:** clubs, competitions, the community library, the newsletter, parent engagement.
- **Services:** live help sessions, event hosting and voice, teacher training days, kit fulfilment, foundation set-up.

An outcome package bundles modules (modules spec, packages of modules) and services under an outcome name, with what the buyer can expect at the end.

## 2. Rules that don't change
1. **Core learning is always free** (CLAUDE.md §2.6): every learner, every lesson, every path. Packages add tools, community and services for organisations; they never take learning away.
2. **Licences are per site, priced by size band** (foundations decision 14), never per learner or seat.
3. **No prices in public material** until the licence and the size bands are settled with the lawyer; packages are named, not priced, outside the back office.
4. **Tier names are outcome names**, not Bronze, Silver and Gold (those are science fair medal bands, and they read as ranking children).
5. Every package is a set of modules and services switched in the back office (modules spec); nothing new is built just for packaging.

## 3. The ladder (owner, 2026-12-25: three tiers; the third adds events management)

| | **Starter** (free) | **Programme** | **Events** (working name) |
| --- | --- | --- | --- |
| Education | all lessons and paths | + teacher courses with certificates and SACE points | as Programme |
| Tools | classes and progress | + assessment, term reports, impact reports | + **full events management**: the event builder's shopping list, QR check-in and passes, tickets and door sales, science fair blocks, multi-hall programmes, big screen and voice announcements, co-hosting, Follow and My event |
| Community | joining competitions, newsletter | + simple club and school events (one starter, registration, results, certificates) and parent engagement | + running competitions and events for other schools and the public, hosted official events |
| Services | help pages and guides | + email support | + event set-up help |

**Add-ons** to any paid tier: training days and talks delivered by partners (§5a); the foundation workspace and own lessons (by licence); live help sessions; single event services bought per event (outside organisers keep buying from the shopping list, EV-52, without a tier).

## 4. Outcome packages (first three)

| ID | Package | Outcome promised | Built from |
|---|---|---|---|
| OP-1 | **Robotics club in a term** (schools, clubs) | A running club with weekly lessons, a showcase event at the end of term, badges and a short report for the principal. | Learn your way paths, classes, a simple club showcase event, badge wall, term report; Programme. |
| OP-2 | **Teachers ready for Coding and Robotics** (schools, districts) | Named teachers complete a SACE-endorsed course, earn PD points and teach the CAPS lessons with the markbook. | Teacher courses, assessment, CAPS reference, optional training day; Programme with the training-day add-on. |
| OP-3 | **Funder-ready programme** (foundations, sponsors) | Every centre running lessons and events, with a monthly impact report a funder accepts. | Foundation workspace, programmes, events by licence, impact and performance reports, partners register; Events tier with the foundation workspace add-on. |
| OP-4 | **Science fair season** (schools, districts) | A school science fair with judging and medals, feeding the next round. | Science fair blocks and starter, research project path, certificates; Events tier. |

## 5. The signature package
| ID | Package | Outcome promised | Built from |
| --- | --- | --- | --- |
| OP-5 | **A cyber-safe school in one term** (schools, foundations, companies sponsoring schools) | Learners, teachers and parents trained against scams and online risks, with a parent talk and a closing family badge. | Cyber library (the owner's *Stop! Think! Ask!* books, once final), lookout micro:bit activities, the teacher course module, the Lookout talk kit, parent weekly questions, Family Lookout Plan badge; an optional talk by the owner or a trained presenter. |

The owner's experience in cyber security is what makes this one hard to copy, and it launches in 2027 (owner, 2026-12-25). The books must be final (Cyber library) before it is sold, so finishing them is a launch priority.

## 5a. Owner decisions (2026-12-25)
1. **Partners deliver training.** Teacher training days and talks (add-ons, OP-2, OP-5) are delivered by **partners**, not by Robots For All staff. Partners are verified like coaches, trained on our material, and listed in the back office; their sessions follow our child-safety rules (§7 of CLAUDE.md). How partners are paid and what share we keep is set in the partner agreement (later, with the lawyer).
2. **The cyber package launches.** *A cyber-safe school in one term* (OP-5) is in the 2027 launch set, alongside OP-1 and OP-3: it is what sets us apart. Finishing the *Stop! Think! Ask!* books and their narration becomes a launch priority (Cyber library), so the package can be sold from the first term.

## 6. Open questions for the owner
1. Ladder: Starter and Programme decided; a third tier adds events management (owner, 2026-12-25); **its name is still to choose** (working name *Events*; "Partner" now means the trainers).
2. ~~Launch set~~: decided 2026-12-25: OP-1, OP-3 and OP-5.
3. ~~Who delivers training~~: decided 2026-12-25: partners.

## 7. Next
Once approved: add the packages to the back office as named module packages (modules spec), a one-page *What we offer* for organisations without prices, and lines for RaF Marketing. Pricing waits for the lawyer and the size bands.

## 8. Built

- **OP-a1** (migration 0461, private): module packages have a **role** (tier, add-on or package) and the **services** they come with (help pages, email support, event set-up help, training days, talks, foundation set-up, kit fulfilment, live help). Seeded: the tiers *Starter* (no modules: the defaults for each kind apply), *Programme* and *Events* (working name), and the add-ons *Training days and talks*, *Foundation workspace* and *Live help sessions*. The outcome packages OP-1 to OP-5 are named bundles (for whom, the outcome promised, one tier, add-ons, services, in the launch set, available); OP-5 is not available until the Cyber books are final. Back office *Modules → Outcome packages* (`/modules/outcomes/`): the ladder, the add-ons, the outcome packages, and giving one to an organisation, which sets its tier as its one package and switches the add-ons' modules on as its own settings (named in the reason; taken away when the package changes). The module check is unchanged. Simple club and school events need community competitions, which stay with *who may organise* (CPT-8), so no tier holds them; the same for hosted events.

- **OP-a2**: the public page `/what-we-offer/`, linked from the foundation page: the five outcome packages named with their outcome and what each is built from (OP-5 first, marked *Planned* until the Cyber books are final: `planned` in `apps/web/src/offer.ts`), the three ways to start, the add-ons, *Learning is always free*, and *Be a 2027 pilot* or *Talk to us*. No prices, no partner names, no books shown; words in `content/i18n` as `offer_…`.

- **OP-a3** (migration 0473, private): *People → Partner trainers* (`/partner-trainers/`) for coach verifiers and support. A partner trainer is an adult account named by email, with the partner they work for and what they deliver (teacher training days, talks). They pass the same safeguarding checks as volunteer coaches (`live_check_kinds`: one list for both, dates only) and are trained on our material for each thing they deliver (the date only); a verifier verifies once all of it is done and in date, a check that runs out makes them unverified again, and stopping one needs a reason. Nobody adds, checks or verifies themselves; every step is in the audit log. Being a partner trainer never lets anyone host a live session. `partner_trainer_verified` is there for bookings of training days and talks later; the partner agreement and how partners are paid wait for the lawyer (§5a.1).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-25 | First draft from the owner's brainstorm (Education, Tools, Community, Services; sell outcomes, not time) |
| 0.2 | 2026-12-25 | Owner: partners deliver training days and talks; the cyber package (OP-5) launches in 2027 with OP-1 and OP-3; finishing the books is a launch priority |
| 0.3 | 2026-12-25 | Owner: two tiers, Starter (free) and Programme; the former top tier's items become add-ons; "Partner" means the trainers |
| 0.4 | 2026-12-25 | Owner: a third tier that adds full events management (working name Events); simple club events stay in Programme; outside organisers still buy per event without a tier |
| 0.5 | 2026-12-25 | §8 Built: OP-a1 (Claude Code) |
| 0.6 | 2026-12-25 | §8 Built: OP-a2 and OP-a3 (Claude Code) |
