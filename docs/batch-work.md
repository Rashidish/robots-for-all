# Batch work and fallbacks

> **Version:** 0.2 (draft) · **Date:** 2026-12-23 · Spec: `docs/specs/resilience-security.md` RS-3, RS-10
> Keep this list current when a scheduled job or a fallback is added or changed.

Every job that works through a queue, with how much it takes in one run, how it is retried and what happens when its provider is down. RS-3 asks for batch work that is **spread over time, retried, never all at once**; RS-10 asks for a **fallback** for each outside service. Each line names the code, so a reviewer can check it.

## 1. Scheduled jobs

| Job | Where | When | At most per run | Retried | When the provider is down |
|---|---|---|---|---|---|
| Parent messages (WhatsApp, SMS, email, inbox) | `apps/notify` `sendDue` (`notify_due`) | every 5 min, not in quiet hours | 50 a round, 3 rounds | each message's attempts, then the next channel | falls back to the next channel, ending in the in-app inbox (PE-10) |
| Weekly parent questions | `apps/notify` `writeWeek` | daily 17:00 SAST | the day's parents (one question each) | next day | written to the inbox; sending follows the line above |
| District emails | `apps/notify` `sendDistrictMail` | every 5 min | 25 (`MAIL_PER_RUN`) | stays queued | the run stops at the first failure; tried again in 5 min |
| Sponsors' thank-you emails | `apps/notify` `sendSponsorMail` | every 5 min | 25 | stays queued | as above |
| Staff running-low emails (IN-a3b) | `apps/notify` `sendStaffMail` (`staff_mail_due`) | every 5 min | 25 emails; at most 5 an adult a day | stays queued for two days; the message still shows in the staff inbox | as above |
| Foundation monthly reports | `apps/notify` `sendFoundationReportMail` | made once from the 1st; emails every 5 min | 25 emails | stays queued | as above; the report is in the console anyway |
| Newsletter confirmations (email, WhatsApp) | `apps/notify` `sendNewsletterConfirmations`, `sendNewsletterWhatsApp` | every 5 min | 25 each | stays queued (WhatsApp requests expire after 7 days) | as above |
| Newsletter issues (email, WhatsApp) | `apps/notify` `sendNewsletterIssues`, `sendNewsletterIssuesWhatsApp` | every 5 min | 50 (`NEWSLETTER_BATCH`), within the monthly cap | refused for good is recorded; anything else ends the run | the run stops; what is left goes next run |
| Capacity alerts to owners | `apps/notify` `sendTelemetryAlerts` | every 5 min | every due alert (a handful) | marked only when every email went | tried again in 5 min; the job's heartbeat shows on Capacity (RS-25) |
| Certificate service daily job | `apps/cert` `runDaily` | daily 03:17 SAST | name re-keying 500 × 10 (`BATCH`, `BATCHES`); notices as due | next day | emails only when the mailer is set up |
| AI jobs: CAPS suggestions, foundation drafts, library judge | `apps/helper` | every 5 min | 5, 3 and 5 (`CAPS_PER_JOB`, `DRAFTS_PER_JOB`, `RUNS_PER_JOB`) | stays queued | left for the next run; module and cost caps apply |
| Evidence clean-up | `apps/files` | hourly | 500 objects | next run | — |
| Foundation picture clean-up | `apps/lessonstore` | hourly | 500 objects | next run | — |
| Kit store address clearing | `apps/shop` | daily | all due (small) | next day | — |

**Competition reruns** are not a batch: each entry is rerun when it arrives (`apps/compete` `rerunOnService`), within a bounded number of clock moves, or on the organiser's device when the back-office switch says so (CPT-2b). Arrivals spread themselves; the module limits cap entries per minute (RS-4).

**Spread over time:** quiet hours hold parent messages overnight; every email job takes at most its cap and leaves the rest five minutes later; a provider outage costs one try a run, not one per email (`drainMail`, tested in `apps/notify/src/queue.test.ts`).

## 2. Fallbacks (RS-10)

| Service down | What people get | Status |
|---|---|---|
| AI provider | One retry on the default model, then "not available" and the lesson's Common questions (M6 FR-27) | Built. A second provider waits for one to pass the ADR-0018 checklist (RS-d2b) |
| WhatsApp or SMS | The message falls back to the next channel and finally the in-app inbox | Built (PE-10) |
| Email | Queued and tried every 5 minutes; parent emails fall back to the inbox at once | Built; no email goes until the provider is set up |
| Live sessions server | Sessions beyond the server's tested size refused with a plain message (RS-6, MOD-26); a recorded walkthrough instead | Comes with live sessions (Later milestone): both are in RS-d2b |
| GitHub (back office content changes) | Screens that read from GitHub show "Could not read … from GitHub"; reviews, switches, people and every database screen keep working | Built |
| Supabase or any Worker | Lessons, templates, the editor, the simulator and recording keep working offline (RS-7) | Built and tested per service (RS-d1) |

## History

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-14 | First version (RS-d2a): every scheduled job's cap, retry and outage handling; fallbacks per service |
| 0.2 | 2026-12-23 | Staff running-low emails (IN-a3b) |
