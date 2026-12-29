# Spec: Growth engine (speed to market, speed to value)

> **Version:** 0.6 · **Date:** 2026-12-26 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-25, planning chat)
> **Class:** private (back office only; never in the public half, CLAUDE.md §9.12).
> Depends on: partners and funders register (`funders-register.md`, FR-24, FR-27), newsletter (`newsletter.md`), pilot interest (`pilot-interest.md`), outcome packages (`outcome-packages.md`), impact reporting (`impact-reporting.md`), events (`event-builder.md`), the helper service (ADR-0018), the staff inbox (inventory IN-4a), CLAUDE.md §7 and §8.

## 1. Why

Business = speed to market + speed to value, with AI in the middle. We already have most of the parts (register, newsletter, events, talk kit, pilot page, packages, impact reports). This spec joins them into one loop and measures it:

**Story → AI drafts, a person approves → proposals, content, networking, talks → pilots → value fast (measured) → proof → back into the story.**

Audience for 2027: Gauteng schools first, and foundations and CSI funders. LinkedIn first.

## 2. Owner decisions (2026-12-25)

1. **AI drafting is switched back on** for proposals, the newsletter and social posts. This replaces "no AI calls for now" (funders register, 2026-12-20). Every draft is approved by a person before it goes anywhere; nothing is sent or posted by the AI.
2. Two speed measures: **time to first lesson** (aim: 1 day) and **time to first impact report** (aim: 30 days).
3. The story one-pager is written by the planning chat and approved by the owner before RaF Marketing uses it.

## 3. Requirements

### 3.1 The story

| ID | Requirement |
|---|---|
| GE-1 | **Story in the facts library** (FR-24): five fields (the problem, who we serve, how we do it, proof, the ask), each versioned with who approved it and when. Drafts and templates take the story only from here. The owner approves every version. |

### 3.2 AI drafting, a person approves

| ID | Requirement |
|---|---|
| GE-2 | **Drafting switches** in the back office, each off until the owner turns it on: `funders_ai` (FR-27, now built), `newsletter_ai` and `social_ai`. The server checks the switch. |
| GE-3 | **One drafting path:** through the helper service (`apps/helper`, private prompt `drafter-v1`) with a monthly cap and a per-draft cap. Inputs are only the facts library, published impact counts (minimum group 10), outcome packages and public call text. **No personal data**, no children's details, no names from pilot or register contacts. |
| GE-4 | **Every draft is labelled "AI draft"** until a person approves it. Approval records who and when (audit log). Sending, posting and submitting are always done by a person. **Exception (owner, 2026-12-29):** social posts post automatically at their time after the owner approves them (`docs/specs/social-posts.md` §2.2, SOC-21). |
| GE-5 | **Claims check:** each draft is checked against the approved claims list (built, in development, planned, as in the marketing brief). A planned thing described as available, a number not from impact reporting, or a partner or funder named without permission is flagged and blocks approval until edited. Every fact in a proposal carries its source. |

### 3.3 Speed to market

| ID | Requirement |
|---|---|
| GE-6 | **Proposal pack** from a funding call card: a draft letter and proposal from the story, live impact numbers, the matching outcome package (OP-3 for funders, others as they fit) and a budget from kit costs (FR-24). The draft goes to the Outbox (`outbox.md`), where a person edits, approves and sends it. |
| GE-7 | **Newsletter draft and social cuts:** a monthly issue drafted from the month's facts (newsletter req. 6), then three short posts per issue for LinkedIn first (also usable on Instagram and YouTube community). Text only, copied by a person; **no posting API, no trackers**. Pictures only from the approved library: no learners' faces unless a release is recorded. |
| GE-8 | **Event follow-ups:** after an event closes, a draft thank-you and results summary for the organiser and partners (adults only) and a draft news item for the newsletter; emails go to the Outbox for a person to send. Children appear by nickname and team only, as in results. |
| GE-9 | **How you heard about us:** an optional choice on the pilot form (talk, event, LinkedIn, newsletter, a friend, other). Counts only; no tracking links or URL tags. |

### 3.4 Pilots and speed to value

| ID | Requirement |
|---|---|
| GE-10 | **Pilot tracker:** each pilot interest entry moves through stages: new, contacted, setting up, live, first impact report, testimonial. Stage changes are audited; entries keep the 12-month rule (PI-4). Counts by stage and kind. |
| GE-11 | **Time to first lesson:** per organisation, from the day it is set up to the first lesson started by one of its classes. **Time to first impact report:** to the first impact report sent to it. Shown per organisation in the back office; medians in internal reports; public only as a median over at least 10 organisations. **Owner, 2026-12-26:** the first lesson is the earliest answer-sheet record by a learner in one of its classes (after joining it), "taught on paper" mark in one of its classes, or signed-in "I taught this" count by one of its staff (anonymous counts can't be tied to an organisation); a report is sent when a person records it (by hand, or from a printed report for a scope) or a foundation's monthly report mail goes out. |
| GE-12 | **Nudges:** an organisation past 1 day without a first lesson, or past 30 days without a report, goes to ~~the staff inbox (IN-4a)~~ **our own team in the growth view** (owner, 2026-12-26) for a person to help, who marks it helped. No automatic messages to the organisation. |

### 3.5 Proof

| ID | Requirement |
|---|---|
| GE-13 | **Testimonials from adults only:** a teacher, principal, coach, parent or funder gives a quote with written consent (where it may be used, name, role and organisation shown as they choose, withdrawable at any time, taken down within 7 days). **Never children** (no quotes, photos or voices). Behind the legal switch `testimonials`. Drafts may use a testimonial only while its consent stands. |
| GE-14 | **Growth view** in the back office: pilots by stage, open funding calls, drafts waiting for approval, issues sent, the two speed measures, AI drafting spend against the cap. |

## 4. Threat notes

- **Wrong claims:** AI can invent facts or overstate status. Mitigated by GE-5 (claims check, sources) and GE-4 (a person approves).
- **Personal data to AI:** prevented by GE-3 (an allow-list of input sources only; a test that no contact or learner field reaches the prompt).
- **Cost:** caps per draft and per month; drafting stops at the cap.
- **Testimonial misuse:** consent per quote, withdrawal, takedown, audit (GE-13).

## 5. Acceptance criteria

1. With a drafting switch off, no AI call is made for that kind of draft (test).
2. No draft can be sent, posted or exported as final without a person's approval (test).
3. A draft that calls a planned feature available is flagged and can't be approved until edited (test).
4. The prompt inputs never include contact names, emails or learner data (test).
5. The two speed measures are worked out for a test organisation, and the nudge reaches our own team in the growth view, never the organisation (test; owner, 2026-12-26).
6. A withdrawn testimonial disappears from the facts library and from unapproved drafts (test).

## 6. Timeline

January 2027: GE-a and GE-c (drafting, proposals, pilot tracker). February 2027, before schools are busy: GE-b, GE-d and GE-e. The story one-pager first, in the week of 4 January.

## 7. Built

- **GE-a1** (2026-12-25; migration 0476, private): the story's five fields versioned in the facts library (writers propose, only the owner approves; drafts read the latest approved version only); the `funders_ai`, `newsletter_ai` and `social_ai` drafting switches (off, owner only, audited; `ge_switch_on` is the server's check); drafts (proposal, letter, newsletter issue, social post, event follow-up) for the owner, fundraising (proposals and letters) and communications (the rest), labelled "AI draft" until a person approves them, approval and every edit audited, editing an approved draft takes it back to a draft, and the final text only from an approved draft (`ge_draft_final`, acceptance 2); the claims check on every save and again at approval (acceptance 3): a claim on the approved claims list that is planned or in development, in a sentence that doesn't say so; a number not in the approved story, the facts library, the live impact counts (minimum group) or the draft's own sources (0 to 12 and years are allowed); a kept partner or funder named without permission (`may_name` on the register, set on its page; the organisation written to may be named). Every source is a fact and where it comes from. Back office *Drafts* (`/growth/`), one draft, and *The story and the claims list*. No AI call yet.
- **GE-a2** (2026-12-25; migration 0477, private): the drafting path. *Draft with AI* on *Drafts* asks the helper service (`POST /helper/draft`, prompt `drafter-v1`); the helper first calls `ge_draft_take` as the writer, which checks the role, the kind's switch (off: no AI call, acceptance 1), the monthly cap (a draft goes ahead only if the cap leaves room for the most one draft may cost) and the platform's helper budget, and gives the only inputs allowed: the approved story, the facts library, the live impact counts, the outcome packages and, for a proposal or letter, the funding call's public text and the funder's name. The helper keeps only those keys and strips anything that looks like an email, phone, ID number or link before the call (acceptance 4), records the cost against drafting and the platform's helper spend, and saves the reply (title, text, sources) as an AI draft through the claims check. The owner sets the caps (monthly rand, most per draft, longest reply).
- **GE-a3** (2026-12-25; in migration 0477): *Proposal pack* on each funding call in the register makes a letter and a proposal to the funder as drafts (not AI): the approved story, the live impact counts, the funder outcome package (OP-3 and the packages for foundations and sponsors, a package not yet available marked planned), a budget from the facts library's `kit…` and `budget…` facts, and the call's amounts; every fact with its source, and both through the claims check. *Draft with AI* next to it opens *Drafts* for that call (with `funders_ai` on).
- **GE-b1** (2026-12-25; migration 0480, private): *This month's issue* on *Drafts* writes a newsletter issue draft from the month's facts (lessons approved that month, competitions open, results confirmed with places 1 to 3 by nickname or team only, never a school), the approved story and the live counts, each with its source (not AI; with `newsletter_ai` on, *Draft with AI* writes one from the month's lesson ids and competition names, no places). An approved issue's page cuts three social posts from it (`ge_social_cuts`: paragraphs after the title, a short one kept with the next, at most 600 characters, LinkedIn first), or *Draft a post with AI* (with `social_ai` on) from the approved issue's text; at most three posts per issue, each a draft a person approves, copies and posts (no posting API, no tracking links). A post picks pictures only from the approved library (`ge_picture_library`: pictures of published issues of The Build without a face; a face is refused because no learner's release is recorded), checked again at approval.
- **GE-b2** (2026-12-25; migration 0481, private): *Event follow-ups* on *Drafts* lists events closed in the last 90 days with public, confirmed results (official or a public leaderboard, not hidden); *Draft the thank-you and news item* writes a thank-you and results summary for the organiser and partners (adults only) and a news item for the newsletter, both drafts linked to the event, with places 1 to 3 per bracket as the results show them (a team's name or a learner's nickname; never a school, an organisation or an adult's name) and their sources (not AI). With `newsletter_ai` on, *Draft with AI* writes a follow-up from the event's name, kind and dates only (no places reach the prompt) and links it to the event (`ge_draft_event`).
- **GE-d** (2026-12-26; migration 0493, private): *Growth view* in the back office (owner, fundraising and communications roles): at a glance, pilot interest by kind and by stage (migration 0501, with GE-c), open funding calls, drafts waiting for approval, newsletter issues sent and this month's AI drafting spend against the cap; **speed to value** for every school, club and foundation (set up, first lesson, first report, days to each), medians with the number measured, public only over 10 or more (`ge_speed_public` returns no median until then); **Needs a person**: organisations late for a first lesson (1 day) or a first report (30 days), for our team, each with *Helped* (audited, `growth.nudge_helped`); *Report sent* by hand per organisation, and *Record as sent to the organisations in this scope* on Reports → print (the reports role may record, `growth.report_sent`). Families and event organisers are not measured.
- **GE-c** (2026-12-26; migration 0500, public, on the pilot interest tables of 0428): *How did you hear about us? (optional)* on `/pilot/` (a talk, an event, LinkedIn, the newsletter, a friend or colleague, other, or *Rather not say*), kept with the entry and counted only (`pilot_heard` by kind and answer); nothing is read from links or the request. Each entry has a stage (new, contacted, setting up, live, first impact report, testimonial), set by an owner on *Pilot interest* (`set_pilot_interest_stage`); *Mark contacted* moves a new entry to contacted; every change is audited as `pilot.stage` with the stages only, and counts as a contact, so the 12 months start again (PI-4). *Pilot interest* shows the entries by stage and kind; the nightly `pilot_stage` count (a snapshot by kind and stage) is in Reports.
- **GE-e** (2026-12-26; migration 0507, private): *Testimonials* in the back office (`/growth/testimonials/`; owner, fundraising and communications) and the `testimonials` legal switch (off; lawyer review §3.18). A quote is recorded only while the switch is on, from an adult (teacher, principal, coach, parent or funder, and the person recording ticks that it is an adult's own words, never a child's words, photo or voice), with its consent: where it may be used (website, proposals, newsletter, social media), the name, role and organisation shown exactly as chosen (each may be left out), the consent wording agreed to (the §3.18 wording until the lawyer's), how and when consent was given; who gave it is kept to find it on withdrawal and never shown. A quote is never edited (a changed quote is a new consent). The facts library (*Facts and templates*) lists the quotes usable now, each with its uses and a source line for a draft (`ge_testimonials_usable`, empty while the switch is off). Withdrawing (always allowed, switch on or off; audited) takes the quote out of the facts library at once and out of every draft with its attribution and source line; an approved draft goes back to draft to be approved again (acceptance 6). Takedown elsewhere is due within 7 days (overdue shown first); a person confirms it, and the quote, who gave it, the names and the consent are erased, leaving only the dates, the kind of person and the uses. Testimonials don't reach the AI drafter (GE-3's input allow-list is unchanged): a person copies a quote into a draft. Whether a draft's kind matches the quote's uses is for the person approving it.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-25 | Proposal and follow-up emails go through the Outbox (`outbox.md`) |
| 0.1 | 2026-12-25 | First draft from the planning chat (owner, 2026-12-25: AI drafting back on with a person approving; two speed measures; story one-pager) |
| 0.2 | 2026-12-25 | §7 Built: GE-a1 (story, switches, drafts and approval, the claims check) GE-a2 (the drafting path through the helper service) and GE-a3 (proposal packs) |
| 0.3 | 2026-12-25 | §7 Built: GE-b1 (the monthly issue draft, social cuts, pictures from the approved library) and GE-b2 (event follow-ups) |
| 0.4 | 2026-12-26 | Owner answers for GE-d: what counts as a first lesson and a report sent (GE-11); nudges go to our own team in the growth view, not the staff inbox (GE-12, acceptance 5). §7 Built: GE-d |
| 0.5 | 2026-12-26 | §7 Built: GE-c (How you heard about us, the pilot tracker's stages, counts by stage and kind) |
| 0.6 | 2026-12-26 | §7 Built: GE-e (testimonials behind the `testimonials` legal switch, withdrawal out of the facts library and drafts, takedown) |
