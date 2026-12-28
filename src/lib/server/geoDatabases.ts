import { readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { Reader, type AsnResponse, type CityResponse, type Response } from 'mmdb-lib';
import { refreshClouds } from './cloudRanges';

// Location and AS data are read from local databases, so a visitor's address
// is never sent to a third-party service:
// - MaxMind GeoLite2 City, when MAXMIND_ACCOUNT_ID and MAXMIND_LICENSE_KEY
//   are set: downloaded here at run time and refreshed every few days
//   (MaxMind updates it twice a week; the licence asks for current data).
//   Usually closer than DB-IP in Japan, and has Japanese place names.
// - DB-IP Lite City and ASN (CC BY 4.0): downloaded at build time by
//   scripts/fetch-dbip.sh and refreshed monthly. City is the fallback when
//   GeoLite2 is not available or has no answer; ASN is always DB-IP.

const FILES = { city: 'dbip-city-lite.mmdb', asn: 'dbip-asn-lite.mmdb', geolite: 'GeoLite2-City.mmdb' } as const;
const DAY_MS = 24 * 3600_000;
const GEOLITE_MAX_AGE_MS = 3 * DAY_MS;

function dataPath(file: string) {
  // The databases are copied into the image next to the server (see Dockerfile).
  return join(/* turbopackIgnore: true */ process.cwd(), 'data', file);
}

function open<T extends Response>(file: string): Reader<T> | null {
  try {
    return new Reader(readFileSync(dataPath(file)));
  } catch {
    return null;
  }
}

// The city databases are large in memory (~120 MB and ~60 MB), so keep
// exactly one copy per process even if several route bundles import this.
type Dbs = { city: Reader<CityResponse> | null; asn: Reader<AsnResponse> | null; geolite: Reader<CityResponse> | null };
const shared = globalThis as typeof globalThis & { __netToolsDbs?: Dbs; __netToolsGeoLite?: Promise<void> };
export const dbs: Dbs = (shared.__netToolsDbs ??= {
  city: open<CityResponse>(FILES.city),
  asn: open<AsnResponse>(FILES.asn),
  geolite: open<CityResponse>(FILES.geolite),
});

/** Check a downloaded database, put it in data/ for the next start, and use it from now on. */
function install(kind: keyof Dbs, data: Buffer) {
  const reader = new Reader<never>(data); // throws if the file is not a valid database
  if (!reader.metadata.databaseType.includes(kind === 'asn' ? 'ASN' : 'City')) throw new Error(`unexpected database ${reader.metadata.databaseType}`);
  const path = dataPath(FILES[kind]);
  writeFileSync(`${path}.tmp`, data);
  renameSync(`${path}.tmp`, path);
  dbs[kind] = reader;
}

/** The one file named `name` inside a (gunzipped) tar archive. */
function fromTar(tar: Buffer, name: string): Buffer | null {
  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    const path = header.subarray(0, 100).toString('utf8').replace(/\0.*$/s, '');
    if (!path) return null;
    const size = parseInt(header.subarray(124, 136).toString('utf8').replace(/\0.*$/s, '').trim() || '0', 8);
    if (path === name || path.endsWith(`/${name}`)) return tar.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

/** Replace GeoLite2 when it is missing or more than three days old (needs a free MaxMind licence key). */
async function refreshGeoLite(): Promise<void> {
  const account = process.env.MAXMIND_ACCOUNT_ID;
  const key = process.env.MAXMIND_LICENSE_KEY;
  if (!account || !key) return;
  const file = statSync(dataPath(FILES.geolite), { throwIfNoEntry: false });
  if (dbs.geolite && file && Date.now() - file.mtimeMs < GEOLITE_MAX_AGE_MS) return;
  try {
    const response = await fetch('https://download.maxmind.com/geoip/databases/GeoLite2-City/download?suffix=tar.gz', {
      headers: { authorization: `Basic ${Buffer.from(`${account}:${key}`).toString('base64')}` },
      signal: AbortSignal.timeout(180_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = fromTar(gunzipSync(Buffer.from(await response.arrayBuffer())), FILES.geolite);
    if (!data) throw new Error('no mmdb in archive');
    install('geolite', Buffer.from(data)); // a copy, so the whole archive is not kept in memory
  } catch (error) {
    console.error(`GeoLite2 refresh failed: ${(error as Error).message}`);
  }
}

const monthOf = (date: Date) => date.toISOString().slice(0, 7);

/** Fetch this month's DB-IP file, or last month's when we do not even have that (DB-IP publishes early in the month). */
async function refreshDbIp(kind: 'city' | 'asn'): Promise<void> {
  const now = new Date();
  const months = [now, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))].map(monthOf);
  // The month the data is from, not when the file was written: on the 1st the
  // download may still be last month's.
  const built = dbs[kind]?.metadata.buildEpoch;
  const have = built ? monthOf(built) : '';
  try {
    for (const month of months.filter((m) => m > have)) {
      const response = await fetch(`https://download.db-ip.com/free/dbip-${kind}-lite-${month}.mmdb.gz`, { signal: AbortSignal.timeout(120_000) }).catch(() => null);
      if (!response?.ok) continue;
      install(kind, gunzipSync(Buffer.from(await response.arrayBuffer())));
      return;
    }
    if (have < months[1]) throw new Error('not available');
  } catch (error) {
    console.error(`DB-IP ${kind} refresh failed: ${(error as Error).message}`);
  }
}

async function refreshAllDbIp() {
  await refreshDbIp('city');
  await refreshDbIp('asn');
}

/** Keep the databases current. Called once, when the server starts (src/instrumentation.ts). */
export function startRefreshing() {
  setTimeout(() => void refreshAllDbIp(), 60_000).unref();
  setInterval(() => void refreshAllDbIp(), DAY_MS).unref();
  // Right after a deploy the GeoLite2 file is not there yet; lookups wait for
  // this first download (see geoReady) instead of answering from DB-IP.
  shared.__netToolsGeoLite = refreshGeoLite();
  setInterval(() => void refreshGeoLite(), 6 * 3600_000).unref();
  void refreshClouds();
  setInterval(() => void refreshClouds(), DAY_MS).unref();
}

/** Wait (at most 20 s) for the GeoLite2 download that runs at start-up, if it is still going. */
export async function geoReady(): Promise<void> {
  const pending = shared.__netToolsGeoLite;
  if (!pending || dbs.geolite) return;
  await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, 20_000))]);
}
