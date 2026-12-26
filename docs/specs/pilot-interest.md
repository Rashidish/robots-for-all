# Pilot interest page

> **Version:** 0.3 · **Date:** 2026-12-26 · **Owner:** Rashid Ishmail · planning chat draft, owner approved 2026-12-24

## 1. Why
Our films and posts end with nowhere to go. Adults who want to pilot Robots For All in 2027 (schools, clubs, foundations, event organisers) need one short page to say so.

## 2. Requirements

| ID | Requirement |
|---|---|
| PI-1 | **`/pilot/`**, always on, in our corporate identity: a heading (*Be a 2027 pilot*), two lines on what a pilot gets, and a short form. Adults only (the form says so). |
| PI-2 | **Form:** name, organisation, role, email, kind (school, club, foundation or NGO, event organiser, other), what they'd pilot (lessons, events, both), province or country; one tick: *"Robots For All may contact me about the 2027 pilot."* No children's details, no phone number required. |
| PI-3 | **Saved for the back office only** (*Pilot interest*, owners), like the foundation page's *Talk to us*; no email to the owner until the owner's address is set (as FND-1); a thank-you message on the page. |
| PI-4 | **Privacy:** kept 12 months from the last contact, then deleted; the privacy page lists it; delete on request. Rate-limited, a honeypot field, no third-party captcha. |
| PI-5 | **Counts only** in impact reporting (enquiries by kind and province). |
| PI-6 | i18n keys for all text; works at 360 px; no trackers. |

## 3. Threat notes
Spam and abuse of a public form: rate limit per IP area, honeypot, length limits, no links rendered from entries in the back office. Personal data of adults only, minimal, consented.

## 4. Acceptance criteria
- [x] A visitor fills the form, ticks consent, and sees the thank-you message; the entry shows in *Pilot interest* in the back office (once the legal switch is on).
- [x] Without the tick the form doesn't send.
- [x] Entries older than 12 months since last contact are deleted by the nightly job.

## 5. As built (PILOT-1, 2026-12-24)

- **The page** `/pilot/` is always on; its form sends through `/db/` to `submit_pilot_interest` (migration 0428), which takes details only while the **`pilot_interest` legal switch** is on (CLAUDE.md §7: the lawyer checks the consent tick and the 12-month rule, lawyer review §3.16). While it is off the form says it isn't taking details yet and gives info@robotsforall.org.za.
- **Province or country:** the nine provinces or *Outside South Africa*, which asks for the country.
- **Floods:** a hidden honeypot field (filled, it is thanked and dropped), length and email checks, 3 a day for the same email, 10 an hour from the same area (the country, region and city the `/db/` proxy already sends, migration 0343; counted per hour, never kept with the entry, gone after a day) and 60 an hour in all.
- **Back office:** *Pilot interest* (owners): each entry with *Mark contacted* (starts the 12 months again) and *Delete* (on request or spam), shown as plain text; audit entries `pilot.contacted` and `pilot.deleted` carry no details.
- **Keeping:** the certificate service's daily job calls `forget_old_pilot_interest` (12 months after the last contact). The privacy page has a line for it.
- **Counts:** `pilot_interest` in the nightly stats and the report builder, by kind, what they'd pilot and province.
- **Pilot tracker** (growth engine GE-c, migration 0500): an optional *How did you hear about us?* on the form (counts only), and a stage on each entry in *Pilot interest* (new to testimonial), audited, a change counting as a contact; counts by stage and kind (`pilot_stage`) and by how they heard (`pilot_heard`); the growth view shows pilots by stage (migration 0501).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.3 | 2026-12-26 | §5: the pilot tracker (growth engine GE-c): How you heard about us, stages, counts |
| 0.2 | 2026-12-24 | PILOT-1 built (§5): legal switch `pilot_interest`, migration 0428, back-office *Pilot interest*, area rate limit, counts |
| 0.1 | 2026-12-24 | First draft (owner 2026-12-24, from RaF Marketing's call-to-action question) |
