# Spec: Growth engine (speed to market, speed to value)

> **Version:** 0.2 · **Date:** 2026-12-25 · **Owner:** Rashid Ishmail · **Status:** Approved (owner, 2026-12-25, planning chat)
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
| GE-4 | **Every draft is labelled "AI draft"** until a person approves it. Approval records who and when (audit log). Sending, posting and submitting are always done by a person. |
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
| GE-11 | **Time to first lesson:** per organisation, from the day it is set up to the first lesson started by one of its classes. **Time to first impact report:** to the first impact report sent to it. Shown per organisation in the back office; medians in internal reports; public only as a median over at least 10 organisations. |
| GE-12 | **Nudges:** an organisation past 1 day without a first lesson, or past 30 days without a report, goes to the staff inbox (IN-4a) for a person to help. No automatic messages to the organisation. |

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
5. The two speed measures are worked out for a test organisation, and the nudge reaches the staff inbox (test).
6. A withdrawn testimonial disappears from the facts library and from unapproved drafts (test).

## 6. Timeline

January 2027: GE-a and GE-c (drafting, proposals, pilot tracker). February 2027, before schools are busy: GE-b, GE-d and GE-e. The story one-pager first, in the week of 4 January.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.2 | 2026-12-25 | Proposal and follow-up emails go through the Outbox (`outbox.md`) |
| 0.1 | 2026-12-25 | First draft from the planning chat (owner, 2026-12-25: AI drafting back on with a person approving; two speed measures; story one-pager) |
