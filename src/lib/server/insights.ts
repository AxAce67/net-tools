import { connect } from 'node:tls';
import { Agent, fetch as dohFetch } from 'undici';
import { execFile } from 'node:child_process';
import { remoteClocks } from '../../../agent/ntp.mjs';
import { percentile, compareClocks, routePaths } from '../measurement';
import { askAll, askAgent } from './agents';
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

// Fixed TLS destinations only. Include handshake in each DoT sample.
function dotPacket(host: string, question: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    const socket = connect({ host, servername: host, port: 853 }, () =>
      socket.write(Buffer.concat([Buffer.from([question.length >> 8, question.length & 255]), question])),
    );
    const timer = setTimeout(() => socket.destroy(Error('timeout')), 3500);
    let data = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      data = Buffer.concat([data, chunk]);
      if (data.length >= 2 && data.length >= data.readUInt16BE(0) + 2) {
        resolve(data.subarray(2, 2 + data.readUInt16BE(0)));
        socket.destroy();
      }
    });
    socket.once('error', reject);
    socket.once('close', () => {
      clearTimeout(timer);
      reject(Error('closed'));
    });
  });
}
export async function benchmark(name: string) {
  const question = encodeQuestion(name, 1, 0);
  question.writeUInt16BE(0x0120, 2); // recursion desired and AD understood
  return Promise.all(
    Object.entries({
      ...resolvers,
      'Cloudflare · DoT': 'one.one.one.one',
      'Google · DoT': 'dns.google',
      'Quad9 · DoT': 'dns.quad9.net',
    }).map(async ([resolver, url]) => {
      const samples: number[] = [];
      let last: { status: string; ad: boolean; ttls:number[]; addresses: string[] } | null = null;
      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        try {
          let packet: Buffer;
          if (!url.startsWith('https:')) packet = await dotPacket(url, question);
          else {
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
            packet = Buffer.from(await response.arrayBuffer());
          }
          const flags = packet.readUInt16BE(2);
          if (!(flags & 0x8000) || flags & 0x0200 || packet.readUInt16BE(0) !== 0) throw Error();
          const status = rcodeName(flags & 15);
          const ttls:number[]=[];
          const addresses = (flags & 15) === 0 ? parseAnswers(packet, 0, 1, ttls) : [];
          last = { status, ad: Boolean(flags & 32), ttls, addresses };
          samples.push(Math.round(performance.now() - start));
        } catch {
          if (!samples.length && !url.startsWith('https:')) break;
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

async function measureClocks() {
  if (process.env.NTP_VIA_AGENT !== '1') return compareClocks(await remoteClocks());
  const response = await askAgent('jp', '/measure/clock', 4500);
  if (!response.ok) throw Error('clock_unavailable');
  const data = await response.json();
  if (data?.region !== 'jp') throw Error('invalid_response');
  return compareClocks(data);
}

export const insights = {
  dns: benchmark,
  protocols,
  paths: pathHistory,
  mtu: (host: string, family: string) => askAll('/measure/mtu?' + new URLSearchParams({ host, family }), 12000, mtuReply),
  regions: (host: string) => askAll('/measure/web?' + new URLSearchParams({ host }), 12000, webReply),
  clock: async () => {
    const start = Date.now();
    const clocks = await cached('clock:ntp', 15000, measureClocks).catch(() => compareClocks({}));
    return { start, end: Date.now(), ...clocks };
  },
};
export type Insights = { [K in keyof typeof insights]: Awaited<ReturnType<(typeof insights)[K]>> };
