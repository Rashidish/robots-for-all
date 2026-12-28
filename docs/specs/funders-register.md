# Spec: Partners and funders register (automation first)

> **Version:** planning · **Date:** 2026-12-25 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-20, planning chat)
> **Class:** private (back office only; never in the public half, CLAUDE.md §9.12).
> Builds on: back office (`docs/specs/back-office.md`), modules (`docs/specs/modules.md`), notify Worker's email intake (RS-g4a, Email Routing), newsletter and News intake ideas (`docs/specs/newsletter.md`), impact reporting (`docs/specs/impact-reporting.md`), foundations (`docs/specs/foundations.md`), event builder sponsors (EV-58, CPT-7).

## 1. Purpose

Keep an up-to-date list of the foundations, companies, government bodies and international funders interested in STEM education in South Africa, and of their funding calls, with as little hand work as possible. **Automation first**; one human step a week. **No AI calls for now** (owner, 2026-12-20): everything below works with feeds, page watching, keyword rules and simple pattern matching. AI features are listed in §9 and stay off behind a switch until the owner turns them on. **Update (owner, 2026-12-25):** AI drafting (FR-27) is now to be built, through the growth engine (`growth-engine.md` GE-2 to GE-6), still behind `funders_ai` and with a person approving every draft.

## 2. Owner decisions (2026-12-20)

1. Free and public sources only (no paid directories for now).
2. Automation first: collectors, sorting, upkeep and reminders run on their own; a person approves new entries and sends anything that goes out.
3. No AI calls for now.

## 3. Records

| ID | Requirement |
|---|---|
| FR-1 | **Organisation:** name, website, kind, what they give, fit tags, where they fund, how to apply, what they need from us (PBO and section 18A, NPO number, B-BBEE certificate, audited statements), status, priority score, and for every fact its **source link, date found and date last checked**. |
| FR-2 | **Opportunity:** one funding call or sponsorship chance linked to an organisation: title, amount range, deadline, what it pays for, eligibility, link, status (open, closed, applied, won, lost). |
| FR-3 | **Contact:** role-based only (for example *CSI manager*, a business email or form link). Named people are stored only after the lawyer agrees the purpose and legal basis (lawyer review §3.11). |
| FR-4 | **Activity:** every touch: email sent, meeting, proposal sent, report due, decision, with dates and a note. |

## 4. Labels and grouping

| ID | Requirement |
|---|---|
| FR-5 | **Kind:** corporate CSI; private foundation or trust; government or statutory (lottery, SETAs, science department); international funder; university or research partner; fellow non-profit; in-kind partner (devices, cloud, data, printing). |
| FR-6 | **What they give:** grants, sponsorship (events, kits, tickets), in-kind goods, volunteers, distribution to schools, endorsement. |
| FR-7 | **Fit tags:** Foundation Phase coding, robotics kits, teacher training, events and competitions, AI and digital skills, rural and township schools, girls in STEM, disability inclusion; edited in the back office. |
| FR-8 | **Where:** a province, national, Africa or global. **Eligibility:** what we must have first, so lists can show *ready now* or *after registration*. |
| FR-9 | **Pipeline stage:** To check → Researched → Contacted → Meeting → Proposal sent → Funded → Reporting → Renewal, or Declined (reason and a *try again* date). |
| FR-10 | **Priority score** = fit (1–5) × size (1–5) × likelihood (1–5), worked out by rules: fit from matching fit tags, size from the amount range, likelihood from eligibility met, a past touch, and past giving to similar groups; the owner can override any part. |

## 5. Collectors (no AI)

| ID | Requirement |
|---|---|
| FR-11 | **Feed reader:** RSS and Atom feeds of funders, grant aggregators, government calls and education news, listed in the back office; new items become *to check* cards. |
| FR-12 | **Page watcher:** a list of watched pages (funders' CSI and *how to apply* pages, the lottery's and SETAs' calls); fetched weekly, and a change in the page's text makes a *to check* card showing what changed. Respects each site's robots rules and terms; never logs in; no paid or members-only directories. |
| FR-13 | **Funding inbox:** `funding@robotsforall.co.za` (EMAIL-ROUTE, 2026-12-27: the redirect-only domain on Cloudflare Email Routing) through Email Routing into the notify Worker's email handler (as `alerts@`, RS-g4a): funder newsletters it subscribes to are split into items; DKIM and SPF must pass for a listed sender. |
| FR-14 | **Keyword rules:** each item is matched against the fit-tag keywords and the kind keywords (edited in the back office); items with no match are dropped into a weekly *low match* list rather than the queue. Dates and rand amounts are picked out by patterns (for example *closing date*, *deadline*, *R 500 000*). |
| FR-15 | **Uploads and links:** staff upload a PDF or paste a link (an annual report, a magazine like Hello World); organisation names are found by matching against the register and a list of known funder names, and new names are offered as *to check* cards with the page they came from. |
| FR-16 | **Platform signals:** foundations, kit and ticket sponsors, event sponsors and outside organisers who sign up with us are added as organisations automatically (with their consent at sign-up), linked to their workspace. |
| FR-16a | **Sign-up wording (planning chat, 2026-12-22; lawyer to check, §3.11):** on the sign-up form for a foundation, sponsor or outside organiser, an **optional** tick, unticked by default; signing up works without it: *"Add [organisation] to Robots For All's partners register: its name, kind, sector, province and what it does with us on the platform. We use it to manage our work together and to tell you about partnerships and funding calls that fit. We never sell it. You can ask us to remove it at any time at privacy@robotsforall.org.za."* A second optional tick, shown only while the partners mailing list switch is on (FR-d): *"Also send [organisation] the STEM Brief and partnership news by email. Unsubscribe any time."* Only organisation details are copied into the register; the person who signed up is **not** copied as a named contact until the lawyer clears named contacts. Untick or remove later from the organisation's settings; the entry is then deleted from the register. Behind a new `partner_register_signups` legal switch (off). |
| FR-17 | **Duplicates** are merged by website domain and normalised name; the merge keeps every source. |

## 6. The human step

| ID | Requirement |
|---|---|
| FR-18 | **Weekly approval queue:** *to check* cards, highest score first, each with its source link and what was found; **keep**, **reject** (with a reason, so the rule can be tuned) or **snooze**. Nothing enters the register's lists until kept. |
| FR-19 | **Nothing is sent automatically.** Letters and proposals are made from templates (FR-24) and sent by a person. |

## 7. Upkeep and reminders

| ID | Requirement |
|---|---|
| FR-20 | **Re-checks:** every kept organisation's source pages are re-checked every 90 days; a dead link or changed page flags the record for a look. |
| FR-21 | **Deadline reminders** at 30, 14 and 3 days before an opportunity's deadline. |
| FR-22 | **The pipeline moves itself** on events: *Proposal sent* when a proposal is sent from the register, *Funded* when money is marked received, *Reporting* when a report date is set, *Renewal* 60 days before a grant ends. |
| FR-23 | **Reports owed:** a funder's report is pre-filled from our impact reports (counts only, groups under 10 hidden, impact reporting rules) as a template for a person to finish. |
| FR-24 | **Templates and a facts library:** our mission, impact numbers (live from impact reporting), kit costs, budgets and short descriptions of each programme, merged into letter and proposal templates by simple fields (no AI). |
| FR-25 | **Weekly digest** to the owner (in-app inbox, email or WhatsApp as the owner sets): the top 10 new cards, deadlines this month, follow-ups due, reports owed. |

## 8. Views

| ID | Requirement |
|---|---|
| FR-26 | **This month** (deadlines in the next 30 days); **pipeline board** (cards by stage); **by theme** (fit tag, kind and region filters, for example teacher training in Gauteng); **reports due**; **ready now** against **after registration**. CSV export for the owner. |

## 8a. Mailing list and newsletter (owner, 2026-12-20)

| ID | Requirement |
|---|---|
| FR-28 | **Send newsletter** flag on a kept organisation: a person ticks it; the newsletter's partners edition goes to its role-based business address (newsletter NL-17), behind the legal switch `partners_mailing_register` (off until the lawyer signs off). |
| FR-29 | **Invite to newsletter** button on a contact (newsletter NL-18), built with the switch `newsletter_invite` **off for later use**. |
| FR-30 | **Status and sync:** each organisation shows *on the list*, *subscribed*, *invited, no answer*, *declined* or *do not contact*; unsubscribes sync both ways (NL-19); *do not contact* blocks every send and invite. |
| FR-31 | **Intake into the newsletter:** an intake card can be marked *Use in the newsletter* with its section (NL-12), so one intake feeds both the register and the newsletter. |
| FR-31a | **The standard invitation** (owner, 2026-12-26; the single invitation of newsletter NL-49): when a card has a public business email and `newsletter_invite` is on, the Outbox (`outbox.md`) drafts this email for a person to review and send; never sent automatically, never a second time unless they subscribe. Fields in brackets fill from the card; the person can edit before sending. Subject: *Evidence to help your CSI reach further in STEM education*. Body: *"Dear [Organisation] team, / Every rand of CSI invested in STEM education should reach as many learners as possible, and do so where the evidence says it works. / STEM Brief is a free monthly briefing from Robots For All that helps with exactly that. Each issue brings together, in a few minutes' reading: research and data on STEM, coding, robotics and AI education in South Africa, with what other countries are learning; policy and curriculum changes that affect schools; funding calls, awards and conferences across the sector; events across the country, not only ours; ideas that work: programmes locally and abroad worth copying, with what each one costs. / Every item names its source, so you can check it and use it in your own planning. / You can read the latest issue here, with no sign-up needed: [latest issue link] / If you'd like it each month, subscribe here: [subscribe link] / We're writing because [Organisation] supports [focus from the card] in South Africa. This is the only email we'll send unless you subscribe. If you'd rather not hear from us at all, reply "no thanks" or write to privacy@robotsforall.org.za and we'll remove your details. / Kind regards, / [sender name] / Robots For All / robotsforall.org.za / Engineers start with cardboard."* No reach or impact numbers about us; a "no thanks" reply sets *do not contact* (FR-30). Wording checked by the lawyer (lawyer review §3.20, question 4). |

## 9. Later: AI features (off)

| ID | Requirement |
|---|---|
| FR-27 | Behind the back-office switch `funders_ai` (off; not built now): AI reading of annual reports and articles to pull out focus, spend and how to apply; AI tagging and scoring; AI drafts of letters and reports from the facts library. When built: through the helper service with a monthly cap, every fact with its source link and a confidence level, and a person still approves and sends. |

## 10. Threat and privacy notes

- **Business data only** at first: organisations and role-based contacts. Named people wait for the lawyer (§3.11). An opt-out on every message we send.
- **No scraping** of paid or members-only sites; robots rules and terms respected; fetches rate-limited and identified as Robots For All.
- **Wrong facts:** every fact keeps its source link and date; nothing is kept without a person's approval; deadlines are shown with their source.
- **Access:** back-office roles only (owner and a *fundraising* role); every change in the audit log.

## 11. Acceptance criteria

1. A feed item mentioning "coding" and "Foundation Phase" with "closing date 31 March" becomes a *to check* card tagged Foundation Phase coding with the deadline filled in.
2. A watched page that changes makes a card showing the changed text; an unchanged page makes none.
3. Two cards for the same website domain merge into one organisation with both sources.
4. A kept opportunity with a deadline sends reminders at 30, 14 and 3 days.
5. Marking a grant as funded moves it to *Funded*; setting a report date moves it to *Reporting* and pre-fills the report from impact counts.
6. No AI call is made anywhere in the register while `funders_ai` is off (test).

## 12. Work plan (queued in `docs/next.md`)

- FR-a: records, labels, pipeline, priority score, views, approval queue, back-office role (FR-1 to FR-10, FR-17 to FR-19, FR-26). *(built 2026-12-22, migration 0355: cards are added by hand until the collectors come; the score's rules are fit = 1 + matching fit tags, size from the biggest open amount (none 1, under R50 000 2, under R250 000 3, under R1m 4, else 5), likelihood = 1, +2 when we have every paper they need, +1 for a past touch, +1 when they gave to similar groups, each at most 5; reports due come from Activity entries of the kind *Report due*)*
- FR-b: collectors: feeds, page watcher, funding inbox, keyword and pattern rules, uploads, platform signals (FR-11 to FR-16). *(FR-b1 built 2026-12-22, migration 0370: feeds and watched pages read from a *Read now* button, at most ten not read in six days; robots rules, https only, no login; kind keywords edited with the fit tags; a deadline needs a closing word (closing date, deadline, apply by…) before the date; a call found waits in the queue as a new call, also for a kept organisation (keep accepts it, reject removes only the call); unmatched items stay 14 days on a low match list, cleared after 60. FR-b2: the weekly run on its own, the funding inbox, links and uploads; FR-b3: platform sign-ups. FR-b2a built 2026-12-22, migration 0371: *Links and uploads* reads a pasted link (a page up to 600 KB or a PDF up to 10 MB, robots rules first), an uploaded PDF (read in memory, never kept) or pasted words; names are found from the register, a *Known funder names* list kept on the same page and funder-shaped names (… Foundation, Trust, Fund, Agency, Commission, Council, SETA, Department of …), at most 40, each with up to three lines it appears in and the fit tags and kind those lines match; a person ticks the ones to add (known names come ticked), and each becomes a card or joins the one with the same name, the source keeping where it was found (an upload has no address); a mention makes no funding call. The PDF reader is our own, no dependency: text shown with ordinary fonts is read; two-byte glyph fonts and scanned pages aren't, and the page asks for the words to be pasted instead. FR-b2b built 2026-12-22, migrations 0372 (public: mail inboxes, kept only for a listed sender, cleared once read, deleted after 30 days) and 0373 (private): the address is `funding@robotsforall.co.za` on the alerts subdomain, which Email Routing hands to the notify Worker (the main domain's mail stays with its host, and a forwarded mail would fail SPF); a listed sender is a *newsletter sender* on *Funder feeds and pages*, its domain or a subdomain; DKIM must pass for the sender's domain and SPF must pass; the HTML part is split into items at its headings, each with its first link that isn't *unsubscribe* or *view online*, and read with the feeds by *Read now*.; FR-b3a built 2026-12-22, migrations 0385 (public) and 0386 (private): foundations and outside organisers see the optional FR-16a tick on their sign-up form and in their admin settings while `partner_register_signups` is on; a tick keeps the choice with its wording version (0.1) and who ticked, and the register gets a card to check with the organisation's name, kind (*Non-profit* for a foundation), province and a note of what it does with us, linked to its workspace; nobody is added as a contact; unticking, or the workspace being deleted, deletes the entry; sponsors and the second tick come in FR-b3b)*
- FR-d: mailing list and newsletter links (FR-28 to FR-31), with newsletter NL-e. *(built 2026-12-22, migrations 0381, 0383 and 0384: the organisation page has a *STEM Brief* section with its state, *Send newsletter* (kept organisations only), *Do not contact* (unsubscribes at once, blocks every send and invite) and, per contact with an email, *Invite to newsletter* while `newsletter_invite` is on; *Use in the newsletter* puts an item in the Wider world queue with the first source's link; a confirmed subscription adds one to likelihood; the newsletter spec's NL-e note has the rest)*
- FR-31a: the standard STEM Brief invitation. *(built 2026-12-26, migration 0502, private: while `newsletter_invite` and `newsletter_subscriptions` are on, a kept card with a contact email gets the standard invitation drafted once in the Outbox (kind *STEM Brief invitation*), to its first contact by role, when it is kept or gets its first email; *Draft the invitations* on the register page drafts the cards kept before the switch went on (100 a press); *Invite to newsletter* on a contact drafts it too. The fields fill from the card: the name, the focus (its fit tags, else STEM education), the latest STEM Brief's open address, the subscribe link (the double opt-in confirm link) and the sender's name (*The Robots For All team* unless the owner set another). Nothing is sent until a person presses Send in the Outbox; then the contact shows as invited and the card gets an *email sent* activity. A card invited or with one waiting is never drafted again; a discarded draft drops its pending subscription and is never redrafted on its own (a person can invite by hand). A reply whose first unquoted line is "no thanks" sets do not contact (FR-30). The automatic invitation email (NL-18 as first built) is retired.)*
- FR-c: upkeep, reminders, templates and facts library, report pre-fill, weekly digest (FR-20 to FR-25). *(built 2026-12-22, migration 0378: re-checks from a *Re-check now* button on *This week* (sources of kept organisations last checked 90 or more days ago, ten at a time, read politely like the collectors; a page that can't be read is flagged *not reachable*, a page whose text hash changed *changed*, until a person clears it); reminders made by the notify run once a deadline is 30, 14 or 3 days away (only the nearest step when first seen late); the pipeline moves forward only: *Proposal sent* on a proposal activity (or *I sent it* from a proposal template), *Funded* when money received is dated (the call marked won), *Reporting* when a report date is set, *Renewal* 60 days before the grant ends; a facts library of typed facts plus live platform totals for the last 12 months (learners enrolled, schools and clubs, lessons taught, answer sheets returned, badges earned), each hidden under the minimum group size; letter, proposal and report templates with `{{fields}}` merged in the back office for a person to copy, finish and send; the weekly digest made each Monday and kept on *This week*, also emailed to the owners when an owner chooses email; WhatsApp waits for a WhatsApp provider)*

### 12a. FR-b2c plan: the weekly read on its own (draft for the owner, 2026-12-23)

Today the feeds, watched pages, the funding inbox and the 90-day re-checks are read only when a person presses *Read now* or *Re-check now*: the admin Worker reads them and saves what it finds through the register's functions, which check the person's *fundraising* or owner role (`fr_require`). A run on its own has no person, so it needs **an identity of its own**. This plan asks the owner to choose one; nothing is built until then (CLAUDE.md §9.2).

**What the run does (the same in every option)**
- Once a week, Monday 03:00 SAST, from a Cloudflare cron trigger: the same work as *Read now* (sources not read in six days, at most ten a run, robots rules, our own name, https only, no login) and then the inbox items waiting; the 90-day re-checks stay on the button for now (they flag, they don't add).
- The code that reads stays in `apps/admin/src/lib/funder-collect.ts` (private, §9.12); the run calls the existing `runCollectors` and `runInbox` with a different way of calling the database.
- What it saves is marked as made by *the weekly read* (no person): `created_by` empty and an audit row with actor `funders-weekly-read`.
- A heartbeat `telemetry_heartbeat('funders_read')` each run, with a seven-day-and-a-day limit on Capacity, so a stopped run raises a warning (RS-25).
- Still no AI call (FR-27, acceptance 6), and nothing is sent: the cards wait in the queue for a person (FR-18, FR-19).

**The identity: three options**

| | Option | What it holds | For | Against |
|---|---|---|---|---|
| 1 *(recommended)* | A database role of its own, `fr_collector`: no login, granted to Supabase's API role, allowed to run only new wrappers of the eight collector functions (`fr_collect_plan`, `fr_unseen`, `fr_mark_seen`, `fr_collect_card`, `fr_collect_low`, `fr_collector_checked`, `fr_inbox_waiting`, `fr_inbox_taken`) and the heartbeat. Its key is a long-lived token for that role, made once by the owner with Supabase's JWT secret (the secret stays with the sign-in service, ADR-0013) and set on the admin Worker as `FUNDERS_RUN_KEY`. | The admin Worker gains a key that can add cards and nothing else. | Least privilege; a leaked key can only add *to check* cards, which a person still approves. | One new owner step (making the token, `docs/deploy.md`); Supabase's newer API keys may change how custom roles are signed, so the token must be remade if the JWT secret changes. |
| 2 | Supabase's service key on the admin Worker, used only by the cron path, with service-only wrappers. | The admin Worker gains the key that passes every rule. | No new role; the same pattern as the notify run. | The back office's Worker would hold the master key: a mistake anywhere in it could read or change any table. |
| 3 | The notify run (already holding the service key, and already running `fr_upkeep`) does the reading. | No new key anywhere. | Nothing new to set up. | The reading code would move into `apps/notify`, which is public: the register's logic would cross the open/closed boundary (§9.12), so this would need the owner's exception. |

**Tests when built:** the new role can run the eight wrappers and the heartbeat and nothing else (PGlite, `data-rules.test.ts` lists it); a card saved by the run has no `created_by` and an audit row; the cron path reads at most ten sources and skips when the key is unset; the heartbeat is recorded; no AI call.

**Owner decision (2026-12-27): option 1**, a database role of its own (`fr_collector`). The open designs finder's run on its own (OD-b3) uses the same pattern with its own role.

*(Built 2026-12-27, FR-b2c1: migration 0528 (private) makes `fr_collector` (no login, granted to Supabase's `authenticator`), the nine wrappers `fr_run_plan`, `fr_run_unseen`, `fr_run_mark_seen`, `fr_run_collect_card`, `fr_run_collect_low`, `fr_run_collector_checked`, `fr_run_inbox_waiting`, `fr_run_inbox_taken` and `fr_run_finished` (the heartbeat `funders_read` and the audit row with actor `funders-weekly-read` and the run's counts), each runnable only by that role; inside one, `fr_require` passes for a token whose role is `fr_collector`, so what the run saves has no person. The plan and the inbox take no arguments (ten sources, twenty mails, as Read now). Migration 0527 (public) lets any job name report a heartbeat. The admin Worker's own entry (`apps/admin/src/worker.ts`) adds the cron `0 1 * * 1` and calls `weeklyRead` (`apps/admin/src/lib/funders-weekly.ts`), which does nothing without `FUNDERS_RUN_KEY`; Capacity warns after eight days without a run. The owner makes the token: `docs/deploy.md` §5 step 11.)*

### 12b. Seed leads to import as drafts (owner, 2026-12-27)

Owner: *"The information collected now is valuable, let's not lose it: get it into the system with the rest as draft."* Each row becomes a card in *Funders to check* (status *to check*, nothing sent, no invitation drafted until a person keeps it), with its evidence links, made by *planning import* in the audit log. Public contact details only. Checked by the planning chat on 2026-12-27 (`claude/funder-leads-checked_v1.0.md` in the Project).

| Organisation | Kind | Fit tags | Priority hint | Evidence (public) |
|---|---|---|---|---|
| Cape Town Science Centre (STEM Clubs Network, REACH robotics hubs) | Partner (channel) | clubs, robotics, coding, Western Cape | High | https://www.ctsc.org.za/stem-clubs/ · https://www.ctsc.org.za/reach-hubs/ · stemclubs@ctsc.org.za · reach@ctsc.org.za |
| Advancing Knowledge NPC (Science TLC labs, SACE short courses) | Partner (delivery) | labs, teacher training, Western Cape | High | Mail & Guardian partner content 2022–2025 (mg.co.za, Advancing Knowledge NPC) · WCED statement 2023-09-19 (gov.za) |
| Garden Cities Archway Foundation | Funder (CSI) | labs, education, Western Cape | High | Mail & Guardian partner content (R25m–R30m a year to education, as stated by Garden Cities) |
| Datatec Educational and Technology Foundation | Funder (CSI) | STEM education, teachers, bursaries | High | https://www.datatec.co.za/csi-datatec-foundation.php |
| CASME (Centre for the Advancement of Science and Mathematics Education) | Partner (teacher development) | teacher training, KwaZulu-Natal | Medium-high (PBO/18A not confirmed) | https://www.casme.org.za · NASCEE member page |
| CEF Group (Central Energy Fund SOC) | Funder (state-owned CSI) | basic education | Medium (prefers registered NPOs or government) | https://cefgroup.co.za/csi |
| 27four Investment Managers (Agrarius sukuk programme) | Watch | agriculture, community | Medium-low (an investment product, no CSI found) | Owner's note 2026-12-26 (YouTube advert) |

*(Built 2026-12-27, migration 0526, private: the seven cards arrive as *to check* in the order above, each with its public links as sources (a Mail & Guardian or gov.za item whose exact page is still to be found keeps the site's address and says so), the two CTSC role addresses as contacts, the fit words and priority hint in a dated note, regions where the row names a province, and only the register's own fit tags (robotics kits, teacher training) where one fits; an audit row `funders.planning_import` each; a lead whose name or website is already in the register is skipped, so running `fr_seed_import_2026_12_27()` again adds nothing. Kind: the three partners as non-profits, Garden Cities and Datatec as corporate CSI, CEF as government, 27four left open.)*

Left out (not confirmed): "STEM Ignited", "SYS Foundation". RevenueBase is a paid directory: manual look-up only.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.8 | 2026-12-27 | FR-SEED built (§12b): the seven seed leads as cards to check (migration 0526); FR-b2c1 built (§12a): the weekly read as `fr_collector` (migrations 0527, 0528) |
| 0.7 | 2026-12-27 | §12a: owner chose option 1 (`fr_collector`); §12b: seed leads to import as drafts |
| 0.6 | 2026-12-26 | FR-31a built (§12): the standard invitation drafted in the Outbox once per card, a person sends |
| 0.5 | 2026-12-23 | §12a: FR-b2c plan for the weekly read on its own (three options for its identity), for the owner |
| 0.3 | 2026-12-22 | FR-c built (§12): how re-checks, reminders, the automatic moves, the facts library and the digest work |
| 0.2 | 2026-12-20 | Owner: §8a mailing list drawn from the register (FR-28, legal switch off), invite built and off (FR-29), status and sync, intake into the newsletter |
| 0.1 | 2026-12-20 | First draft from the planning chat (owner, 2026-12-20: free sources, automation first, no AI calls for now) |
| 0.4 | 2026-12-22 | FR-d built (§12): Send newsletter, Do not contact, the invite, sync, Use in the newsletter |
| 0.3 | 2026-12-22 | FR-16a: the sign-up wording for platform sign-ups (optional ticks, organisation details only, no named contact) behind `partner_register_signups` |
| planning | 2026-12-25 | FR-27 to be built now through the growth engine (owner: AI drafting back on, a person approves) |
| planning | 2026-12-26 | FR-31a: the standard STEM Brief invitation, drafted into the Outbox per new card (owner) |
