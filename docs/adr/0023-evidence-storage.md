# ADR-0023: Evidence storage on our own domain

- **Status:** Accepted (follows the submissions spec §7 and §9, approved 2026-11-30)
- **Date:** 2026-12-05
- **Decider:** Rashid Ishmail (spec); Claude Code (how)

## Context
The submission kit (`docs/specs/submissions.md`) keeps learners' programs and photos of their builds,
later short videos. CLAUDE.md §2: low data and zero-rating (everything from our own domain), offline,
POPIA (children's work, minimum data, deletion), free at the core (storage must stay cheap). §7: secrets
only in Workers, least privilege, row-level security.

## Options considered
| Option | Cost | Domain | Notes |
|---|---|---|---|
| A. **Cloudflare R2 behind our own Worker on `/files/`** | Free to 10 GB and 1M writes a month; then ~US$0.015/GB-month; no download fees | Ours | Same platform as Pages and our Workers; private bucket |
| B. Supabase Storage | 1 GB free, then paid plan | Supabase's domain (or a proxy) | Would need proxying through `/db/` for zero-rating; downloads are charged |
| C. Files in Postgres | Database space is the scarcest free resource | Ours via `/db/` | Bloats backups; no streaming |

## Decision
**A.** A private R2 bucket (`robots-for-all-evidence`) with one Worker, `apps/files` on
`robotsforall.org.za/files/*`, as its only holder (the bucket has no public access and no custom domain).

## How
- **Who may do what is the database's decision.** The Worker asks Supabase with the caller's own session:
  `begin_upload` (the learner's submission, not locked, files still expected, within the 50 MB quota)
  gives a five-minute ticket; `files_i_may_see` lists which files the caller may see (the learner, their
  parent, staff who see one of the learners; hidden files never). The Worker writes with the service key
  only to record a stored file (`finish_upload`) and to clean up.
- **Each file is checked before it is stored:** at most 200 KB; its kind from its first bytes (WebP or
  JPEG for photos, JSON for programs), never its name; photos carrying EXIF or XMP (where location lives)
  are refused, because the phone removes them. The key is `sub/<submission>/<ticket>`: nothing in it
  identifies a learner.
- **Downloads use signed links:** HMAC-SHA-256 with `LINK_KEY` over the key and an expiry 10 minutes ahead.
  Served with `cache-control: private`, `content-security-policy: sandbox`, `nosniff` and a same-origin
  resource policy, so a file can't run as a page or be embedded elsewhere.
- **Deletion:** when a learner is deleted (on request or by the M5 dormancy rules) their own submissions
  are deleted and their files queued; the Worker empties the queue every hour. Locked formal evidence
  (assessment) follows the assessment retention instead.
- **Rate limit:** 60 requests a minute per address (a class on one school connection).

## Consequences
- Easier: zero-rating friendly, no download charges, the bucket is never reachable except through checks
  we wrote and test.
- Harder: thumbnails are not made on the server (Workers have no image library on the free plan); photos are
  already about 150 KB, so lists show them as they are and lazy-load. Revisit with Cloudflare Images if
  lists get slow.
- Watch: R2 usage on the dashboard; the free tier's 10 GB is about 60,000 photos. The owner creates the
  bucket and secrets (`docs/deploy.md` §12).
