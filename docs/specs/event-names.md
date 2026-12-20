# Spec: Showing children's names at events

> **Version:** 0.8 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-16, planning chat)
> Builds on: competitions (`docs/specs/competitions.md`, nicknames only), event builder (`docs/specs/event-builder.md`), access and profile (`docs/specs/access-and-profile.md`), parent engagement (the parent's channels), legal switches (CLAUDE.md §7).

## 1. Purpose

Learners appear by nickname everywhere. Some competitions and events have a real reason to show names: a school prize-giving, a club championship, a district or national final, an international entry. This spec lets an event show children's names only when it is justified, the lawyer has signed off, and each parent has said yes.

## 2. Owner decisions (2026-12-16)

- **A switch to show children's names** when the need arises and it is safe to do so.
- **Any event can ask, with a justification:** a school, club, local, district, national or international competition or event.
- **The lawyer signs off**, and **parents are told and asked**.

## 3. Requirements

| ID | Requirement |
|---|---|
| EN-1 | **Legal switch** `child_names_at_events` (back office, Legal switches): off by default; switched on only after the owner records the lawyer's sign-off on this spec, its consent wording and its notice; can always be switched off, which stops every event's names at once. The server checks it. |
| EN-2 | **Per event, never platform-wide:** an event's organiser asks to show names, giving the **justification** (why names are needed: prize-giving, certificates, a governing body's rules, a results list for the school), **where** they will appear (results page, big screen, certificates, printed sheets, sent to another body) and **for how long**. A link to a document can be added (for example a body's published rules; owner decision 2026-12-20: a link, not an uploaded file). |
| EN-3 | **Robots For All approves each request** in the back office (a person with the privacy role), checking the justification is real and the least name level is chosen (EN-5); approved, refused or approved with changes, with a reason, all in the audit log. |
| EN-4 | **Each parent opts in per child, per event:** after approval, the parent gets a message on their chosen channel (and in the app) saying which event, who runs it, where the name will show, the name level and for how long, with *Yes* and *No*. No answer means no. A child whose parent says no is shown by nickname and still takes part where the event's rules allow. Parents can withdraw at any time before or after; the name goes back to the nickname at once wherever we control it. |
| EN-5 | **The least name needed,** chosen per event: first name only; first name and surname initial; or full name (only where the justification needs it, such as a governing body's registration). Never with a photo, a home area or contact details; the school or club name only if the event needs it. |
| EN-6 | **Time-limited:** names show only for the event's results period (default 90 days, at most a year), then revert to nicknames everywhere we control; certificates the family keeps are not affected. |
| EN-7 | **Sending names to another body** (a district, a national body, an international competition): listed in the request and the parent's message; a body outside South Africa needs the lawyer's check of the transfer (POPIA s72) before the request can be approved. We tell the parent plainly that we can't remove a name from another body's own site. |
| EN-8 | **Where names appear in our platform:** the event's results and leaderboard, the big screen, certificates and printed sheets for that event only; never in search, the newsletter's child edition, the community library or anywhere outside the event. **Also** (owner, 2026-12-20): the child edition's *Learners who did it* (newsletter NL-27), only where the parent also ticked *also in the Robots For All newsletter* and the switch `child_names_in_news` is on. |
| EN-9 | **Logged and visible:** every request, approval, parent answer, withdrawal and expiry is in the audit log; the organiser sees which children have consent, never why a parent said no. |
| EN-10 | **Adults** (adult learners, coaches, judges) choose their own name display in their profile; this spec is about children. |
| EN-11 | **One record of a parent's name opt-ins, shared** (owner, 2026-12-20): a single consent record per child and purpose (an event, or a newsletter item: *Learners who did it*, newsletter NL-27) with the name level, the wording version, who answered (the linked parent), when, the expiry and any withdrawal. Events and the newsletter both read it; the newsletter's approval check (NL-37) refuses a name without a live record. The parent sees and withdraws every opt-in in one place (parent engagement PE-21). |

## 4. Threat notes

Names used to find a child (least name level, no photo or area, time limit, parent opt-in); an organiser inventing a justification (our approval, EN-3); names copied by another body (EN-7, told to parents); a parent's *No* pressured (the organiser never sees the reason; nickname participation stays possible).

## 5. Acceptance criteria

1. With the legal switch off, no event can ask to show names.
2. A club asks for first names at its championship results with a justification; after our approval, parents get Yes/No messages; only children whose parents said yes show by first name; the rest show by nickname.
3. A parent withdraws after the event; the child's name is replaced by the nickname on the results page at once.
4. After 90 days the results page shows nicknames only.
5. A request to send names to a body outside South Africa cannot be approved until the lawyer's transfer check is recorded.

## 6. Work plan (queued in `docs/next.md`)

- EN-a: the legal switch, the organiser's request with justification, our approval and the audit log (EN-1 to EN-3, EN-9).
- EN-b: the parent's per-child opt-in and withdrawal, name levels, where names show, time limits (EN-4 to EN-6, EN-8).
- EN-c: sending names to other bodies (EN-7).
- ⏸ Lawyer (lawyer review §3.7) before the switch can be turned on.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-20 | EN-11: one shared record of parents' name opt-ins for events and the newsletter |
| 0.1 | 2026-12-17 | First draft from the planning chat (owner, 2026-12-16) |
| 0.7 | 2026-12-20 | EN-2: a link to the rules instead of an attached document (owner decision); EN-a2 built: migration 0324, the optional *Link to the rules* on the request, seen by the organiser and the data protection officer (Claude Code) |
| 0.8 | 2026-12-20 | EN-b3 built: the names question on the parent's WhatsApp, email or SMS through notify (its own words and link; a WhatsApp template kind in the back office) (Claude Code) |
| 0.6 | 2026-12-20 | EN-c2 built: migration 0323 and `POST /cert/event-names` for `other_body`: the organiser downloads the names file for the body the approval names (Yes children only, at the approved level), each download logged (`events.names_sent`) (Claude Code) |
| 0.5 | 2026-12-20 | EN-c1 built: migration 0322, the lawyer's transfer check recorded by the data protection officer with a reference (audited, once) before a body outside South Africa can be approved; approving without *Sent to another body* needs no check; parents and the organiser are told the body is outside South Africa (Claude Code) |
| 0.4 | 2026-12-20 | EN-b2 built: names on the big screen and the organiser's printed exports (team list and winners), each asked for its own place; the CSV downloads keep nicknames, since a file leaving the platform is a name sent on (EN-7, EN-c) (Claude Code) |
| 0.3 | 2026-12-20 | EN-b built: migration 0320, parents' Yes or No per child and event on the account page, an in-app message on approval, names on the event's results for signed-in adults through `POST /cert/event-names` (nicknames unique within the event only), *expired* after the approved days. Big screen, sheets and other channels later (EN-b2, EN-b3) (Claude Code) |
| 0.2 | 2026-12-20 | EN-a built: migration 0319, the organiser's request page and the back office's *Names at events* for the data protection officer. Names show until the event's end plus the approved days. The attached document (EN-2) comes later with EN-c (Claude Code) |
