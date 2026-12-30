import { Agent, fetch as dohFetch } from 'undici';
import { execFile } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { percentile, clockSample, routePaths } from '../measurement';
import { askAll } from './agents';
import { mtuReply, webReply } from './agentClient';
import { encodeQuestion, parseAnswers } from './dnsTcp';
import { rcodeName } from './doh';
import { resolvePublic } from './safeNet';
import { announcedPrefix } from './bgp';
import { cached } from './cache';

// Share one session per resolver. Quad9 requires HTTP/2 for this endpoint.
const dispatcher = new Agent({ allowH2: true, connections: 1 });
const resolvers = {
  Cloudflare: 'https://cloudflare-dns.com/dns-query',
  Google: 'https://dns.google/dns-query',
  Quad9: 'https://dns.quad9.net/dns-query',
  NextDNS: 'https://dns.nextdns.io/dns-query',
};

export async function benchmark(name: string) {
  const question = encodeQuestion(name, 1, 0);
  question.writeUInt16BE(0x0120, 2); // recursion desired and AD understood
  return Promise.all(
    Object.entries(resolvers).map(async ([resolver, url]) => {
      const samples: number[] = [];
      let last: { status: string; ad: boolean; addresses: string[] } | null = null;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        try {
          const response = await dohFetch(url + '?dns=' + question.toString('base64url'), {
            dispatcher,
            headers: { Accept: 'application/dns-message' },
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.timeout(3500),
          });
          if (!response.ok) {
            await response.body?.cancel();
            throw Error();
          }
          const packet = Buffer.from(await response.arrayBuffer());
          const flags = packet.readUInt16BE(2);
          if (!(flags & 0x8000) || flags & 0x0200 || packet.readUInt16BE(0) !== 0) throw Error();
          const status = rcodeName(flags & 15);
          const addresses = (flags & 15) === 0 ? parseAnswers(packet, 0, 1) : [];
          last = { status, ad: Boolean(flags & 32), addresses };
          samples.push(Math.round(performance.now() - start));
        } catch {
          /* keep other trials */
        }
      }
      return { resolver, samples, median: samples.length === 2 ? (samples[0] + samples[1]) / 2 : percentile(samples, 0.5), last };
    }),
  );
}

type Protocol = { version: string; status: number; ttfb: number; tls: string; gzip?: number; plain?: number };
let activeProbes = 0;
async function protocols(host: string) {
  if (activeProbes >= 4) throw Error('rate_limited');
  activeProbes++;
  try {
    return await measureProtocols(host);
  } finally {
    activeProbes--;
  }
}

async function measureProtocols(host: string) {
  const [{ address }] = await resolvePublic(host);
  return new Promise<{ address: string; tcp: Protocol | null; quic: Protocol | null }>((resolve, reject) => {
    execFile(process.env.WEB_PROBE_BIN || 'net-web-probe', [host, address], { timeout: 9500, maxBuffer: 8192 }, (error, stdout) => {
      if (error) return reject(error);
      try {
        const { tcp, quic } = JSON.parse(stdout);
        resolve({ address, tcp, quic });
      } catch (e) {
        reject(e);
      }
    });
  });
}

async function pathHistory(ip: string) {
  const prefix = await announcedPrefix(ip);
  if (!prefix) throw Error('not_found');
  return Promise.all(
    [0, 24, 168].map(async (hours) => {
      const timestamp = Math.floor(Date.now() / 3600000 - hours) * 3600;
      const params = new URLSearchParams({ resource: prefix, timestamp: String(timestamp), sourceapp: 'net-aki-sh' });
      try {
        const res = await fetch('https://stat.ripe.net/data/bgp-state/data.json?' + params, {
          signal: AbortSignal.timeout(12000),
          cache: 'no-store',
        });
        if (!res.ok) throw Error();
        const { data } = await res.json();
        return { timestamp, prefix, paths: routePaths(data.bgp_state, prefix) };
      } catch {
        return { timestamp, prefix, paths: null };
      }
    }),
  );
}

// Only the fixed time service can be queried. Bind the reply to this request.
export function ntp() {
  return new Promise<{ offset: number; delay: number; stratum: number }>((resolve, reject) => {
    const socket = createSocket('udp4');
    let closed = false;
    function finish(success?: { offset: number; delay: number; stratum: number }) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      socket.close();
      if (success) resolve(success);
      else reject(Error('lookup_failed'));
    }
    const timer = setTimeout(finish, 3000);
    socket.on('error', () => finish());
    const packet = Buffer.alloc(48);
    packet[0] = 0x23;
    let sent = 0;
    socket.on('message', (data) => {
      const end = Date.now();
      if (
        data.length < 48 ||
        (data[0] & 7) !== 4 ||
        data[0] >> 6 === 3 ||
        data[1] < 1 ||
        data[1] > 15 ||
        !data.subarray(24, 32).equals(packet.subarray(40))
      )
        return;
      // Use the NTP era nearest this request, including after the 2036 wrap.
      const read = (i: number) => {
        const seconds = data.readUInt32BE(i) - 2208988800 + data.readUInt32BE(i + 4) / 2 ** 32;
        return (seconds + Math.round((sent / 1000 - seconds) / 2 ** 32) * 2 ** 32) * 1000;
      };
      const sample = clockSample(sent, read(32), read(40), end);
      finish(sample ? { ...sample, stratum: data[1] } : undefined);
    });
    // The JP container can reach chrony locally, without NAT on UDP/123.
    socket.connect(123, process.env.NTP_JP_ADDRESS || 'ntp-jp.aki.sh', () => {
      if (closed) return;
      sent = Date.now();
      packet.writeUInt32BE((Math.floor(sent / 1000) + 2208988800) >>> 0, 40);
      packet.writeUInt32BE(Math.floor(((sent % 1000) * 2 ** 32) / 1000), 44);
      socket.send(packet);
    });
  });
}

export const insights = {
  dns: benchmark,
  protocols,
  paths: pathHistory,
  mtu: (host: string, family: string) => askAll('/measure/mtu?' + new URLSearchParams({ host, family }), 12000, mtuReply),
  regions: (host: string) => askAll('/measure/web?' + new URLSearchParams({ host }), 12000, webReply),
  clock: async () => {
    const start = Date.now();
    const sample = await cached('clock:ntp', 15000, ntp).catch(() => null);
    return { start, end: Date.now(), sample, server: 'ntp-jp.aki.sh' };
  },
};
export type Insights = { [K in keyof typeof insights]: Awaited<ReturnType<(typeof insights)[K]>> };
