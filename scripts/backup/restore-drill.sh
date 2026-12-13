#!/usr/bin/env bash
# The restore drill (resilience and security RS-9; docs/backups.md §4). Run on the owner's
# computer, never on the platform: it needs the age private key. Restores one night's copy into a
# SCRATCH database, checks it against the manifest and prints a line for docs/restore-drills.md.
#
#   RESTORE_FROM       the folder holding one night's files (manifest.json, db.dump.age, …)
#   AGE_IDENTITY       the age private key file
#   RESTORE_DB_URL     the scratch database (it is emptied of the backed-up schemas first)
#   RESTORE_CONFIRM    must be "scratch": a guard against restoring over a live database
#   BACKUP_DB_URL      if set, must differ from RESTORE_DB_URL
set -euo pipefail

: "${RESTORE_FROM:?RESTORE_FROM is not set}"
: "${AGE_IDENTITY:?AGE_IDENTITY is not set}"
: "${RESTORE_DB_URL:?RESTORE_DB_URL is not set}"
if [ "${RESTORE_CONFIRM:-}" != "scratch" ]; then
  echo "Refusing: set RESTORE_CONFIRM=scratch to confirm RESTORE_DB_URL is a scratch database." >&2
  exit 3
fi
if [ -n "${BACKUP_DB_URL:-}" ] && [ "$BACKUP_DB_URL" = "$RESTORE_DB_URL" ]; then
  echo "Refusing: RESTORE_DB_URL is the live database." >&2
  exit 3
fi

started=$(date -u +%s)
manifest="$RESTORE_FROM/manifest.json"
taken=$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).taken)" "$manifest")

# 1. Every file is the one the backup wrote.
node -e "
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = process.argv[1];
const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
for (const [f, { sha256 }] of Object.entries(m.files)) {
  const got = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex');
  if (got !== sha256) { console.error('Checksum differs: ' + f); process.exit(4); }
}" "$RESTORE_FROM"

# 2. Restore the database.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
age -d -i "$AGE_IDENTITY" -o "$work/db.dump" "$RESTORE_FROM/db.dump.age"
pg_restore --dbname="$RESTORE_DB_URL" --clean --if-exists --no-owner --no-privileges \
  --exit-on-error "$work/db.dump"
rm -f "$work/db.dump"

# 3. Buckets: decrypt and list only (the owner copies them to a scratch bucket if needed).
for f in "$RESTORE_FROM"/bucket-*.tar.age; do
  [ -e "$f" ] || continue
  age -d -i "$AGE_IDENTITY" "$f" | tar -tf - | wc -l | xargs printf "%s: %s files\n" "$(basename "$f")"
done

# 4. Compare row counts with the manifest.
psql "$RESTORE_DB_URL" --no-psqlrc -At -F $'\t' -v ON_ERROR_STOP=1 -c "
  select table_schema || '.' || table_name,
         (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I',
           table_schema, table_name), false, true, '')))[1]::text
  from information_schema.tables
  where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')
  order by 1" >"$work/counts.tsv"
node -e "
const fs = require('fs');
const m = JSON.parse(fs.readFileSync(process.argv[1], 'utf8'));
const got = Object.fromEntries(fs.readFileSync(process.argv[2], 'utf8').trim().split('\n')
  .filter(Boolean).map((l) => { const [t, n] = l.split('\t'); return [t, Number(n)]; }));
let missing = 0, differ = 0;
for (const [t, n] of Object.entries(m.rows)) {
  if (!(t in got)) { console.error('Missing table: ' + t); missing++; }
  else if (got[t] !== n) { console.log('Rows differ: ' + t + ' ' + n + ' → ' + got[t]); differ++; }
}
console.log('Tables: ' + Object.keys(m.rows).length + ', missing ' + missing + ', counts differ ' + differ);
if (missing) process.exit(5);" "$manifest" "$work/counts.tsv"

finished=$(date -u +%s)
# The stamp is 2027-01-06T0113Z: make it 2027-01-06 01:13 UTC for date.
taken_s=$(date -u -d "$(echo "$taken" | sed -E 's/T([0-9]{2})([0-9]{2})Z$/ \1:\2 UTC/')" +%s)
minutes=$(((finished - started + 59) / 60))
age_h=$(((started - taken_s) / 3600))
echo
echo "Line for docs/restore-drills.md:"
echo "| $(date -u +%Y-%m-%d) | $taken | ${minutes} min | ${age_h} h old when restored | passed | |"
