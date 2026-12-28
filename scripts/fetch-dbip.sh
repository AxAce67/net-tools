#!/bin/sh
# Download the free DB-IP Lite city and ASN databases (CC BY 4.0) into data/.
# The file for the current month appears early in the month; fall back to the
# previous month until it does.
set -eu
dir=${1:-data}
mkdir -p "$dir"
for kind in city asn; do
  for month in "$(date -u +%Y-%m)" "$(date -u -d "$(date -u +%Y-%m-01) -1 day" +%Y-%m 2>/dev/null || date -u -v-1m +%Y-%m)"; do
    url="https://download.db-ip.com/free/dbip-$kind-lite-$month.mmdb.gz"
    if wget -q -O "$dir/dbip-$kind-lite.mmdb.gz" "$url" 2>/dev/null || curl -fsSL -o "$dir/dbip-$kind-lite.mmdb.gz" "$url" 2>/dev/null; then
      gunzip -f "$dir/dbip-$kind-lite.mmdb.gz"
      echo "$kind: $month"
      break
    fi
  done
  [ -f "$dir/dbip-$kind-lite.mmdb" ] || { echo "could not download dbip-$kind-lite" >&2; exit 1; }
done
