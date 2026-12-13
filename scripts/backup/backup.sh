#!/usr/bin/env bash
# Nightly encrypted copy (resilience and security RS-8; docs/backups.md). Run by
# .github/workflows/backup.yml, or by hand. Dumps the database and copies the storage buckets,
# encrypts every file to the owner's age public keys (the private key is never on the platform),
# and uploads them to a bucket in a separate account whose keys can write but not delete.
#
# Needs:
#   BACKUP_DB_URL          read-only connection string (a role that can only read)
#   BACKUP_AGE_RECIPIENTS  one or more age public keys, separated by spaces
# Where to put the files, one of:
#   BACKUP_DIR             a local folder (tests, or a copy by hand)
#   BACKUP_S3_BUCKET, BACKUP_S3_ENDPOINT, BACKUP_S3_KEY_ID, BACKUP_S3_SECRET   (write-only keys)
# Optional:
#   BACKUP_SCHEMAS         schemas to dump (default: public auth)
#   BACKUP_BUCKETS         storage buckets to copy, separated by spaces, with
#   SOURCE_S3_ENDPOINT, SOURCE_S3_KEY_ID, SOURCE_S3_SECRET   (read-only keys for those buckets)
# Prints nothing personal: names of files, sizes and table row counts only.
set -euo pipefail

: "${BACKUP_DB_URL:?BACKUP_DB_URL is not set}"
: "${BACKUP_AGE_RECIPIENTS:?BACKUP_AGE_RECIPIENTS is not set}"
if [ -z "${BACKUP_DIR:-}" ] && [ -z "${BACKUP_S3_BUCKET:-}" ]; then
  echo "Set BACKUP_DIR or BACKUP_S3_BUCKET." >&2
  exit 2
fi

stamp=$(date -u +%Y-%m-%dT%H%MZ)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
out="$work/$stamp"
mkdir -p "$out"

recipients=()
for r in $BACKUP_AGE_RECIPIENTS; do recipients+=(-r "$r"); done
schemas=()
for s in ${BACKUP_SCHEMAS:-public auth}; do schemas+=(--schema="$s"); done

# Row counts first (counts only, no rows), so the restore drill can compare. A live database may
# change a little between the counts and the dump; the drill reports differences, it doesn't fail.
psql "$BACKUP_DB_URL" --no-psqlrc -At -F $'\t' -v ON_ERROR_STOP=1 -c "
  select table_schema || '.' || table_name,
         (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I',
           table_schema, table_name), false, true, '')))[1]::text
  from information_schema.tables
  where table_type = 'BASE TABLE' and table_schema = any(string_to_array('${BACKUP_SCHEMAS:-public auth}', ' '))
  order by 1" >"$work/counts.tsv"

pg_dump "$BACKUP_DB_URL" --format=custom --no-owner --no-privileges "${schemas[@]}" \
  | age "${recipients[@]}" -o "$out/db.dump.age"

for b in ${BACKUP_BUCKETS:-}; do
  mkdir -p "$work/buckets/$b"
  AWS_ACCESS_KEY_ID="${SOURCE_S3_KEY_ID:?}" AWS_SECRET_ACCESS_KEY="${SOURCE_S3_SECRET:?}" \
    aws s3 sync "s3://$b" "$work/buckets/$b" --endpoint-url "${SOURCE_S3_ENDPOINT:?}" --only-show-errors
  tar -C "$work/buckets" -cf - "$b" | age "${recipients[@]}" -o "$out/bucket-$b.tar.age"
  rm -rf "${work:?}/buckets/$b"
done

# The manifest: what was copied, with checksums and counts. Not secret, but kept beside the files.
{
  printf '{\n  "taken": "%s",\n  "schemas": "%s",\n  "files": {' "$stamp" "${BACKUP_SCHEMAS:-public auth}"
  sep=''
  for f in "$out"/*.age; do
    printf '%s\n    "%s": { "bytes": %s, "sha256": "%s" }' "$sep" "$(basename "$f")" \
      "$(stat -c %s "$f")" "$(sha256sum "$f" | cut -d' ' -f1)"
    sep=','
  done
  printf '\n  },\n  "rows": {'
  sep=''
  while IFS=$'\t' read -r t n; do
    printf '%s\n    "%s": %s' "$sep" "$t" "$n"
    sep=','
  done <"$work/counts.tsv"
  printf '\n  }\n}\n'
} >"$out/manifest.json"

if [ -n "${BACKUP_DIR:-}" ]; then
  mkdir -p "$BACKUP_DIR"
  cp -r "$out" "$BACKUP_DIR/"
else
  AWS_ACCESS_KEY_ID="${BACKUP_S3_KEY_ID:?}" AWS_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET:?}" \
    aws s3 cp "$out" "s3://$BACKUP_S3_BUCKET/$stamp/" --recursive \
    --endpoint-url "${BACKUP_S3_ENDPOINT:?}" --only-show-errors
fi

echo "Backup $stamp: $(ls "$out" | tr '\n' ' ')"
echo "Tables counted: $(wc -l <"$work/counts.tsv")"
