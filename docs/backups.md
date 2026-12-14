# Backups and the restore drill

> **Version:** 0.1 (draft) · **Date:** 2026-12-13 · Spec: `docs/specs/resilience-security.md` RS-8, RS-9, RS-11
> Targets (spec §2): get back within **4 hours** (RTO), lose at most **1 hour** of data (RPO), a drill **every quarter**.

## 1. Two lines of defence

| Line | What | Covers | Who sets it up |
|---|---|---|---|
| 1 | **Supabase point-in-time recovery** (PITR) | Any minute in the last days, inside Supabase: this is what meets the 1-hour RPO | Owner: a paid Supabase add-on (Project → Settings → Add-ons), a money decision |
| 2 | **Nightly encrypted copy** (`.github/workflows/backup.yml`, `scripts/backup/backup.sh`) | Loss of the Supabase project or account, ransomware, a mistaken delete that PITR also replays. At most a day of data lost | Owner, once (§2); then automatic |

The nightly copy holds the database schemas `public` and `auth` (accounts and everything they own) and, when listed, the storage buckets: `robots-for-all-evidence` (handed-in work) and `robots-for-all-foundation-pictures` (foundation lesson pictures). Our own lessons, templates and settings live in Git and need no copy.

How it stays safe:
- **Encrypted before it leaves the runner**, with [age](https://age-encryption.org) to the owner's public keys. The private keys are kept off the platform (a password manager and a printed copy in a safe), so a leaked platform key can't read a backup.
- **A separate account** for the backup bucket (for example its own Cloudflare account with R2, or another S3-compatible store), with **object lock** (each copy can't be deleted or changed for the retention period) and keys that can **write but not delete or list**.
- **Read-only database role** for the dump. It can't change anything.
- Nothing personal in the job's output: file names, sizes and row counts only.

## 2. Setting it up (owner, once)

1. **Keys.** On your own computer: `age-keygen -o rfa-backup-1.txt`. The line `# public key: age1…` is the public key. Make a second pair for a second owner-level person (RS-11). Keep both private key files offline (password manager plus a printed copy). Never put a private key in GitHub, Cloudflare or Supabase.
2. **The separate account and bucket.** Create the bucket with object lock on and a retention of 35 days (see the legal question in `docs/next.md`), then make an access key that can only *write objects* to it. Turn on its lifecycle rule to delete copies older than the retention.
3. **The read-only database role.** In Supabase's SQL editor:
   ```sql
   create role backup_reader login password '<long random>' bypassrls;
   grant usage on schema public, auth to backup_reader;
   grant select on all tables in schema public, auth to backup_reader;
   alter default privileges in schema public grant select on tables to backup_reader;
   ```
   Its connection string (the *session* pooler, port 5432) is `BACKUP_DB_URL`.
   Supabase's own roles own the `auth` tables, so a line may be refused there. The first run (step 6) and the first drill show whether the copy is complete; if a line is refused, note it in `docs/next.md` for Claude Code rather than using the `postgres` login instead.
4. **Bucket read keys** (only if the buckets are copied): an R2 API token with *Object Read* on the two buckets, in the platform's Cloudflare account.
5. **GitHub**: repository → Settings → Environments → **New environment** `backup` (limit it to the `main` branch). Add:

   | Kind | Name | Value |
   |---|---|---|
   | Secret | `BACKUP_DB_URL` | step 3 |
   | Secret | `BACKUP_S3_KEY_ID`, `BACKUP_S3_SECRET` | step 2 (write-only) |
   | Variable | `BACKUP_AGE_RECIPIENTS` | both public keys, separated by a space |
   | Variable | `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT` | step 2 |
   | Variable | `BACKUP_PG_VERSION` | Supabase's Postgres major version (Settings → Infrastructure), e.g. `17` |
   | Variable (optional) | `BACKUP_BUCKETS` | `robots-for-all-evidence robots-for-all-foundation-pictures` |
   | Secret / variable (optional) | `SOURCE_S3_KEY_ID`, `SOURCE_S3_SECRET` / `SOURCE_S3_ENDPOINT` | step 4 |

6. Run it once: Actions → **Backup** → *Run workflow*. Then check that the bucket has a folder named by the time with `db.dump.age` and `manifest.json`.

Until the secrets exist the workflow only leaves a notice.

## 3. Restoring for real

1. Follow the runbook (`docs/runbook.md` §3): status page, then decide.
2. **Within the PITR window:** Supabase → Database → Backups → *Point in time*. Pick the minute before the damage. This replaces the project's data.
3. **Without PITR, or the project is gone:** make a new Supabase project, run the migrations (`packages/db/migrations`), then the drill script (§4) against it with the newest night's files. Point the Workers and the Pages project at the new project (`docs/deploy.md` §6–§15).
4. Afterwards, run `npm run go-live-check`, open a lesson, sign in as a test learner, and log what was lost.

## 4. The restore drill (every quarter)

On your own computer (it needs the private key), with `psql`, `pg_restore` (same major version as Supabase), `age`, Node and the AWS CLI:

```bash
aws s3 cp "s3://$BACKUP_S3_BUCKET/<night>/" ./night --recursive --endpoint-url "$BACKUP_S3_ENDPOINT"
```

```bash
RESTORE_FROM=./night AGE_IDENTITY=~/rfa-backup-1.txt RESTORE_DB_URL='<scratch project connection string>' RESTORE_CONFIRM=scratch bash scripts/backup/restore-drill.sh
```

The script checks every file's checksum, decrypts the dump, restores it into the scratch database (emptying the backed-up schemas there first), lists the files in each bucket copy, compares the row counts with the manifest, and prints a line to add to `docs/restore-drills.md`. It refuses unless `RESTORE_CONFIRM=scratch`, and refuses when `RESTORE_DB_URL` equals `BACKUP_DB_URL`. Delete the scratch project and the downloaded files afterwards.

Time the whole drill from the download, not only the script: the RTO is 4 hours from the decision to restore.

## 5. Not built here (owner, RS-11)

- A **second owner-level admin** in the back office, Supabase, Cloudflare, GitHub and the domain registrar.
- **Sealed break-glass accounts** (Cloudflare, Supabase, GitHub, Domains.co.za) with hardware keys, kept in a safe.
- **Domain lock** and **auto-renewal** for `robotsforall.org.za`, `.co.za` and `.africa`.

## History

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-13 | First draft (RS-c1): nightly encrypted copy, restore drill script, owner setup |
