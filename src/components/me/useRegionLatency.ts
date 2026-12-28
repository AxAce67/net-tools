'use client';

import { AGENTS, type Region } from '@/lib/agents';
import { useKept } from '../useKept';
import { latency } from './net';

/** Round trips (ms) from this browser to each region: missing before the first run, null when it failed. */
export type RegionLatency = Partial<Record<Region, number | null | 'running'>>;

export function useRegionLatency() {
  const [results, setResults] = useKept<RegionLatency>('me:latency', {});

  async function measure() {
    setResults(Object.fromEntries(AGENTS.map((a) => [a.region, 'running'])));
    // One after another, so the measurements do not slow each other down.
    for (const agent of AGENTS) {
      const ms = await latency(agent.publicUrl);
      setResults((current) => ({ ...current, [agent.region]: ms }));
    }
  }

  const msOf = (region: Region) => (typeof results[region] === 'number' ? results[region] : null);
  const nearest = AGENTS.map((a) => a.region)
    .filter((region) => msOf(region) !== null)
    .sort((a, b) => msOf(a)! - msOf(b)!)
    .at(0);

  return { results, measure, clear: () => setResults({}), msOf, nearest };
}
