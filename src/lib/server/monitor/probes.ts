import { protocol } from './protocols';
import { routeOfIp } from '../bgp';
import { dnsReply } from '../agentClient';
import { connect } from 'node:net';
import { connect as tlsConnect } from 'node:tls';
import { answer, only } from '../doh';
import { dnsMatches, matches, validChecks, type Checks, type Probe } from '../../monitor';
import { safeFetch, discard, readLimited, resolvePublic } from '../safeNet';
import { askAll } from '../agents';
import { pingReply } from '../agentClient';

type Result = {
  info?: string;
  uncertain?: boolean;
  expectedMatch?: boolean;
  regions?: Probe[];
  ms: number | null;
  status: number | null;
  tls: number | null;
  failure?: string;
};
export async function measure(
  job: Parameters<typeof probe>[0] & { policy?: { timeout?: number } },
  standard: Parameters<typeof probe>[1],
  single = false,
): Promise<Result> {
  const seconds = job.policy?.timeout;
  if (!seconds) return probe(job, standard, single);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      probe(job, standard, single),
      new Promise<Result>((resolve) => {
        timer = setTimeout(
          () => resolve({ ms: null, status: null, tls: null, failure: 'Timeout · ' + seconds + ' s' }),
          seconds * 1000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function probe(
  job: { browser_ms?: number | null; host: string; checks: Checks; beat: Date | null; minutes: number },
  standard: (host: string) => Promise<Result>,
  single = false,
): Promise<Result> {
  const { host, checks: c } = job;
  if (!c.mode) return standard(host);
  if (!validChecks(c)) throw Error('invalid check');
  let result: Result = { ms: null, status: null, tls: null };
  const start = Date.now();
  if (c.mode === 'domain') return result;
  if (c.mode === 'browser' || c.mode === 'heartbeat') {
    if (job.beat && start - job.beat.getTime() <= job.minutes * 60000) {
      result.status = 200;
      if (c.mode === 'browser') result.ms = job.browser_ms ?? null;
    } else result.failure = 'Heartbeat';
  } else if (c.mode === 'ping') {
    const rows = await askAll('/measure/ping?host=' + encodeURIComponent(host), 20000, pingReply);
    const regions = rows.map((r) => ({
      region: r.region,
      available: !r.error || r.error === 'no_address',
      status: r.times?.length ? 200 : null,
      ms: r.times?.length ? Math.round(r.times.reduce((a, b) => a + b, 0) / r.times.length) : null,
    }));
    const times = regions.flatMap((r) => (r.ms === null ? [] : [r.ms]));
    result = {
      ...result,
      regions,
      status: times.length >= 2 ? 200 : null,
      ms: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
    };
  } else if (!single && c.mode === 'https' && c.path === '/' && !c.keyword && !c.json) result = await standard(host);
  else
    try {
      if (['udp', 'smtp', 'imap', 'ntp', 'websocket', 'minecraft'].includes(c.mode)) {
        result.info = await protocol(host, c.mode, c.path);
        result.status = 200;
      } else if (c.mode === 'propagation') {
        const rows = await askAll('/measure/dns?name=' + encodeURIComponent(host) + '&type=A', 12000, dnsReply(host, 'A'));
        const available = rows.filter((r) => !r.error);
        result.info = rows.map((r) => r.region + ' ' + (r.values?.join(', ') || '—')).join(' · ');
        if (available.some((r) => !dnsMatches(r.values ?? [], c.expected))) result.failure = 'DNS · A';
        else if (available.length < 3) result.uncertain = true;
        else result.status = 200;
      } else if (c.mode === 'bgp') {
        const route = await routeOfIp((await resolvePublic(host))[0].address);
        const names = route.origins.map((o) => 'AS' + o.asn);
        result.info = [route.prefix, ...names].join(' ');
        if (route.announced && (!c.expected || names.includes('AS' + c.expected.replace(/^AS/i, '')))) result.status = 200;
        else result.failure = 'BGP · ' + result.info;
      } else if (c.mode === 'dns' || c.mode === 'dnssec') {
        const type = c.mode === 'dns' ? c.record! : 'A';
        const reply = await answer(host, type);
        const values = only(reply, type).map((r) => r.data);
        const good = reply.status === 0 && (c.mode === 'dnssec' ? reply.ad && values.length > 0 : dnsMatches(values, c.expected));
        if (good) result.status = 200;
        else result.failure = c.mode === 'dnssec' ? 'DNSSEC · A' : 'DNS · ' + type;
      } else if (c.mode === 'tls') {
        const [address] = await resolvePublic(host);
        result.tls = await new Promise<number>((resolve, reject) => {
          const socket = tlsConnect({ host: address.address, servername: host, port: 443, rejectUnauthorized: true });
          const timeout = setTimeout(() => socket.destroy(Error('timeout')), 7500);
          socket.once('close', () => clearTimeout(timeout));
          socket.once('error', reject);
          socket.once('close', () => reject(Error('TLS closed')));
          socket.once('secureConnect', () => {
            const expires = Date.parse(socket.getPeerCertificate().valid_to);
            if (Number.isFinite(expires)) resolve(expires);
            else reject(Error('TLS expiry'));
            socket.destroy();
          });
        });
        result.status = 200;
      } else if (c.mode === 'tcp') {
        const [address] = await resolvePublic(host);
        await new Promise<void>((resolve, reject) => {
          const socket = connect({ host: address.address, port: c.port, signal: AbortSignal.timeout(7500) });
          socket.once('connect', () => {
            socket.destroy();
            resolve();
          });
          socket.once('error', reject);
        });
        result.status = 200;
      } else {
        const url = new URL((c.mode === 'api' ? 'https' : c.mode) + '://' + host + c.path);
        if (url.hostname !== host) throw Error();
        const response = await safeFetch(url);
        result.status = response.status;
        if (c.mode === 'api') {
          if (c.code) result.expectedMatch = response.status === c.code;
          if (c.header && (c.headerValue ? response.headers.get(c.header) !== c.headerValue : !response.headers.has(c.header)))
            result.failure = 'Header · ' + c.header;
        }
        if (c.keyword || c.json) {
          if (!matches(await readLimited(response, 65536), c)) result.failure = 'Content / JSON';
        } else await discard(response);
      }
      result.ms = Date.now() - start;
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      const raw = String((cause as NodeJS.ErrnoException)?.code || (error as NodeJS.ErrnoException)?.code || '');
      const code =
        /^(?:ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|CERT_HAS_EXPIRED|ERR_TLS_CERT_ALTNAME_INVALID|UND_ERR_CONNECT_TIMEOUT)$/.test(
          raw,
        )
          ? raw
          : '';
      result.failure = c.mode.toUpperCase() + (code ? ' · ' + code : '');
      if (c.mode === 'bgp' || c.mode === 'propagation') result.uncertain = true;
    }
  if (c.threshold && result.ms !== null && result.ms > c.threshold) result.failure = result.ms + ' ms > ' + c.threshold + ' ms';
  return result;
}
