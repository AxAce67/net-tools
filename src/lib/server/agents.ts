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

/** The same question to every agent at once. `T` is what one answers; with `error` set, the rest is missing. */
export async function askAll<T extends object>(path: string, timeoutMs: number): Promise<({ region: Region; error?: string } & Partial<T>)[]> {
  return Promise.all(
    AGENTS.map(async ({ region }) => {
      if (!(await answers(region))) return { region, error: 'server_down' };
      try {
        const response = await askAgent(region, path, timeoutMs);
        const body = await response.json();
        return response.ok ? { region, ...body } : { region, error: body.error ?? 'measure_failed' };
      } catch {
        return { region, error: 'measure_failed' };
      }
    }),
  );
}
