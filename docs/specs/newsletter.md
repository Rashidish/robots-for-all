# Spec: Newsletter (events, competitions, results, rankings)

> **Version:** 0.13 · **Date:** 2026-12-20 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-02: in the app for everyone; WhatsApp and email for adults who opt in)
> Depends on: parent engagement's messaging service `apps/notify` and channel switches (`docs/specs/parent-engagement.md`, ADR-0021), competitions results (`docs/specs/competitions.md`), impact reporting's public snapshot (`docs/specs/impact-reporting.md` §7), back office review flow, CLAUDE.md §2, §7 and §8.

---

## 1. Purpose

A short regular newsletter tells teachers, coaches, parents, schools, funders and partners what is happening: new lessons and seasons, upcoming competitions and events, results and rankings, teacher courses, and impact highlights. It keeps people coming back, recruits schools and volunteers, and gives sponsors and funders visible proof.

## 2. Recommended defaults (owner can change)

1. **In the app for everyone** (owner, 2026-12-02): every signed-in user sees the newsletter in the app (a **News** page and a small "New issue" dot), learners included. Learners see a **child edition**: new lessons and seasons, challenges and competitions, results with nicknames, a "build this" idea; never a sponsor slot, a shop link or a request to sign up for anything. Anyone can mute the dot; the News page stays.
2. **WhatsApp and email for adults who opt in.** Under POPIA s69 electronic direct marketing needs consent, so adults opt in (double opt-in by email; WhatsApp opt-in with a confirming reply button). Children never get newsletter email or WhatsApp.
3. **Monthly**, plus up to 2 special issues a term. Sent through `apps/notify` with the back-office channel switches and caps; a web archive on our own domain.
4. **Editions by audience:** one issue with sections that each subscriber can switch on or off: *Teachers and coaches*, *Parents and families*, *Schools and organisations*, *Partners and funders*.
5. **No tracking:** no open pixels, no tracked links. We count sends, bounces, unsubscribes and archive page views (anonymous counter) only.
6. **AI drafts, a person publishes:** the back office can draft an issue from the month's facts; nothing is sent without review (CLAUDE.md §8).

## 3. User journeys

- **In the app:** a learner sees the dot on **News**, opens this month's child edition and taps "Try this challenge". A parent or teacher sees the adult edition in the app without subscribing.
- **Subscribe (adults):** a teacher ticks "Send me the newsletter" at enrolment or on `/newsletter/` (email and sections); a confirmation email arrives; one tap confirms. Signed-in adults manage it in their account.
- **Read:** the email is short (headline, 4–6 items with one line each, a link to the full issue on the site). The web archive page works offline once opened and is under 60 KB.
- **Unsubscribe:** one link in every email and WhatsApp message; one tap, no sign-in; also in account settings.
- **Publish (back office):** Communications → Newsletter → New issue. Pick a template; "Draft from this month" fills sections from facts (new published lessons, upcoming competitions, confirmed results, impact snapshot numbers, new courses); the editor edits, previews at 360 px and in email, sends a test to themselves, then schedules. A second person approves before sending (two-person rule for anything sent to many people).

## 4. Requirements

| ID | Requirement |
|---|---|
| NL-0 | **In-app newsletter for everyone:** News page and new-issue dot for every signed-in user; child edition for learner accounts (no sponsor slot, no shop links, no sign-up requests), adult edition for adults; mute the dot in settings; works offline once opened. |
| NL-1 | Email and WhatsApp subscriptions for adults only (teachers, coaches, parents, staff, partners, public adults who give an email and confirm they are 18 or older); double opt-in; consent recorded with date, wording version and channel. |
| NL-2 | Sections per subscriber; language choice from the site's languages; channel choice (email, WhatsApp with link). |
| NL-3 | One-tap unsubscribe in every message (List-Unsubscribe header for email); unsubscribes take effect at once; suppression list kept so we never re-add someone. |
| NL-4 | Issue editor in the back office: an adult edition and a child edition per issue (the child edition can only use child-safe blocks); blocks (headline, text, item list, competition results, upcoming events, impact numbers, a picture without children's faces, button link); all text through i18n per issue language; preview at 360 px; plain-text version generated. |
| NL-5 | **Draft from this month:** pulls facts from the site (published lessons, seasons, competitions open and confirmed results, public impact snapshot, course launches); AI may write the wording (through the helper service); the issue is marked "AI drafted" until a person edits and approves. |
| NL-6 | **Results and rankings:** only from **confirmed, public** competition results (official competitions, or community ones whose organiser chose Public); nicknames, team names and school or club names only, as on the leaderboard; a parent-hidden nickname shows as "Learner from <school>". |
| NL-7 | **Two-person rule:** the writer can't approve their own issue; an approver sends or schedules. |
| NL-8 | Sending through `apps/notify` with per-channel caps and the Communications switches; sending in batches; bounces handled (3 hard bounces → unsubscribed). |
| NL-9 | Web archive `/newsletter/<yyyy-mm>/` on our domain, public, cached offline when opened; anonymous view counts. |
| NL-10 | Statistics into impact reporting: subscribers by audience and province, sends, bounces, unsubscribes, archive views (counts only, minimum group size 10). |
| NL-11 | Sponsor slot (switch, off by default): one line and logo in an issue for a sponsored competition or season; never in sections aimed at children's activities, never targeted by personal data. |
| NL-12 | **Wider world** (owner, 2026-12-20): news from outside Robots For All, from the shared intake (funders register collectors FR-11 to FR-15: feeds, watched pages, the inbox, uploads and links). Staff tick *Use in the newsletter* on an intake card and pick a section; each item is a headline, one or two lines **in our own words** and the source link, never copied text. No AI calls (owner, 2026-12-20). |
| NL-13 | **Sections:** *Opportunities* (competitions open elsewhere, free kits, teacher training, funding calls schools can apply for; pulled from the register's opportunities, FR-2), *In the news* (coding and robotics in South Africa, education department updates, research), *From our community* (a class's build or an event's winners; consent and nicknames only), *Thank you* (funders and partners, through the sponsor slot and its switch, NL-11). |
| NL-14 | **Child edition:** only items a person marks *child-safe*; no funding calls, no outside links except approved education sites, no sponsor slot (as NL-0). |
| NL-15 | **Short WhatsApp version:** an optional three-headline message with the archive link, for subscribers of the adult edition who choose WhatsApp; **single alerts** for urgent items (for example a funding deadline) only to adults who opted in to alerts. **Never for the partners and funders edition** (NL-16). |
| NL-16 | **Partners and funders audience:** a third edition for funders and partners: impact snapshot (counts only, groups under 10 hidden), milestones, events coming up, *Wider world*, *Thank you*; quarterly by default or monthly by choice; the same editor and two-person rule. **Email only** (owner, 2026-12-20: WhatsApp would feel like spam to funders): no WhatsApp issue, short version or alert to partners and funders; the archive page link is in the email. |
| NL-17 | **Mailing list from the register** (owner, 2026-12-20): until the invite (NL-18) is switched on, the partners edition is sent to the register's kept organisations' business addresses (role-based, FR-3), with these safeguards: only organisations marked *send newsletter* by a person; an unsubscribe in every message, honoured at once and synced to the register; the suppression list always wins; never to a declined or opted-out organisation; never to a child or a learner account. **Behind the legal switch `partners_mailing_register` (off until the lawyer signs off, lawyer review §3.11)**, because POPIA's direct-marketing rule needs consent for unsolicited email and WhatsApp. |
| NL-18 | **Invite to newsletter** (built, **switch `newsletter_invite` off for later use**): from a register contact, one invitation from a template (who we are, why, where we found them, a confirm link: the existing double opt-in); the register shows *subscribed*, *invited, no answer* or *declined*; a second invite is blocked; current funders and partners are asked through an opt-in line in their agreement or licence. |
| NL-19 | **Both-way sync:** a subscription made from the register is linked to its organisation; unsubscribing from the newsletter marks the organisation in the register, and marking *do not contact* in the register unsubscribes it. Engagement (subscribed, archive views from the link, event attendance) feeds the register's likelihood score (FR-10). |
| NL-20 | **The STEM Brief flipbook** (owner, 2026-12-20; *STEM Brief* is the newsletter's public name): each published adult and partners issue also has a **flipbook** on our own site (for example `/newsletter/<yyyy-mm>/flipbook/`) that opens **inside the app without sign-in**, from the archive page, the email and shared links. Pages turn by swipe, tap or arrow keys; it is built in our own code (no third-party flipbook service or library from another domain), sized for 360 px phones first, and works offline once opened. The child edition is never a public flipbook. |
| NL-21 | **Reading mode** with a slim bar: **Explore Robots For All** (the home page), **Download PDF** (the issue's PDF, served from our domain) and **Back to the STEM Brief** (the issue list); the bar can hide while reading and comes back on a tap. |
| NL-22 | **Live item links:** each item in the flipbook links to the real app page it is about (a lesson, the simulator, an event, a course, the foundations page), so a reader lands where they can act; outside items (*Wider world*) link to their source. |
| NL-23 | **The last page, three doors:** **Try a lesson or the simulator** (open without sign-in, within *try the first 5 of everything*, access and profile spec), **Events** (the public events list), **For foundations** (the foundations page). |
| NL-24 | **The PDF:** the issue's designed PDF is uploaded with the issue in the editor (or made from the same content) and passes the same two-person approval (NL-7); its links point to our domain. |
| NL-25 | **Anonymous views only:** the flipbook counts opens and PDF downloads per issue as anonymous counters, like the archive (NL-9); no cookies, no tracking, no reader identity, nothing about pages read; counts go into impact reporting (groups under 10 hidden). |
| NL-26 | **Accessible:** every page has its text as real text (not only a picture), headings in order, keyboard and screen-reader use, and a *Read as a page* link to the plain archive page; contrast AA; pictures without children's faces. |

## 5. Technical notes

- Tables: `newsletter_subscriber` (account or email, sections, language, channel, consent fields, status), `newsletter_issue` (blocks JSON per language, status, writer, approver, schedule), `newsletter_send` (counts per issue and channel).
- Email through the provider behind `apps/notify` (the only holder of the keys); a dedicated sending subdomain with SPF, DKIM and DMARC set by the owner.
- Archive pages built by the site from published issues (static, small).
- **As built (NL-a1, migration 0124):** `newsletter_issues` holds each edition as `{ "<lang>": { title, blocks } }`; blocks are `headline`, `text`, `items` (title, text, link), `button` (text, link) and, for adults only, `sponsor`. A database check refuses a child edition with any other block or with a link off the site (adults may link to `https://` elsewhere); the News page drops anything else again. `news_issues(lang)` gives the last 12 published issues in the caller's edition (a learner's session: child; an adult: adult), in that language or else English; `news_latest()` feeds the dot. Nothing about who read what is stored.
- **The dot:** the learner's page and the account page ask `news_latest()` when they open and keep the answer on the phone; every page's bottom menu shows the dot (on Inbox for a learner, which opens News; on Menu and News in it for others) when that is newer than the issue last opened on this phone, unless muted on the News page. It is per phone, not per person: on a shared phone, opening News as one reader clears it for the next. The last list of issues is kept on the phone per reader, so News opens offline.

## 6. Privacy and safety (POPIA)

- Direct marketing consent (s69): opt-in only, recorded; unsubscribe always free and easy.
- No children's data, no photos with faces, no full names; results exactly as public leaderboards show them.
- No tracking pixels or link tracking.
- Threats: someone subscribing another person's email (double opt-in); a leaked subscriber list (stored in Supabase with row-level security, export only by owners, audit log); a wrong or harmful issue (two-person rule, AI-drafted label, test send).

## 7. Cost, accessibility, scale, revenue

- Email cost per 1 000 sends is small; WhatsApp costs per message (marketing rate), so WhatsApp is opt-in and capped.
- Accessible HTML email (real text, alt text, readable contrast), plain-text version, web archive.
- Revenue: sponsor slot (NL-11), switched on by the owner.

## 8. Risks

| Risk | Mitigation |
|---|---|
| Landing in spam | Double opt-in, authenticated sending domain, plain content, low frequency |
| Cost of WhatsApp | Opt-in, link only, caps |
| A child's details in results | Only confirmed public results, same rules as leaderboards |

## 9. Work plan

1. **NL-a:** in-app News page and dot with adult and child editions (NL-0); subscriptions, double opt-in, sections, unsubscribe and suppression, account settings, `/newsletter/` page. Built in two parts: **NL-a1** the in-app News (no lawyer needed) and **NL-a2** email and WhatsApp subscriptions, behind a `newsletter_subscriptions` legal switch (direct marketing under POPIA s69; question in `docs/next.md`). NL-a2 is built in two parts: **NL-a2a** email (as built: `/newsletter/` behind the `newsletter` site feature, for adults signed in or not; sections teachers, parents, schools and partners; a language from the site's languages; "I am 18 or older"; the opt-in wording's version stored with the request; one confirmation link by email from `apps/notify`, valid 7 days, after which the request is deleted; the links `/newsletter/#confirm=<token>` and `/newsletter/#unsubscribe=<token>` keep the token out of server logs; a signed-in adult sees, changes or ends their own subscription, matched by their account's email; unsubscribing deletes the row and keeps only the address's SHA-256 hash; learners are refused; every function refuses while the switch is off; migration 0135) and **NL-a2b** WhatsApp (as built: the same page asks By email or On WhatsApp; numbers are kept as +<digits>, 082… read as +27; the notify service sends one approved template with a quick-reply **Yes, subscribe** button carrying the confirmation token, and only that button pressed from the same number within 7 days confirms; STOP or the unsubscribe link deletes the number and keeps only its SHA-256 hash; nothing is sent until `WHATSAPP_NEWSLETTER_TEMPLATE` is set in `apps/notify`, with `WHATSAPP_NEWSLETTER_LANGUAGES` listing the languages Meta approved; migration 0136).

   The template to submit to Meta (name `newsletter_confirm`, no variables, one quick-reply button **Yes, subscribe**): *"Hello from Robots For All. Someone (we hope it was you) asked for our monthly newsletter on this WhatsApp number. Tap Yes, subscribe to start it. If it wasn't you, ignore this message: we won't write again."*
2. **NL-b:** back-office issue editor, preview, test send, two-person approval, scheduled sending through `apps/notify` (needs PE-c). Built in two parts: **NL-b1** the editor (Communications → Newsletter: both editions typed as plain lines per language, preview at 360 px, approval by someone other than whoever saved it last, now or at a set time, withdraw with a reason, delete a draft; migration 0125) publishing to the in-app News; **NL-b2** the email version (preview, plain text, test send) and scheduled sending to subscribers through `apps/notify`, after NL-a2. As built (NL-b2, migration 0137): approving an issue also emails its adult edition at the publish time to active email subscribers who confirmed by then (never an old issue to someone who joined later), in their language where the issue has it, else English; the child edition stays in the app. One renderer (`packages/settings/src/newsletter-email.ts`) makes the plain text for both the back office's preview and the notify service: headline, text, items and button lines with full links, a sponsor line, then why you get it and the unsubscribe link (also as List-Unsubscribe). No pictures, no tracking pixel, no tracked links; only "sent" is recorded per subscriber and issue. The notify service sends 50 per run (every 5 minutes) within the email channel's monthly cap, which parent emails share, and only while the `newsletter_subscriptions` switch and the email channel are on; an issue withdrawn from News stops going out, and nothing goes after 7 days. A refusal for good counts as a bounce; at the third the address is removed and its hash suppressed. Test sends go to the writer's own account email (5 an hour, audited). Sending issues on WhatsApp waits for NL-d: a marketing template with the public archive link.
3. **NL-c:** Draft from this month (facts and AI wording), results and rankings blocks, sponsor slot (switch off). Built in two parts: **NL-c1** the facts draft (as built: a **Draft from this month** button fills both editions in the editor from `newsletter_month_facts` (migration 0138): lessons a reviewer approved in the month, named from the site's `/newsletter-lessons.json`; official and public community competitions open now or in the next 60 days; results confirmed in the month for those competitions, places 1 to 3 per bracket from the leaderboard itself, so names follow its rules and a hidden nickname is written "Learner from <school>", nothing provisional or flagged; a link to `/impact/` once the public snapshot has figures. Nothing is saved until the writer saves) and **NL-c2** AI wording from the same facts and the sponsor slot (as built, migration 0139: **Draft from this month, with AI wording** also asks the helper service, `POST /helper/newsletter`, for a short opening per edition, at most 60 words for adults and 35 for learners, written from the month's name, lesson titles, competition names and how many competitions have results; who placed never goes to the AI. It is counted like an adult question (the helper's switch, the writer's daily questions, the monthly questions and budget) and checked with the helper's answer rules; anything that fails is left out. The opening goes in as the first line of each edition; an issue saved with that wording unchanged is marked AI drafted and can't be approved until a person changes it and saves. The sponsor slot is a switch only the owner changes, off at first and audited: while it is off an issue with a sponsor line can't be saved or approved, and switching it off takes sponsor lines out of every issue, so none shows on News or goes by email. The sponsor's logo waits for pictures in issues).
4. **NL-d:** web archive, statistics into impact reporting. Built in two parts: **NL-d1** the archive (as built, migration 0140: `/newsletter/<yyyy-mm>/`, in any site language, is one page, `/newsletter-issue/`, reached through a Cloudflare Pages rewrite in `public/_redirects`, so the address stays as typed; `newsletter_archive(month, language)` gives anyone that month's published adult editions in the language or English, never the child edition and never an issue before its publish time, plus the last 24 months with an issue; a view of a month with an issue adds one to that month's count for the day, nothing else is stored; the page keeps each month opened on the phone and shows it with no signal; built while the `newsletter` site feature is on) and **NL-d2** the statistics into impact reporting and the email's link to the archive (as built, migration 0141: `newsletter_subscribers` as a daily snapshot by channel, section and language, `newsletter_sends`, `newsletter_leaving` and `newsletter_views` are built nightly into impact reporting and offered in the report builder; subscribers carry no province, gender or age band, so they are never split by them; archive views per month show in Communications → Newsletter; each issue email opens with "Read it on the site" and the archive link in the subscriber's language). Issues on WhatsApp follow as **NL-d3** (as built, migration 0142: the notify service sends an approved issue to active WhatsApp subscribers who confirmed by its publish time, in batches of 50 within the WhatsApp channel's monthly cap, which parent WhatsApp messages share (email and WhatsApp are now counted apart), only while the `newsletter_subscriptions` switch and the WhatsApp channel are on, and never after 7 days. Only the issue's title and its archive link go on WhatsApp, in the subscriber's language where Meta approved the template, else English. Sent and refused are recorded like emails; a number refused for good three times is removed and nothing about it is kept, so it can subscribe again. A number outside the test list while testing is left alone. Nothing goes until the template's name is set in `WHATSAPP_NEWSLETTER_ISSUE_TEMPLATE`.)

   The issue template to submit to Meta (name `newsletter_issue`, category Marketing, two variables, no buttons): *"The Robots For All newsletter is here: {{1}}. Read it on our site: {{2}} Reply STOP to stop the newsletter on WhatsApp."* {{1}} is the issue's title (at most 120 characters), {{2}} the issue's link in the archive.

6. **NL-f: the STEM Brief flipbook** (NL-20 to NL-26): the flipbook without sign-in, the reading-mode bar, live item links, the last page's three doors, the issue PDF, anonymous view and download counts, the accessible plain page.
5. **NL-e: wider world and partners** (NL-12 to NL-19): the shared intake into the newsletter queue, the four sections, child-safe marking, the short WhatsApp version and alerts, the partners and funders edition, the register-drawn list behind `partners_mailing_register` (off), the invite behind `newsletter_invite` (off), both-way sync. No AI calls.

## 10. Acceptance criteria

- Every signed-in user sees the issue in the app; a learner sees only the child edition, with no sponsor slot or shop link.
- An email or WhatsApp subscriber is only added after confirming; a child account can't subscribe to email or WhatsApp.
- An issue can't be sent by the person who wrote it; an AI-drafted issue shows the label until edited and approved.
- Results in an issue match the public leaderboard exactly; a hidden nickname shows as "Learner from <school>".
- One tap unsubscribes; the address is never re-added.
- Emails contain no tracking pixel or tracked link (automated check).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-02 | First draft with recommended defaults |
| 0.2 | 2026-12-02 | Owner: in the app for everyone (child edition for learners); WhatsApp and email for adults who opt in |
| 0.4 | 2026-12-08 | NL-b split into NL-b1 (editor and in-app publishing, built) and NL-b2 (email version and sending, after NL-a2) |
| 0.13 | 2026-12-20 | Owner: NL-20 to NL-26, the STEM Brief flipbook (open without sign-in, reading-mode bar, live links, three doors, PDF, anonymous counts);  the partners and funders edition by email only (no WhatsApp); NL-12 to NL-19, Wider world from the shared intake, four sections, partners and funders edition, mailing list drawn from the funders register (legal switch `partners_mailing_register`, off), invite built and switched off (`newsletter_invite`), both-way sync; no AI calls |
| 0.12 | 2026-12-09 | NL-d3 as built: issues on WhatsApp; the issue template's wording for Meta (§9) |
| 0.11 | 2026-12-09 | NL-d2 as built: statistics and the archive link; NL-d3 issues on WhatsApp (§9) |
| 0.10 | 2026-12-09 | NL-d split: NL-d1 the archive (built), NL-d2 statistics, archive link and WhatsApp (§9) |
| 0.9 | 2026-12-09 | NL-c2 as built: AI openings through the helper service, AI drafted until edited, sponsor slot switch (§9) |
| 0.8 | 2026-12-09 | NL-c split: NL-c1 (facts draft and results, built) and NL-c2 (AI wording, sponsor slot) (§9) |
| 0.7 | 2026-12-09 | NL-b2 (email version and sending) built (§9) |
| 0.6 | 2026-12-09 | NL-a2b (WhatsApp subscriptions) built; the confirmation template's wording for Meta (§9) |
| 0.5 | 2026-12-09 | NL-a2 split into NL-a2a (email subscriptions, built) and NL-a2b (WhatsApp); as-built notes (§9) |
| 0.3 | 2026-12-08 | NL-a split into NL-a1 (in-app News, built) and NL-a2 (subscriptions behind a legal switch); as-built notes for issues, blocks and the dot (§5) |
