# Pilot interest page

> **Version:** 0.1 · **Date:** 2026-12-24 · **Owner:** Rashid Ishmail · planning chat draft, owner approved 2026-12-24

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
- [ ] A visitor fills the form, ticks consent, and sees the thank-you message; the entry shows in *Pilot interest* in the back office.
- [ ] Without the tick the form doesn't send.
- [ ] Entries older than 12 months since last contact are deleted by the nightly job.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-24 | First draft (owner 2026-12-24, from RaF Marketing's call-to-action question) |
