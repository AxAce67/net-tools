import { db } from './store';
import { AGENTS } from '../../agents';
export async function supplemental() {
  const { rows } = await db().query<{ region: 'tyo' | 'ams' | 'syd'; at: Date; times: (number | null)[] }>(
    "select region,at,times from observation_nodes where at>now()-interval '10 minutes' order by region",
  );
  return rows.map(({ region, at, times }) => ({
    region,
    at: at.toISOString(),
    links: AGENTS.map(({ region: to }, i) => ({ to, ms: times[i] == null ? null : Math.round(times[i] * 1000) })),
  }));
}
