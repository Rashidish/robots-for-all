# Spec: Volume, resilience and cyber resilience

> **Version:** 0.28 · **Date:** 2026-12-31 · **Owner:** Rashid Ishmail · **Status:** Approved in principle by the owner (2026-12-13, planning chat)
> Builds on: CLAUDE.md §2 and §7, modules and limits (`docs/specs/modules.md` §5.7), the back office, every Worker, Supabase (ADR-0010, ADR-0017), live sessions (ADR-0022). Maps to POPIA s19 and s22, NIST CSF 2.0 and CIS Controls IG1.

## 1. Purpose

Make the platform hold up under school-hour peaks, survive outages without stopping a classroom, and resist and recover from attacks, with children's data protected throughout.

## 2. Targets (owner may change)

| Target | Value |
|---|---|
| Learners on the platform | 50,000 |
| Online at once | 5,000 |
| Recovery time (RTO) | 4 hours |
| Data loss at most (RPO) | 1 hour |
| Restore drill | every quarter |
| Capacity warning | 80% of any limit or plan quota |

## 3. Requirements

### 3.1 Volume

| ID | Requirement |
|---|---|
| RS-1 | **Load test before go-live** to the §2 targets, with the school-hour (08:00–14:00) and term-start pattern, a competition day and the weekly parent batch; results and the breaking point recorded in `docs/test-plan.md`. |
| RS-2 | **Supabase on a paid plan** before go-live (no pausing), with connection pooling; read replicas when the load test asks for them. |
| RS-3 | **Queues for batch work** (parent messages, certificates, monthly reports, competition reruns): spread over time, retried, never all at once. |
| RS-4 | **Module limits as the safety valve** (MOD-22): platform-wide rate and at-once limits on every service, tuned from the load test. |
| RS-5 | **Capacity view** in the back office: use against plan quotas (Cloudflare, Supabase, AI, messaging, live server) and module limits, warnings at 80%. |
| RS-6 | **Live sessions sized**: the VPS's tested capacity recorded; sessions beyond it are refused with a plain message (MOD-26), never degraded for everyone. *(Built RS-d2b1, 2026-12-24, migration 0417: the tested capacity is the quota of the figure `services.live_learners` on Capacity; scheduling a session refuses when the sessions overlapping it plus the new one would book more learners than that, counted as if every overlapping session met at once.)* |

### 3.2 Resilience

| ID | Requirement |
|---|---|
| RS-7 | **Offline-first stays the first defence**: an outage of any service leaves lessons, templates, the editor, the simulator and recording working; a test proves it per service. |
| RS-8 | **Backups**: Supabase point-in-time recovery, plus an encrypted nightly copy in a separate account the platform's own keys can't delete; storage buckets (evidence, lesson pictures) copied likewise. |
| RS-9 | **Restore drill** every quarter to a scratch project, timed against the RTO and RPO; the result logged. |
| RS-10 | **Fallbacks**: a second AI provider (ADR-0018 checklist) or cached answers; SMS and WhatsApp fall back to the in-app inbox; live sessions fall back to a recorded walkthrough; the back office degrades to read-only if GitHub is down. |
| RS-11 | **No single person**: a second owner-level admin, sealed break-glass accounts (Cloudflare, Supabase, GitHub, Domains.co.za) with hardware keys, domain lock and auto-renewal. |
| RS-12 | **Status page** on our own domain (static, updated from the back office) and an **incident runbook** in `docs/runbook.md`. |

### 3.3 Cyber resilience

| ID | Requirement |
|---|---|
| RS-13 | **Identity**: passkeys or FIDO2 keys for every admin and for Cloudflare, Supabase, GitHub and the registrar; Cloudflare Access in front of the back office; least-privilege roles; secrets rotated at least yearly and on any staff change. |
| RS-14 | **Supply chain**: lockfile installs, Dependabot, CodeQL and secret scanning; GitHub Actions pinned to commit SHAs; high and critical findings block merges (CLAUDE.md §7). |
| RS-15 | **The AI builder**: `main` protected; changes to database migrations and rules, Workers, sign-in, consent and the back office's grants need the owner's review (CODEOWNERS) before merge; all other green PRs merge as today. |
| RS-16 | **Edge**: Cloudflare firewall rules, bot protection, rate limits and DDoS protection on every path; a per-service allow-list of methods and paths. |
| RS-17 | **Data**: a test for every row-level rule (who can and can't read and write); names encrypted with their own key (ADR-0015); nothing about children sent to AI; personal data never in logs. |
| RS-18 | **Detection**: Cloudflare and Supabase logs kept 90 days; alerts on unusual admin sign-ins, bulk reads or exports, spikes in refused calls, and new admin roles; the owner is alerted by email and the back-office home. |
| RS-19 | **Response**: the runbook covers POPIA s22 notice to the Information Regulator and affected parents as soon as reasonably possible, the 24-hour notice to foundations (lawyer review §3.3), key rotation, takedown and the kill switches. A tabletop exercise before go-live. |
| RS-20 | **Before go-live**: an independent penetration test (fixes for high and critical findings), `/.well-known/security.txt`, and a security review of each provider (Cloudflare, Supabase, AI, messaging, payments, VPS). |
| RS-30 | **Passive scan of the running site (DAST):** an OWASP ZAP baseline scan (passive only, never the active attack mode) of the drafts site after each deploy and once a week, from a GitHub Action with the scanner image pinned to its digest. It checks the site as Cloudflare serves it: security headers, cookie flags, information in errors, mixed content. A new high-risk finding fails the run; medium and low are reported in the run summary; accepted findings live in `.zap/rules.tsv`, each with a reason and a date. Never the live site or the back office (Cloudflare Access already refuses it, checked by `check-admin-gate.sh`). The report is kept as a CI artifact for 90 days. |
| RS-31 | **Reporting a security problem:** `/.well-known/security.txt` (RFC 9116) with `Contact` (`security@robotsforall.org.za`), `Policy` (the reporting page), `Preferred-Languages: en`, `Canonical` and an `Expires` date at most a year ahead; a CI check fails when it has less than 30 days left. A reporting page at `/security/` in plain words: how to report, what is in scope (the site, `/db/`, the services), what not to do (no real children's or other people's data, no denial of service, no social engineering, no physical tests), that we reply within 5 working days and say when a fix is out, and that reports go to the owner. **The "no legal action for good-faith reports" clause stays out until the lawyer approves its wording** (lawyer review §3.5); the page goes live without it. Reports land in the owner's mailbox and as a critical alert in the back office (through notify, RS-g3); no reporter's details are kept longer than the case. |

### 3.4 Telemetry and alerts to the administrator (owner, 2026-12-13)

| ID | Requirement |
|---|---|
| RS-21 | **Telemetry into the back office**: a scheduled job (every 5 minutes) pulls platform figures from Cloudflare (requests, errors, Worker CPU and limits, firewall and bot events, bandwidth), Supabase (connections, database size, slow queries, auth events) and our own services (queue lengths, refused calls, AI and message spend). Counts and system figures only, never about a person; this is not user tracking. A read-only API token held only by that job (a secret, CLAUDE.md §7). |
| RS-22 | **One set of watermarks**: the same thresholds drive everything: plan quotas (RS-5), module limits and usage (MOD-27), and the RS-18 security signals. Each has a **warning** (default 80%) and a **critical** level (default 100%, or any security alert), set in the back office within the module's bounds. |
| RS-23 | **Alerts through our own channels**: the back office sends alerts to the administrators through the notify service (in-app inbox, email, WhatsApp, SMS), by severity: warnings to the back-office home and email; critical to WhatsApp or SMS as well. Admin alerts don't count against parent-message caps and use the admins' own verified contact details only. |
| RS-24 | **Safe alerts**: an alert says what and how much (*Supabase connections at 85%*), never personal data, secrets or links that work without signing in; acting on it needs the back office sign-in (Cloudflare Access and passkey). |
| RS-25 | **No alert storms, no silence**: repeats grouped (one alert per issue until it clears, then *cleared*), quiet hours for warnings only, escalation to the second admin if a critical alert isn't acknowledged in 30 minutes. A **heartbeat**: if the telemetry job or the notify service stops, Cloudflare's own notifications email the admins as a backup. |
| RS-27 | **Alert intake, no mailbox in between**: Cloudflare's notifications go to `alerts@robotsforall.co.za`, on a redirect-only domain with no mailboxes whose mail is handled by Cloudflare Email Routing and an **Email Worker** (the main domain's mailboxes stay with Domains.co.za). The Worker accepts only mail that passes DKIM and SPF for Cloudflare's sending domain, reads the alert type and severity from it, and posts it to the back office's alert intake, which records it, groups repeats and sends it on as RS-23. Where the plan offers **webhooks**, Cloudflare posts to the intake directly with a shared secret, and email stays as the backup. |
| RS-28 | **Untrusted content**: alert emails are data: links are never followed, attachments dropped, text length capped; an email that doesn't match a known alert type is still recorded and sent to admins as *unrecognised alert*, never silently dropped. The Worker also forwards a copy to the admins' mailbox, so an intake failure still leaves a trace. |
| RS-29 | **A watcher outside Cloudflare**: a small check on the live sessions VPS (Domains.co.za, ADR-0022) loads the site, `/db/` and the back office's health page every minute; if Cloudflare itself is down, it alerts the admins by SMS through the provider directly, not through our Workers. *(Built RS-g4b2, 2026-12-24: `scripts/watcher/`, `docs/watcher.md`. The back office has no health page, so the watcher loads its home page, with a Cloudflare Access service token when the owner makes one. Until the SMS provider is chosen (RS-g3b2) it texts on WhatsApp through Meta directly, with the same `admin_alert` template.)* |
| RS-26 | **Dashboard**: the back-office home shows the latest figures against their watermarks, open alerts and who acknowledged them, kept 90 days (RS-18). |

### 3.5 Live sessions fall back to a recorded walkthrough: the plan (RS-10, RS-d2b3a, 2026-12-30)

RS-10 says live sessions *fall back to a recorded walkthrough*, but nothing says which recording, who sees it or when. Live sessions (LS-1 to LS-3) and their recordings (LS-REC1 to LS-REC4) are now built, so the pieces exist; the choices below touch children, consent and the coach agreement (FR-30, FR-31, lawyer review §3.17), so they wait for the planning chat and the owner before any code (CLAUDE.md §9.3, §9.9).

**What exists today.** When the live server can't be reached, a learner can't join, and the lesson page still works offline (RS-7); there is no other fallback. Recordings keep only the coach's tracks, the code view and "A learner asked…" (FR-26, FR-32), behind the `live_recording` legal switch (off). The organisation's teachers and coaches replay their own copies on `/live/recordings/` (LS-REC4b1); Robots For All's copies are reused only where a rule allows `reuse` (FR-28 use 3). Learners never open a recording today.

**Proposed shape (for review).**
1. **A walkthrough is a reviewed recording, not any recording.** A content editor marks a finished Robots For All copy (allowed for reuse) as the walkthrough for a lesson, after watching it end to end; the coach agreement already covers reuse (FR-30). Only the audio-and-screen version, the code timeline and "A learner asked…" are offered, never a safeguarding copy.
2. **When it shows.** On a session's join screen, if the live server is down or full (RS-6) at the session's start, or the coach hasn't joined 10 minutes after the start, learners and their teacher see *Watch the walkthrough for this lesson instead*, when the session names a lesson that has one. Nothing changes while the live server works.
3. **Where it plays.** From our own domain (the recordings bucket through `/live/api/replay`, as LS-REC4b1), signed links, low bitrate first, no download button; the lesson page stays open alongside.
4. **Switches.** A new module `live_walkthroughs` (off), on top of `live_recording`; the server checks both.

**Questions for the planning chat.**
- Q1. Is a reviewed Robots For All copy the right source (option A), or may an organisation pick one of its own copies for its own learners (option B), or a separately recorded walkthrough with no learners present, made by a coach for the library (option C, needs no recording of a live session)?
- Q2. May children watch a recording of a coach at all under the parents' session consent (FR-31), or only with the teacher present (on the class screen), or does it wait for the LS-REC5 wording?
- Q3. Is a walkthrough per lesson enough, or per session series or course?
- Q4. Is "coach hasn't joined after 10 minutes" a fallback trigger, or only the live server down or full?

Once answered, the build is **RS-d2b3b** (database marks and checks, the join-screen offer, replay for learners, tests that a safeguarding copy or a recording without `reuse` is never offered, and an offline test).

## 4. Threat notes

Account takeover of a teacher or admin (RS-13, RS-18); a poisoned dependency or Action (RS-14); a bad change merged by the AI builder (RS-15); bulk scraping of children's data (RS-16 to RS-18); ransomware or deletion of the database (RS-8, RS-9, RS-11); a fake or leaked alert (RS-24); alerts failing silently (RS-25); DDoS on exam or competition days (RS-4, RS-16).

**Admins' sign-in countries (RS-18, RS-b2b):** to see a back-office sign-in from a new country, the back office keeps, per back-office person, the two-letter countries Cloudflare gave their sign-ins after MFA and when each was last seen (no address, no city); a country not seen for a year is forgotten. Legal basis: legitimate interest in keeping the back office, which reaches children's data, safe. A new country is written to the audit log (who and which country, for the owner) and counted without who. An attacker who signs in through the back office can't skip it; one who reaches Supabase directly with a stolen session isn't seen by it, which the other signals (bulk reads, new roles) cover.

**Owners' phones for critical alerts (RS-23, RS-g3b1).** Kept: each owner's own phone number, entered by them on Capacity, whether it is verified, and a pending six-digit code (in clear only until the notify service has sent it, then its hash only; 15 minutes, five tries, a new code at most once a minute). Legal basis: the owner's consent, given by entering their own number for this one purpose. It is used for nothing else, shown on the page with all but its last three digits hidden, written to the audit log the same way, removed when they remove it, when their account is deleted, or within five minutes of their no longer being an owner, and an unverified number is removed after a day. Threats: someone entering another person's number (the code must come back from that phone, and only a signed-in owner with MFA can enter one); a leaked or forged text (it says the figure and how much, carries no link and acting needs the back office sign-in, RS-24); WhatsApp being down (email stays the record, RS-g3a). Since RS-g3b2 the owner also chooses WhatsApp or SMS for the number (kept with it, removed with it); by SMS the number goes to BulkSMS, our SMS operator (ADR-0021), for that message only.

**The outside watcher (RS-29, RS-g4b2).** It reads only our public pages and the signed-out `/db/` answer, and keeps no visitor data. To text the owners when Cloudflare is down it needs their numbers without our database, so a second copy of each owner's own number sits in the watcher's settings file on the VPS (readable by root only, written by the owner, used for nothing else); the owner removes a number there when that person stops being an owner or removes it on Capacity (`docs/watcher.md` §4). Legal basis: the same consent as on Capacity. The run logs only check names, statuses and how many texts went, never a number. Threats: the VPS taken over (it holds the WhatsApp token and the numbers, not a database key or the Access token's rights beyond the back office's sign-in page, which still needs a person's sign-in and MFA); a flapping site flooding the owners (three failed minutes before a text, reminders hourly, at most eight texts a day); the watcher itself dying (Cloudflare's own notifications and our heartbeat stay the other way round).

## 5. Acceptance criteria

1. The load test meets §2 or records the breaking point and the fix.
2. A restore drill brings back yesterday's data within 4 hours, losing at most 1 hour.
3. With the helper, notify or rooms service switched off, a lesson, the editor and recording still work.
4. A PR touching a migration can't merge without the owner's review.
5. An admin sign-in from a new country raises an alert.
6. The penetration test's high and critical findings are fixed before go-live.

## 6. Work plan (queued in `docs/next.md`, before go-live)

- **RS-a** branch protection, CODEOWNERS, pinned Actions, scanning (RS-14, RS-15).
- **RS-b** row-level rule tests, logs and alerts (RS-17, RS-18).
- **RS-c** backups, restore drill, break-glass, domain lock (RS-8, RS-9, RS-11; owner actions for the accounts).
- **RS-d** queues, capacity view, fallbacks, offline tests per service (RS-3 to RS-7, RS-10).
- **RS-e** status page and runbook (RS-12, RS-19).
- **RS-g** telemetry pull, email and webhook intake, outside watcher (RS-27 to RS-29),, one set of watermarks, alerts through notify, heartbeat and dashboard (RS-21 to RS-26).
- **RS-f** load test and Supabase plan (RS-1, RS-2, RS-6).
- **RS-h** the ZAP baseline scan of the drafts site (RS-30), then `security.txt` and the reporting page (RS-31).
- ⏸ Owner: tabletop exercise, penetration test and provider reviews (RS-19, RS-20); the `security@` mailbox; the lawyer on the safe-harbour clause.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.28 | 2026-12-31 | AP-a3b3 (ADR-0032; access and profile): Capacity's new figure `cloudflare.function_calls`, the account's Workers and Pages Function calls since midnight UTC against the free plan's 100,000 a day (migration 0576), warned at 80% and critical at 100% like every quota. |
| 0.27 | 2026-12-30 | RS-g3b2 built: critical alerts by SMS through BulkSMS (owner, 2026-12-30) for owners without WhatsApp: on Capacity an owner chooses WhatsApp or SMS for their phone, and the code and alerts go that way (migration 0574, public); the outside watcher texts `WATCH_SMS_PHONES` by SMS too |
| 0.26 | 2026-12-30 | RS-d2b3a: §3.5, the plan for the recorded walkthrough when a live session can't run (RS-10): a reviewed Robots For All copy per lesson offered on the join screen, behind a new `live_walkthroughs` module; four questions for the planning chat before RS-d2b3b |
| 0.25 | 2026-12-27 | RS-27: alerts come in on `robotsforall.co.za` (EMAIL-ROUTE, owner 2026-12-27) instead of a subdomain of the main domain |
| 0.24 | 2026-12-24 | RS-d2b1 built: live sessions sized to the server (RS-6): the live server's tested capacity is the quota of `services.live_learners` on Capacity, and a session that would book more learners at once is refused when scheduled (*The live server is full at that time*); nothing refused until the quota is set (migration 0417, public) |
| 0.23 | 2026-12-24 | RS-g4b2 built: the outside watcher (`scripts/watcher/`, a systemd timer on the VPS) loads the site, `/db/` and the back office every minute and texts the owners on WhatsApp through Meta directly after three failed minutes, hourly while down, and when back (at most eight a day); SMS once RS-g3b2's provider is chosen; threat notes in §4 |
| 0.22 | 2026-12-23 | RS-g3b split; RS-g3b1 built: critical alerts on WhatsApp to owners' own verified phones (migration 0401: the number checked with a code, texted once on opening and to the second contacts after 30 minutes unacknowledged, warnings and cleared notices email only), set on Capacity; legal basis and threats in §4; nothing sent until Meta approves the `admin_alert` and `admin_code` templates (`docs/deploy.md` §11 step 4b). SMS is RS-g3b2, waiting for the SMS provider (ADR-0021) |
| 0.21 | 2026-12-23 | RS-b2b built: a back-office sign-in from a new country (after MFA, Cloudflare's two-letter code) is audited as `auth.new_country` and counted as `security.admin_new_country`, a critical alert; the first country is the baseline, a country unseen for a year forgotten (migration 0396, §4 notes). Spikes in refused calls come from Cloudflare's firewall events (RS-g2b) once the owner sets a watermark on Capacity; `services.refused_calls` (module limits) still has no source; logs kept 90 days stay an owner plan setting (`docs/runbook.md` §8) |
| 0.20 | 2026-12-23 | RS-g4b split; RS-g4b1 built: Cloudflare's alert webhooks posted to `/notify/alerts/webhook` with the shared secret in `cf-webhook-auth` (compared whole), off (not found) until the owner sets `ALERT_WEBHOOK_SECRET`; at most 64 KB, only the alert type and name kept as a cleaned subject, recorded with `intake_alert` like the emails (sender `cloudflare-webhook`, unrecognised kept), a failed record answered 503 so Cloudflare tries again; email stays the backup (`docs/deploy.md` §11 step 6). The outside watcher is RS-g4b2 |
| 0.19 | 2026-12-18 | RS-h1 built: `.github/workflows/zap.yml`, the ZAP baseline scan (passive only, image pinned to its digest) of the drafts site after each deploy of `main` and weekly; `scripts/zap-check.mjs` fails on a high-risk finding not accepted in `.zap/rules.tsv` (each with a reason and a date); report kept 90 days; an Access service token lets it in once Access protects the drafts site (`docs/deploy.md` §5 step 8b) |
| 0.18 | 2026-12-18 | RS-h2 built: `/.well-known/security.txt` with an expiry test (fails with fewer than 30 days left or more than 366 ahead), the `/security/` page (no safe-harbour clause until the lawyer approves), a footer link; mail forwarded to `security@` on the alerts subdomain becomes a critical alert with nothing of the report kept (`docs/deploy.md` §11 step 8) |
| 0.17 | 2026-12-16 | RS-g2b built: the notify run reads Cloudflare's figures (requests, bandwidth, firewall events, Worker errors and CPU time) with a read-only token every five minutes and records the `telemetry` heartbeat; skipped until the owner sets the token (`docs/deploy.md` §11 step 7) |
| 0.16 | 2026-12-16 | RS-g2a built: the services' own figures (queue, AI spend, message spend) and Supabase Auth's sign-ins from the database, every five minutes with no tokens (migration 0260); the Cloudflare pull (RS-g2b) follows |
| 0.15 | 2026-12-16 | RS-30 (owner, planning chat): an OWASP ZAP baseline scan of the drafts site, passive only, after each deploy and weekly; RS-31: `security.txt` and a reporting page, the safe-harbour clause waiting for the lawyer; RS-h queued |
| 0.14 | 2026-12-14 | RS-g4a built: Cloudflare's alert emails received by the notify Worker's email handler (DKIM and SPF checked, subject only, unrecognised kept), recorded as telemetry alerts (migration 0199) and copied to the owners' mailbox; webhooks and the outside watcher are RS-g4b |
| 0.13 | 2026-12-14 | RS-b2a built: the database's security signals (new back-office roles, more than 10 exports or name views by one person in an hour) recorded every five minutes from notify, each a critical alert (migration 0198); the rest of RS-b2 is RS-b2b |
| 0.12 | 2026-12-14 | RS-d2a built: capped email batches that stop on an outage; `docs/batch-work.md` lists every batch job and fallback; RS-d2b keeps a second AI provider and the live sessions fallbacks |
| 0.11 | 2026-12-14 | RS-g3a built: alert emails to owners through notify (migration 0197: contacts, quiet hours, 30-minute escalation, cleared notices, job heartbeats), shown on Capacity; WhatsApp or SMS for critical alerts is RS-g3b |
| 0.10 | 2026-12-13 | RS-a1 built: Actions pinned to commit SHAs, CODEOWNERS for the RS-15 paths without a catch-all, `scripts/supply-chain.test.ts`, `docs/github-settings.md`; the ruleset (RS-a2) is the owner's |
| 0.9 | 2026-12-13 | RS-f1 built: the load test runner and scenarios (`npm run load-test`, `scripts/load/`, `docs/load-tests.md`); the runs on staging (RS-f2) are the owner's |
| 0.8 | 2026-12-13 | RS-g1 built: telemetry tables, grouped alerts and one set of watermarks (migration 0196), the back-office Capacity view and open alerts on the home page; the job (RS-g2), sending (RS-g3) and intake and watcher (RS-g4) follow |
| 0.7 | 2026-12-13 | RS-d1 built: one service down at a time, tested end to end (RS-7, acceptance 3) |
| 0.6 | 2026-12-13 | RS-c1 built: nightly encrypted copy (`.github/workflows/backup.yml`, `scripts/backup/`), restore drill script, `docs/backups.md`; owner's part RS-c2 ⏸ |
| 0.5 | 2026-12-13 | RS-e built: `content/site/status.json`, `/status/` and the back office's Status page (RS-12); `docs/runbook.md` (RS-19), the tabletop exercise still ⏸ |
| 0.4 | 2026-12-13 | RS-b1 built: the data rules checked across every table and function (`packages/db/src/data-rules.test.ts`) and no log lines outside a reviewed list (`scripts/no-personal-logs.test.ts`); RS-b2 (logs kept, alerts) follows RS-g |
| 0.3 | 2026-12-13 | RS-27 to RS-29: Cloudflare alert emails processed by an Email Worker into the back office (webhooks where offered), untrusted-content rules, a watcher outside Cloudflare |
| 0.2 | 2026-12-13 | §3.4 telemetry from Cloudflare and Supabase into the back office, one set of watermarks, alerts to admins through notify (RS-21 to RS-26) |
| 0.1 | 2026-12-13 | First draft from the planning chat (owner, 2026-12-13) |
