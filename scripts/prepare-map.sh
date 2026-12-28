#!/bin/sh
# Put what the map needs into public/map: MapLibre's worker (from node_modules,
# named by its version) and the world map itself, an extract of Protomaps'
# OpenStreetMap basemap down to zoom 6 (45 MB; a visitor loads only the tiles on
# screen). The file is kept as a release of this repository, because Protomaps
# deletes its daily builds. To make a newer one (go-pmtiles):
#   pmtiles extract https://build.protomaps.com/<date>.pmtiles world-<date>.pmtiles --maxzoom=6
# then publish it as release map-<date> and change date and sum here and MAP_FILE
# in src/components/mapEngine.ts.
set -eu
date=20261228
sum=0f27e9fcfeb8e046ee30dbecf6b9e93dea4c16bd6aef19969a6f8a6f980ec79b
dir=public/map
file=$dir/world-$date.pmtiles
mkdir -p "$dir"

version=$(node -p "require('./node_modules/maplibre-gl/package.json').version")
rm -f "$dir"/worker-*.mjs
cp node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs "$dir/worker-$version.mjs"

check() { echo "$sum  $1" | { sha256sum -c - 2>/dev/null || shasum -a 256 -c - 2>/dev/null; } >/dev/null; }
if [ ! -f "$file" ] || ! check "$file"; then
  url=https://github.com/AxAce67/net-tools/releases/download/map-$date/world-$date.pmtiles
  wget -q -O "$file.part" "$url" 2>/dev/null || curl -fsSL -o "$file.part" "$url"
  check "$file.part" || { echo "world map: wrong checksum" >&2; rm -f "$file.part"; exit 1; }
  mv "$file.part" "$file"
fi
