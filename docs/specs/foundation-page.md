# Foundation page

> **Version:** 1.3 · **Date:** 2026-12-21 · **Owner:** Rashid Ishmail · **From:** the planning chat (`foundation-page_v1.0.md`) · **Status:** Approved by the owner on 2026-12-20
> Mock-up: *Foundation page mock-up* (phone, 390 px). Files: `apps/web/src/pages/for-foundations.astro`, `apps/web/src/components/PartnerEnquiry.svelte`, `apps/web/src/partners/enquiry.ts`, `apps/admin/src/pages/enquiries.astro`, migration 0315, i18n `partners_*`.

## 1. Why

Foundations and NGOs run robotics programmes across many centres. The home page's *I am a… Foundation* button needs a public page that says what Robots For All gives them and lets them get in touch. The Foundation console (`/foundation/`) is for foundations already signed up; this page is for those who aren't yet.

## 2. Owner decision (2026-12-20)

- The page names **live classes** (*One coach, many learners*) and **a foundation's own lessons** (*Bring your own lessons*) **with no status chip** ("coming soon" or similar). The owner explains the stages to each foundation himself.
- The page is **always on** at `/for-foundations/` (not `/foundation/`, which is the console), so the home page's *Foundation* button is always shown and always opens it.
- **Where "Talk to us" goes:** for now, enquiries are **saved for the back office only** (*Foundation enquiries*, owners), behind the `partner_enquiries` legal switch. Nothing is emailed. The back office already holds the **configuration placeholders** (owner, 2026-12-20): *Where enquiries go* on *Foundation enquiries* keeps an email address (empty) and an *Email each new enquiry* switch (off; it can't be switched on without an address; every change is in the audit log). FP-2 (built 2026-12-21, migration 0353) sends each enquiry that arrives while the switch is on to that address through the parent messaging service, once, within a few minutes: plain text with the organisation, contact, province, centres and message, and a link to the back office. Switching emailing on doesn't send the enquiries already saved. Which address to use is the owner's decision.

## 3. The page, top to bottom

1. Header with the logo only.
2. Aqua sky banner with dots: the gold chip *For foundations and NGOs*, the heading (32 px), the line (17 px) and a white *Talk to us* button with petrol-deep text.
3. *Why foundations choose Robots For All*: six cards, one per row, each with a 44 px tinted icon square (brand §2.3), a title and a muted line. Icons: Live class = `video`, Lessons = `book-open`, Events = `calendar`, Compete = `trophy`, Teacher = `graduation-cap`, Impact = `chart-column`.
4. *How it works*: three numbered steps (grey, clubs tint, petrol).
5. The sea glass band *No child left out*.
6. The closing card *Ready to reach more learners?* with *Talk to us* and *Already a partner? Sign in* (to `/foundation/`, shown only while the `foundations` switch is on, or on the drafts preview).
7. The *Talk to us* form, then the footer and bottom menu as on every page (no *In development* line).

Rules: no prices, partner or funder names, invented numbers or children's faces; no promise of AI drafting, release terms or uptime; "nationally", "across the country" or "in every province", never "anywhere"; CI tokens and the `Icon` component only; every string through i18n; WCAG 2.2 AA; touch targets of at least 44 px.

## 4. Talk to us

Fields: organisation, contact person, work email or phone, province, number of centres, message (optional), with a short notice (what is kept, why, who reads it, nothing about a child) and a consent tick. Sent signed out to `/db/` on our own domain (`submit_partner_enquiry`); no cookie, session or tracker. While the `partner_enquiries` legal switch is off, the database refuses it and the form says enquiries aren't open yet. Owners read them in the back office (*Foundation enquiries*) and mark each answered; answered enquiries stay listed for 90 days.

## 5. Threat notes

- **Anonymous form:** anyone can send. The database caps it at 30 enquiries an hour in all and 3 a day per contact, checks every field's length and the province, and keeps no IP address.
- **Personal data:** an adult contact person's name and email or phone, never a learner's. The notice asks people not to write about a child.
- **Reading:** the table has row-level security on and no policies; only owners read it, through `partner_enquiries_view`. Marking an enquiry answered or open again is written to the audit log.
- **Email (FP-2):** only an owner sets the address (audit log). The email carries the contact's email or phone through our email provider to that mailbox; the subject and fields are one line each (no line breaks, so nothing can add headers), and the link opens the back office behind Cloudflare Access and a passkey. The notify service reads the queue with the service role only.
- **Legal:** the notice, consent wording and how long enquiries are kept wait for the lawyer (the `partner_enquiries` legal switch, off).

## 6. Acceptance criteria

- The home page's *Foundation* button opens `/for-foundations/`, with the handshake icon on aqua sky.
- The page shows every section above at 360 px with no sideways scroll, in light and dark mode.
- With the switch off, sending the form shows *not taking enquiries yet*; with it on, the enquiry appears in the back office.
- The sign-in link shows only while the `foundations` switch is on.

## Version history

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-20 | Planning chat: the foundation page and its mock-up |
| 1.2 | 2026-12-20 | Owner: configuration placeholders for where enquiries go (address and email switch, empty and off) in the back office; sending is FP-2 |
| 1.3 | 2026-12-21 | Built (FP-2): new enquiries emailed to the owner's address through the parent messaging service, from when emailing is switched on (migration 0353) |
| 1.1 | 2026-12-20 | Built (FP-1): owner decision on live classes and own lessons with no status chip; enquiries saved for the back office behind the `partner_enquiries` legal switch until an email address is chosen |
