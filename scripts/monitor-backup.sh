#!/bin/sh
# Use libpq environment variables or .pgpass. Run daily on the backup host.
set -eu
umask 077
: "${PGDATABASE:?Set PGDATABASE}" "${BACKUP_DIR:?Set BACKUP_DIR}"
mkdir -p "$BACKUP_DIR"
tmp=$(mktemp "$BACKUP_DIR/.monitor.XXXXXX")
trap 'rm -f "$tmp"' EXIT
pg_dump -Fc --no-owner --exclude-table-data=public.sessions --exclude-table-data=public.push_devices --exclude-table-data=public.push_queue --exclude-table-data=public.codes --exclude-table-data=public.challenges -f "$tmp"
pg_restore --list "$tmp" >/dev/null
mv "$tmp" "$BACKUP_DIR/monitor-$(date -u +%Y%m%dT%H%M%SZ).dump"
find "$BACKUP_DIR" -type f -name 'monitor-????????T??????Z.dump' -mmin +10079 -delete
