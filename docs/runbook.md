# Incident runbook

> **Version:** 0.5 (draft) · **Date:** 2026-12-23 · Spec: `docs/specs/resilience-security.md` RS-12, RS-19
> A tabletop exercise runs through this before go-live (owner, ⏸ in `docs/next.md`). Change it after every incident and every exercise.

What to do when something goes wrong: a service is down, data may have leaked, a key is out, or unsafe content is live. It names the switches and steps that exist in the code today. It does **not** hold legal wording: what the law asks and the words of any notice live in `docs/legal/lawyer-review.md`, written with the lawyer.

---

## 1. Roles

| Role | Who | Does |
|---|---|---|
| **Incident lead** | The owner, or the person the owner names for this incident | Decides the severity, the switches and the notices; keeps the log (§7) |
| **Fixer** | Whoever can change the code or the provider settings | Stops the harm, then fixes the cause |
| **Information Officer** (POPIA) | Named in the back office privacy page (`PRIVACY_NOTICE_EMAIL`) | Decides with the lawyer whether §5 applies and sends those notices |
| **Foundation contact** | The foundation's DPO, from Configuration → Foundations | Receives the foundation notice (§5.2) |

One person can hold several roles. Nobody works alone on a suspected leak of children's data: the lead tells the Information Officer at once.

## 2. Severity

| Level | Means | Examples | First step within |
|---|---|---|---|
| **S1** | Children's data may be exposed or changed, a key that reaches personal data is out, or unsafe content is in front of children | A row rule lets one school read another's learners; the JWT secret or service key is in a log or a commit; a community project with a child's face or name is public | 1 hour |
| **S2** | A service people rely on is down or wrong, no personal data involved | Sign-in fails; the helper answers badly; competition scores are wrong | 4 hours |
| **S3** | Something small is broken or slow | One page renders badly; a provider is slow | Next working day |

Lessons, templates and the code editor keep working offline from the phone's saved copy whatever else is down, so say that on the status page (§3).

## 3. First steps (every incident)

1. **Start the log** (§7): time, who noticed, what they saw.
2. **Stop the harm** with a switch (§4): switching off is always allowed and never needs the lawyer.
3. **Say it on the status page.** Back office → **Status page**: set each part's state and a short note (what is not working, what still works, when to look again). Never name people, schools or classes. Saving opens a pull request; merge it once CI passes and the site deploys `/status/`. The announcement banner (Back office → **Site**) works the same way when every page should show it.
4. **Keep evidence.** Don't delete logs or rows that show what happened. Copy what you need (Cloudflare Worker logs, Supabase logs, the audit log in Back office → Reports) before a provider's retention removes them.
5. **Decide the severity** (§2) and whether §5 applies. If unsure whether personal data was reached, treat it as S1 until shown otherwise.
6. **Fix the cause** in a pull request with a test that would have caught it. CI runs as usual; an S1 fix may be merged as soon as the required checks are green.
7. **Close**: status page back to Working, banner off, the log finished, this runbook updated.

## 4. Kill switches

All are in the back office; each change is in the audit log. Switching back on follows the normal rules (a legal switch needs the lawyer's sign-off recorded).

| What to stop | Where | Effect |
|---|---|---|
| A whole module (any feature), for everyone at once | **Modules** → *Emergency stop* (`emergency_stop_module`, migration 0192) | The server refuses the module everywhere, whatever the grants; the site hides it |
| A part of the public site | **Site** → *Parts of the public site* | Pages hide after the pull request merges (slower: use with an emergency stop) |
| Anything waiting for the lawyer | **Legal switches** (`community_projects_children`, `formal_retention`, `foundations`, `guest_teams`, `kit_store`, `moderator_links`, `named_records`, `newsletter_subscriptions`, `remote_build_gallery`) | The server refuses the feature |
| The AI helper, or children's use of it | **AI helper** → *The helper is on* / children (`helper_settings`) | The helper Worker answers "not available"; the page falls back to the lesson |
| Automatic publishing of community projects | **Community projects** → *Auto-publish* off (`library_auto_publish`) | New shares wait for a person |
| A kind of competition, an organiser or an organisation | **Competition switches** | New entries and events refuse; the server checks |
| Photos without face blur | **Photo face blur** | Faces blurred again on every new photo |
| Parent message channels | **Communications** (each channel on or off, with caps) | That channel stops sending |
| The kit store | **Shop** settings and the `kit_store` legal switch | No new orders or quotes |
| A whole Worker (last resort) | Cloudflare → Workers & Pages → the Worker → *Deployments*: roll back, or remove its route | The service is gone from its path; the site keeps working offline |
| The public site (last resort) | Cloudflare → Pages → `robot-for-all` → *Deployments* → an earlier one → *Rollback* | The earlier build is live within a minute |

## 5. Personal data incidents

### 5.1 POPIA section 22 notice

If personal information may have been reached or taken by someone not allowed to, POPIA s22 asks for notice to the **Information Regulator** and to the **people affected** (for children, their parents or guardians) as soon as reasonably possible after it is found. The Information Officer and the lawyer decide whether it applies, who is told and the wording; the wording and process are rows in `docs/legal/lawyer-review.md` (to be written there with the lawyer). The build does not send these notices automatically. Write down here only what was done and when (§7).

What the build gives to help:
- Who was reached: the row rules mean a leak usually stays within one organisation. The audit log and the data-rule tests (`packages/db/src/data-rules.test.ts`) help show which tables and organisations.
- How to reach parents: the in-app inbox and the parent channels (§4), once the wording is agreed.

### 5.2 Foundations: the 24-hour notice

The foundation licence outline (`docs/legal/lawyer-review.md` §3.3, point 8) plans breach notice to a foundation "as soon as reasonably possible, and within 24 hours of confirming". Until the licence is signed, treat it as the rule: once a breach touching a foundation's members or lessons is **confirmed**, the lead tells that foundation's DPO within 24 hours, with what is known so far. The words come from the lawyer review, not from here.

## 6. Keys and content

### 6.1 Key rotation

Each Worker is the only holder of its keys (`docs/deploy.md` §5–§15). To rotate: make the new key at the provider, `npx wrangler secret put NAME` from that Worker's folder, check the Worker works, then revoke the old key at the provider.

| Key | Held by | Notes |
|---|---|---|
| `SUPABASE_JWT_SECRET` | `apps/signin` | Rolling it in Supabase also changes the anon and service keys: update every Worker and the Pages project (`docs/deploy.md` §8). Every learner signs in again |
| `SUPABASE_SERVICE_KEY` | `apps/cert`, `apps/signin` and the other Workers that list it in `docs/deploy.md` | Update each Worker that has it |
| `NAME_KEYS` | `apps/cert` | Add the new key beside the old; the daily job locks names again with it (`docs/deploy.md` §7) |
| `ANTHROPIC_API_KEY` | `apps/helper` | Switch the helper off (§4) while it changes |
| `JUDGE_KEY`, `LINK_KEY`, `ROOM_KEY` | The services named in `docs/deploy.md` | Service-to-service; rotate both ends together |
| `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET` | `apps/notify` | Switch the channel off (§4) while it changes |
| Payment provider keys | `apps/shop` | Stop the store (§4) while they change |
| `GITHUB_APP_PRIVATE_KEY` | `apps/admin` | Make a new key on the GitHub App, put it, delete the old one on GitHub |
| `CLOUDFLARE_*_API_TOKEN` | GitHub Actions secrets | Roll in Cloudflare, update in GitHub → Settings → Secrets |

A key found in a commit is out, even if the commit is removed: rotate it.

### 6.2 Takedown

| What | Where | Function |
|---|---|---|
| A live lesson, template, world, season, topic, map or language | **Withdrawn** (pull request to `content/site/withdrawn.json`) | Gone from the site after merge |
| A foundation's own lesson | **Foundation lessons** → *Take down* | `take_down_foundation_lesson`: at once, members can no longer open it |
| A community project | **Community projects** → *Hide* / *Withdraw* | `library_moderator_hide`, `library_withdraw` |
| A project from a top makers board | **Community projects** | `library_board_hide` |
| A newsletter issue | **Communications → Newsletter** → the issue → *Withdraw* | `newsletter_issue_withdraw` |
| A helper Common question | Hidden after three 👎, or by switching the helper off | |

## 7. The log

Keep one file per incident in the owner's private records (not in this repository): times, what was seen, what was switched, who was told and when, what fixed it, what to change. Personal data stays out of it unless the Information Officer needs it there.

## 8. Before go-live

- ⏸ Tabletop exercise with the owner, the Information Officer and a fixer: one S1 data leak and one S2 outage, timed against this runbook (RS-19).
- The lawyer review rows for the s22 notice and the foundation notice are written and signed (§5).
- Every Worker's keys are recorded with their provider and owner (§6.1).
- Cloudflare's and Supabase's logs are kept 90 days (each plan's log retention setting; RS-18).
- On **Capacity**, set a watermark on *Firewall and bot events in the last hour* (`cloudflare.firewall_events`) from a normal week's figures, so a spike in refused calls alerts (RS-18, RS-b2b). Back-office sign-ins from a new country already alert (critical) with no setting. Failed learner sign-in tries (`security.learner_sign_in_failures`) warn at 100 in an hour and are critical at 300; after a normal school week, tune them on **Capacity** (AP-c3b).
- The outside watcher runs on the live sessions VPS and has texted once in a test (`docs/watcher.md` §3; RS-29), so an outage of Cloudflare itself reaches the owners.
- Capacity alerts reach the owners: the email provider is set up in notify, each owner is a first or second contact on **Capacity**, and both scheduled jobs show a recent run there (RS-g3a). As a backup to our own heartbeat, switch on Cloudflare's notifications for Worker errors and failed scheduled runs (Cloudflare → Notifications), sent to `alerts@alerts.robotsforall.org.za` (the alert intake, which copies each to the owners' mailbox; `docs/deploy.md` §11 step 6).

## History

| Version | Date | Change |
|---|---|---|
| 0.6 | 2026-12-24 | Before go-live: the outside watcher set up and tested (RS-g4b2) |
| 0.5 | 2026-12-23 | Before go-live: a watermark on firewall events for spikes in refused calls; new-country sign-ins alert (RS-b2b) |
| 0.4 | 2026-12-14 | Cloudflare notifications go to the alert intake (RS-g4a) |
| 0.3 | 2026-12-14 | Before go-live: logs kept 90 days (RS-b2a) |
| 0.2 | 2026-12-14 | Before go-live: capacity alerts reach the owners, Cloudflare notifications as a backup (RS-g3a) |
| 0.1 | 2026-12-13 | First draft (RS-e): roles, severity, first steps, kill switches, notices, key rotation, takedown |
