import { isIP } from 'node:net';
import type { Region } from '../agents.ts';

type AgentError = 'server_down' | 'agent_timeout' | 'invalid_response' | 'forbidden' | 'busy' | 'measure_failed' | 'invalid' | 'blocked_address' | 'no_address';
type Reply<T> = { data: T; error?: never } | { error: AgentError; data?: never };
type Fields = Record<string, unknown>;
type Decode<T> = (body: Fields) => T | null;
type Request = () => Promise<Response>;

function failure(error: unknown): AgentError {
  if (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name)) return 'agent_timeout';
  return error instanceof SyntaxError ? 'invalid_response' : 'server_down';
}

// Only accept fields belonging to this operation. A bad agent reply must
// neither overwrite the region nor turn a failed measurement into packet loss.
export async function agentReply<T>(region: Region, request: Request, decode: Decode<T>): Promise<Reply<T>> {
  try {
    const response = await request();
    if (response.status === 403 || response.status === 429) {
      await response.body?.cancel().catch(() => {});
      return { error: response.status === 403 ? 'forbidden' : 'busy' };
    }
    const body = await response.json();
    if (!response.ok) {
      const code = body?.error;
      if (code === 'invalid' || code === 'blocked_address' || code === 'no_address') return { error: code };
      return { error: 'measure_failed' };
    }
    if (body?.region !== region) return { error: 'invalid_response' };
    const data = decode(body);
    return data === null ? { error: 'invalid_response' } : { data };
  } catch (error) {
    return { error: failure(error) };
  }
}

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
const rounded = (value: number) => Math.round(value * 1_000) / 1_000;
const ip = (value: unknown): value is string => typeof value === 'string' && isIP(value) !== 0;
const fields = (value: unknown): value is Fields => !!value && typeof value === 'object';

export function pingReply({ address, sent, received, times }: Fields) {
  if (!ip(address) || !finite(sent) || !Number.isInteger(sent) || sent < 1 || sent > 4 ||
    !Array.isArray(times) || times.length !== received || times.length > sent || !times.every(finite)) return null;
  const sorted = [...times].sort((a, b) => a - b);
  const n = sorted.length;
  const medianMs = n ? rounded((sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2) : null;
  // Mean absolute change in RTT between consecutive replies, in arrival order.
  const jitterMs = n < 2 ? null : rounded(times.slice(1).reduce((sum, ms, i) => sum + Math.abs(ms - times[i]), 0) / (n - 1));
  return { address, sent, received: n, times, medianMs, jitterMs, lossPct: 100 * (sent - n) / sent };
}

export function routeReply({ address, hubs }: Fields) {
  if (!ip(address) || !Array.isArray(hubs) || !hubs.length || hubs.length > 256) return null;
  const parsed = [];
  for (const item of hubs) {
    if (!fields(item)) return null;
    const { hop, host, loss, avg, best, worst } = item;
    if (!finite(hop) || !Number.isInteger(hop) || (host !== null && !ip(host)) ||
      !finite(loss) || loss > 100 || !finite(avg) || !finite(best) || !finite(worst)) return null;
    parsed.push({ hop, host, loss, avg, best, worst });
  }
  return { address, hubs: parsed };
}

export function dnsReply(name: string, type: string) {
  return (body: Fields) => {
    const { values, ttl, rcode } = body;
    if (body.name !== name || body.type !== type || !Array.isArray(values) ||
      !values.every((v): v is string => typeof v === 'string') || !(ttl === null || finite(ttl))) return null;
    if (rcode !== undefined && (values.length || (rcode !== 'ENODATA' && rcode !== 'ENOTFOUND'))) return null;
    if ((type === 'A' || type === 'AAAA') && values.some((v) => isIP(v) !== (type === 'A' ? 4 : 6))) return null;
    return { name, type, values, ttl, ...(rcode ? { rcode } : {}) };
  };
}

export const healthReply = (body: Fields) => body.ok === true ? true : null;

async function timed(check: () => Promise<AgentError | null>) {
  const start = performance.now();
  const error = await check().catch(failure);
  return { ok: error === null, error, ms: Math.round(performance.now() - start) };
}

export async function probeRegion(region: Region, web: Request, health: Request, dns: Request) {
  const [publicPing, control] = await Promise.all([
    timed(async () => {
      const response = await web();
      await response.body?.cancel();
      return response.status === 204 ? null : 'server_down';
    }),
    timed(async () => (await agentReply(region, health, healthReply)).error ?? null),
  ]);
  const measurement = control.ok ? await timed(async () => {
    const result = await agentReply(region, dns, dnsReply('one.one.one.one', 'A'));
    return result.error ?? (result.data.values.includes('1.1.1.1') ? null : 'invalid_response');
  }) : null;
  return { region, publicPing, control, measurement };
}

export function mtuReply({ address, replies }: Fields) {
  if (!ip(address) || !Array.isArray(replies) || replies.length > 4 || new Set(replies).size !== replies.length || !replies.every((n): n is number => [1280, 1400, 1492, 1500].includes(n))) return null;
  return { address, replies };
}

export function webReply({ address, status, tls, expires, ms }: Fields) {
  if (!ip(address) || !finite(status) || !Number.isInteger(status) || status < 100 || status > 599 || typeof tls !== 'string' ||
      typeof expires !== 'string' || !Number.isFinite(Date.parse(expires)) || !finite(ms)) return null;
  return { address, status, tls, expires, ms };
}
