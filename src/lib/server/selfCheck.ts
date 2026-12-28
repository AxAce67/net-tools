import { CASES, judge, type Case } from '@/lib/selfCheckCases';
import { cloudsMissing } from './cloudRanges';
import { dbs } from './geoDatabases';

// Runs the known lookups of selfCheckCases.ts against this server once a day.
// /api/selfcheck shows the last result, and a monitor watches that address.
// Visitors cannot start a run, so the outside services are asked no more often.

export type SelfCheck = { state: 'waiting' | 'ok' | 'failing'; checkedAt: string | null; checks: number; failures: { name: string; reason: string }[] };

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** A source may be down for a moment: only what still fails at the last try is reported. */
const TRIES = 3;
const BETWEEN_TRIES_MS = 10 * MINUTE_MS;
const AT_ONCE = 3;

type Last = { startedAt: number; checkedAt: number | null; failures: SelfCheck['failures'] };
const shared = globalThis as typeof globalThis & { __netToolsSelfCheck?: Last };

async function failureOf(item: Case): Promise<string | null> {
  try {
    const response = await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/${item.path}`, { signal: AbortSignal.timeout(90_000) });
    return judge(item, response.status, await response.json());
  } catch (error) {
    return (error as Error).message;
  }
}

/** The databases refresh themselves; this notices when that has stopped working. */
function staleData(): SelfCheck['failures'] {
  const days = (built: Date | undefined) => (built ? Math.floor((Date.now() - built.getTime()) / DAY_MS) : Infinity);
  const old = ([name, built, limit]: [string, Date | undefined, number]) => (days(built) > limit ? [{ name, reason: built ? `${days(built)} days old` : 'missing' }] : []);
  return [
    ...old(['DB-IP City', dbs.city?.metadata.buildEpoch, 70]),
    ...old(['DB-IP ASN', dbs.asn?.metadata.buildEpoch, 70]),
    ...(process.env.MAXMIND_LICENSE_KEY ? old(['GeoLite2', dbs.geolite?.metadata.buildEpoch, 14]) : []),
    ...cloudsMissing().map((name) => ({ name: `Address list of ${name}`, reason: 'missing' })),
  ];
}

async function run() {
  let left: Case[] = CASES;
  let failures: SelfCheck['failures'] = [];
  for (let i = 0; i < TRIES && left.length; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, BETWEEN_TRIES_MS).unref());
    const queue = [...left];
    const failed: { item: Case; reason: string }[] = [];
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (let item = queue.shift(); item; item = queue.shift()) {
          const reason = await failureOf(item);
          if (reason) failed.push({ item, reason });
        }
      }),
    );
    left = failed.map(({ item }) => item);
    failures = failed.map(({ item, reason }) => ({ name: item.name, reason }));
  }
  shared.__netToolsSelfCheck = { ...shared.__netToolsSelfCheck!, checkedAt: Date.now(), failures: [...failures, ...staleData()] };
}

/** Called once, when the server starts (src/instrumentation.ts). */
export function startSelfChecks() {
  shared.__netToolsSelfCheck = { startedAt: Date.now(), checkedAt: null, failures: [] };
  setTimeout(() => void run(), 2 * MINUTE_MS).unref();
  setInterval(() => void run(), DAY_MS).unref();
}

export function lastSelfCheck(): SelfCheck {
  const last = shared.__netToolsSelfCheck;
  const base = { checkedAt: last?.checkedAt ? new Date(last.checkedAt).toISOString() : null, checks: CASES.length };
  // A run that never ends would otherwise look fine for ever.
  const since = last ? Date.now() - (last.checkedAt ?? last.startedAt) : 0;
  if (since > (last?.checkedAt ? DAY_MS + 60 * MINUTE_MS : 60 * MINUTE_MS)) return { ...base, state: 'failing', failures: [{ name: 'Self check', reason: 'has not run' }] };
  if (!last?.checkedAt) return { ...base, state: 'waiting', failures: [] };
  return { ...base, state: last.failures.length ? 'failing' : 'ok', failures: last.failures };
}
