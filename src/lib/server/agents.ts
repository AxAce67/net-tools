import { AGENTS, type Region } from '@/lib/agents';
import { cached } from './guard';

// Questions to the measuring agents (agent/server.mjs), over Tailscale.

const PORT = 8091;

// Their addresses in the private network (not reachable from the Internet).
// Kept here so they are not part of what browsers download.
const HOSTS: Record<Region, string> = { jp: '100.88.66.32', us: '100.94.118.109', sg: '100.86.185.117' };

export function askAgent(region: Region, path: string, timeoutMs: number) {
  return fetch(`http://${HOSTS[region]}:${PORT}${path}`, { signal: AbortSignal.timeout(timeoutMs), cache: 'no-store' });
}

/** Asked first, so that a server that is down costs three seconds and not the whole time a measurement may take. */
const answers = (region: Region) =>
  cached(`agent:${region}`, 30_000, () => askAgent(region, '/health', 3_000).then((response) => response.ok, () => false));

/** Refusals that would be the same anywhere. Any other one is our server's own trouble. */
const ABOUT_THE_TARGET = new Set(['invalid', 'no_address', 'blocked_address']);

/** What one place answers; with `error` set, the rest is missing. `via`: the network of the Globalping probe that stood in for our own server. */
export type Answer<T> = { region: Region; error?: string; via?: string } & Partial<T>;

/** The same question to every agent at once. `standIn` measures from the same city when our own server there is down. */
export async function askAll<T extends object>(path: string, timeoutMs: number, standIn?: (region: Region) => Promise<T & { via: string }>): Promise<Answer<T>[]> {
  return Promise.all(
    AGENTS.map(async ({ region }): Promise<Answer<T>> => {
      try {
        if (!(await answers(region))) throw new Error('down');
        const response = await askAgent(region, path, timeoutMs);
        const body = await response.json();
        if (!response.ok && !ABOUT_THE_TARGET.has(body.error)) throw new Error('measure_failed');
        return { region, ...body };
      } catch {
        const failed = { region, error: 'measure_failed' } as Answer<T>;
        return standIn ? standIn(region).then((answer) => ({ region, ...answer }), (error) => (error.code === 'ENOTFOUND' ? { ...failed, error: 'no_address' } : failed)) : failed;
      }
    }),
  );
}
