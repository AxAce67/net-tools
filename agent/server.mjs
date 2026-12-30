// net.aki.sh measuring agent, the same program on jp, us and sg.
//
// MODE=public  (behind Traefik, <region>.net.aki.sh): what a browser needs to
//   measure speed and latency from this region: /ping, /down, /up. Nothing else.
// MODE=measure (host network, Tailscale address only): ping, route (mtr) and DNS
//   lookups from this region, for the net.aki.sh server on jp. Requests from
//   anywhere but jp's Tailscale address (or its local containers) are refused,
//   and only public destinations are measured.
import { request as httpsRequest } from 'node:https';
import { createServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import dgram from 'node:dgram';
import { remoteClocks } from './ntp.mjs';
import { execFile } from 'node:child_process';
import { lookup, Resolver } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { randomBytes } from 'node:crypto';

const MODE = process.env.MODE ?? 'public';
const REGION = process.env.REGION ?? 'unknown';
const HOST = process.env.HOST ?? '0.0.0.0';
const PORT = Number(process.env.PORT ?? 8080);
const ALLOWED_ORIGINS = new Set(['https://net.aki.sh', 'http://localhost:3000']);
const MAX_BYTES = 25 * 1024 * 1024;

// ---------------------------------------------------------------- helpers

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Cache-Control': 'no-store', ...(typeof body === 'object' && !Buffer.isBuffer(body) ? { 'Content-Type': 'application/json' } : {}), ...headers });
  res.end(payload);
}

function cors(req) {
  const origin = req.headers.origin;
  return origin && ALLOWED_ORIGINS.has(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' }
    : {};
}

// Addresses that must never be measured: private, loopback, link-local,
// CGNAT/Tailscale, documentation, multicast and so on. (No ::ffff:0:0/96 rule:
// BlockList checks IPv4 addresses against IPv6 rules as IPv4-mapped, so it
// would block every IPv4 address; the IPv4 rules already cover mapped ones.)
const blocked = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) blocked.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) blocked.addSubnet(net, bits, 'ipv6');

async function publicTarget(host, family) {
  const name = String(host ?? '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!name || name.length > 253 || !/^[a-z0-9.:-]+$/.test(name)) throw new Error('invalid');
  const want = family === '6' ? 6 : family === '4' ? 4 : 0;
  const answers = isIP(name) ? [{ address: name, family: isIP(name) }] : await lookup(name, { all: true });
  const pick = answers.filter((a) => !want || a.family === want);
  if (!pick.length) throw new Error('no_address');
  for (const a of pick) if (blocked.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4')) throw new Error('blocked_address');
  return pick[0];
}

let running = 0;
function run(command, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (error, stdout) => {
      if (error && !stdout) reject(error);
      else resolve(stdout);
    });
  });
}

// ---------------------------------------------------------------- public mode

const CHUNK = randomBytes(1024 * 1024);

// Speed tests move real traffic, so each visitor gets a budget: at most
// BUDGET_BYTES per BUDGET_WINDOW_MS (both directions together) and at most
// MAX_STREAMS transfers at once. Traefik puts the visitor in X-Real-Ip.
// One full test on a 1 Gbit/s line moves about 1–2 GB, so 3 GB leaves room for a retry.
const BUDGET_BYTES = 3 * 1024 * 1024 * 1024;
const BUDGET_WINDOW_MS = 10 * 60_000;
const MAX_STREAMS = 8;
const usage = new Map(); // ip -> { since, bytes, streams }

function visitor(req) {
  return String(req.headers['x-real-ip'] ?? req.socket.remoteAddress ?? 'unknown');
}

/** Reserve a transfer slot for this visitor, or null when over budget. */
function reserve(req) {
  const ip = visitor(req);
  const now = Date.now();
  let entry = usage.get(ip);
  if (!entry || now - entry.since > BUDGET_WINDOW_MS) {
    entry = { since: now, bytes: 0, streams: entry?.streams ?? 0 };
    usage.set(ip, entry);
  }
  if (entry.bytes >= BUDGET_BYTES || entry.streams >= MAX_STREAMS) return null;
  entry.streams++;
  let released = false;
  return {
    add(bytes) {
      entry.bytes += bytes;
      return entry.bytes <= BUDGET_BYTES;
    },
    release() {
      if (!released) entry.streams--;
      released = true;
    },
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of usage) if (entry.streams === 0 && now - entry.since > BUDGET_WINDOW_MS) usage.delete(ip);
}, 60_000).unref();

function down(req, res, url) {
  const slot = reserve(req);
  if (!slot) return send(res, 429, { error: 'limit' }, cors(req));
  res.on('close', () => slot.release());
  const size = Math.min(Math.max(Number(url.searchParams.get('bytes')) || 0, 0), MAX_BYTES);
  slot.add(size);
  res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(size), 'Cache-Control': 'no-store', ...cors(req) });
  let left = size;
  const write = () => {
    while (left > 0) {
      const part = left >= CHUNK.length ? CHUNK : CHUNK.subarray(0, left);
      left -= part.length;
      if (!res.write(part)) return res.once('drain', write);
    }
    res.end();
  };
  write();
}

function up(req, res) {
  const slot = reserve(req);
  if (!slot) {
    req.resume();
    return send(res, 429, { error: 'limit' }, cors(req));
  }
  res.on('close', () => slot.release());
  let bytes = 0;
  req.on('data', (chunk) => {
    bytes += chunk.length;
    if (bytes > MAX_BYTES || !slot.add(chunk.length)) req.destroy();
  });
  req.on('end', () => send(res, 200, { bytes }, cors(req)));
}

// ---------------------------------------------------------------- measure mode

const allowed = new BlockList();
allowed.addAddress('100.88.66.32'); // jp-server over Tailscale
allowed.addAddress('127.0.0.1');
allowed.addSubnet('10.0.0.0', 8); // jp's own containers (Docker bridge)
allowed.addSubnet('172.16.0.0', 12);

function callerAllowed(req) {
  const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  return isIP(ip) === 4 && allowed.check(ip, 'ipv4');
}

async function ping(target) {
  const out = await run('ping', [target.family === 6 ? '-6' : '-4', '-c', '4', '-i', '0.3', '-W', '2', '-n', target.address], 15_000);
  const times = [...out.matchAll(/time=([\d.]+)/g)].map((m) => Number(m[1]));
  const sent = Number(/(\d+) packets transmitted/.exec(out)?.[1] ?? 4);
  return { address: target.address, sent, received: times.length, times };
}

async function route(target) {
  // --json alone (not with -r, which switches back to the text report).
  const out = await run('mtr', [target.family === 6 ? '-6' : '-4', '--json', '-n', '-c', '3', target.address], 60_000);
  const hubs = JSON.parse(out).report.hubs.map((h) => ({ hop: h.count, host: h.host === '???' ? null : h.host, loss: h['Loss%'], avg: h.Avg, best: h.Best, worst: h.Wrst }));
  return { address: target.address, hubs };
}

const resolver = new Resolver({ timeout: 4_000, tries: 2 });
const DNS_TYPES = { A: 'resolve4', AAAA: 'resolve6', CNAME: 'resolveCname', MX: 'resolveMx', NS: 'resolveNs', TXT: 'resolveTxt' };

async function dnsQuery(name, type) {
  const method = DNS_TYPES[type];
  if (!method || !/^[a-z0-9._-]{1,253}$/i.test(name)) throw new Error('invalid');
  try {
    const answers = await resolver[method](name, type === 'A' || type === 'AAAA' ? { ttl: true } : undefined);
    const values = answers.map((a) => (typeof a === 'string' ? a : a.address ? a.address : a.exchange ? `${a.priority} ${a.exchange}` : Array.isArray(a) ? a.join('') : JSON.stringify(a)));
    return { name, type, values: values.sort(), ttl: answers[0]?.ttl ?? null };
  } catch (error) {
    if (error.code === 'ENODATA' || error.code === 'ENOTFOUND') return { name, type, values: [], ttl: null, rcode: error.code };
    throw error;
  }
}

// Fixed sizes include IP and ICMP headers. A missing echo is inconclusive.
async function sizes(target) {
  const v6 = target.family === 6;
  const replies = [];
  for (const bytes of [1280, 1400, 1492, 1500]) {
    const out = await run('ping', [v6 ? '-6' : '-4', '-M', 'do', '-s', String(bytes - (v6 ? 48 : 28)), '-c', '1', '-W', '1', '-n', target.address], 2500).catch(() => '');
    if (/1 (?:packets )?received/.test(out)) replies.push(bytes);
  }
  return { address: target.address, replies };
}

// Measure one TLS-verified HEAD at the root, without following redirects.
function web(target, name, method = 'HEAD') {
  const start = performance.now();
  return new Promise((resolve, reject) => {
    const req = httpsRequest({
      hostname: target.address, servername: name, method, agent: false,
      headers: { Host: name, 'User-Agent': 'net.aki.sh/1.0' }, signal: AbortSignal.timeout(8000),
    });
    let tls;
    let expires;
    req.once('socket', (s) => s.once('secureConnect', () => {
      tls = s.getProtocol();
      expires = s.getPeerCertificate().valid_to;
    }));
    req.once('error', reject);
    req.once('response', (res) => {
      res.destroy();
      resolve({ address: target.address, tls, expires, status: res.statusCode, ms: Math.round(performance.now() - start) });
    });
    req.end();
  });
}

async function measure(req, res, url) {
  if (!callerAllowed(req)) return send(res, 403, { error: 'forbidden' });
  if (running >= 4) return send(res, 429, { error: 'busy' });
  running++;
  try {
    const kind = url.pathname.split('/')[2];
    if (kind === 'clock' && REGION === 'jp') return send(res, 200, { region: REGION, ...(await remoteClocks(true)) });
    if (kind === 'dns') return send(res, 200, { region: REGION, ...(await dnsQuery(url.searchParams.get('name') ?? '', (url.searchParams.get('type') ?? 'A').toUpperCase())) });
    if (kind === 'leak') {
      const entry = leaks.get((url.searchParams.get('id') ?? '').toLowerCase());
      return send(res, 200, { resolvers: entry ? [...entry.resolvers].map(([ip, count]) => ({ ip, count })) : [] });
    }
    const target = await publicTarget(url.searchParams.get('host'), url.searchParams.get('family'));
    if (kind === 'mtu') return send(res, 200, { region: REGION, ...(await sizes(target)) });
    if (kind === 'web') {
      const name = url.searchParams.get('host');
      if (!/^[a-z0-9.-]+$/i.test(name) || isIP(name)) throw new Error('invalid');
      if (url.searchParams.get('monitor') === '1') {
        const reading = await web(target, name, 'GET').catch(() => ({ failed: true }));
        return send(res, 200, { region: REGION, ...reading, monitor: true });
      }
      return send(res, 200, { region: REGION, ...(await web(target, name)) });
    }
    if (kind === 'ping') return send(res, 200, { region: REGION, ...(await ping(target)) });
    if (kind === 'route') return send(res, 200, { region: REGION, ...(await route(target)) });
    return send(res, 404, { error: 'not_found' });
  } catch (error) {
    const known = ['invalid', 'no_address', 'blocked_address'];
    return send(res, known.includes(error.message) ? 400 : 502, { error: known.includes(error.message) ? error.message : error.code === 'ENOTFOUND' ? 'no_address' : 'measure_failed' });
  } finally {
    running--;
  }
}

// ---------------------------------------------------------------- DNS leak
//
// Only on us (LEAK_ZONE set): an authoritative server for LEAK_ZONE. A
// browser looks up <id>-<n>.LEAK_ZONE; whichever resolver it uses comes here
// to ask, and we note that resolver's address under <id>. Every name gets the
// same A answer (LEAK_ANSWER) with TTL 0, so nothing is cached.

const LEAK_ZONE = (process.env.LEAK_ZONE ?? '').toLowerCase();
const LEAK_ANSWER = process.env.LEAK_ANSWER ?? '';
const LEAK_NS = process.env.LEAK_NS ?? '';
const LEAK_PORT = Number(process.env.LEAK_PORT ?? 53);
const leaks = new Map(); // id -> { at, resolvers: Map<ip, count> }
const LEAK_MAX_IDS = 10_000; // a flood of random names cannot grow memory without bound

function readName(buf, offset) {
  const labels = [];
  for (let guard = 0; offset < buf.length && guard < 128; guard++) {
    const len = buf[offset];
    if (len === 0) return { name: labels.join('.'), end: offset + 1 };
    if (len > 63) throw new Error('bad_name');
    labels.push(buf.subarray(offset + 1, offset + 1 + len).toString('latin1'));
    offset += len + 1;
  }
  throw new Error('bad_name');
}

function answerDns(query, from) {
  if (query.length < 17) return null;
  const id = query.readUInt16BE(0);
  const { name, end } = readName(query, 12);
  const qtype = query.readUInt16BE(end);
  const lower = name.toLowerCase();
  const question = query.subarray(12, end + 4);
  const inZone = lower === LEAK_ZONE || lower.endsWith(`.${LEAK_ZONE}`);

  if (inZone && lower !== LEAK_ZONE) {
    const key = lower.slice(0, -(LEAK_ZONE.length + 1)).split(/[-.]/)[0];
    if (/^[a-z0-9]{8,32}$/.test(key)) {
      if (!leaks.has(key) && leaks.size >= LEAK_MAX_IDS) leaks.delete(leaks.keys().next().value);
      const entry = leaks.get(key) ?? { at: Date.now(), resolvers: new Map() };
      if (entry.resolvers.size < 50 || entry.resolvers.has(from)) entry.resolvers.set(from, (entry.resolvers.get(from) ?? 0) + 1);
      leaks.set(key, entry);
    }
  }

  const answers = [];
  const pointer = Buffer.from([0xc0, 0x0c]);
  if (inZone && qtype === 1 && LEAK_ANSWER) {
    const rdata = Buffer.from(LEAK_ANSWER.split('.').map(Number));
    answers.push(Buffer.concat([pointer, Buffer.from([0, 1, 0, 1, 0, 0, 0, 0, 0, 4]), rdata]));
  }
  if (inZone && lower === LEAK_ZONE && qtype === 2 && LEAK_NS) {
    const ns = Buffer.concat([...LEAK_NS.split('.').map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]);
    const head = Buffer.alloc(10);
    head.writeUInt16BE(2, 0);
    head.writeUInt16BE(1, 2);
    head.writeUInt32BE(300, 4);
    head.writeUInt16BE(ns.length, 8);
    answers.push(Buffer.concat([pointer, head, ns]));
  }
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0);
  // QR=1, AA=1 when it is our zone, RCODE 0 (NOERROR) or 5 (REFUSED) otherwise.
  header.writeUInt16BE(inZone ? 0x8400 : 0x8005, 2);
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(answers.length, 6);
  return Buffer.concat([header, question, ...answers]);
}

function startLeakServer() {
  const binds = (process.env.LEAK_BIND ?? '').split(',').filter(Boolean);
  for (const address of binds) {
    const udp = dgram.createSocket(isIP(address) === 6 ? 'udp6' : 'udp4');
    udp.on('message', (msg, rinfo) => {
      try {
        const reply = answerDns(msg, rinfo.address.replace(/^::ffff:/, ''));
        if (reply) udp.send(reply, rinfo.port, rinfo.address);
      } catch {
        // malformed query: ignore
      }
    });
    udp.on('error', (error) => console.error(`dns leak udp ${address}: ${error.message}`));
    udp.bind(LEAK_PORT, address);
    createTcpServer((socket) => {
      // Scanners often reset the connection; without a listener that ends the process.
      socket.on('error', () => socket.destroy());
      socket.setTimeout(5_000, () => socket.destroy());
      socket.once('data', (data) => {
        try {
          const length = data.readUInt16BE(0);
          const reply = answerDns(data.subarray(2, 2 + length), (socket.remoteAddress ?? '').replace(/^::ffff:/, ''));
          if (reply) socket.end(Buffer.concat([Buffer.from([reply.length >> 8, reply.length & 0xff]), reply]));
          else socket.destroy();
        } catch {
          socket.destroy();
        }
      });
    })
      .on('error', (error) => console.error(`dns leak tcp ${address}: ${error.message}`))
      .listen(LEAK_PORT, address);
  }
  // Forget results after ten minutes.
  setInterval(() => {
    for (const [key, entry] of leaks) if (Date.now() - entry.at > 600_000) leaks.delete(key);
  }, 60_000).unref();
  console.log(`dns leak zone ${LEAK_ZONE} on ${binds.join(', ')}`);
}

// ---------------------------------------------------------------- server

createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url ?? '/', 'http://agent');
  } catch {
    return send(res, 400, { error: 'bad_request' }); // e.g. "//"
  }
  if (MODE === 'measure') {
    if (url.pathname.startsWith('/measure/') && req.method === 'GET') return void measure(req, res, url);
    if (url.pathname === '/health') return send(res, 200, { ok: true, region: REGION });
    return send(res, 404, { error: 'not_found' });
  }
  if (req.method === 'OPTIONS') return send(res, 204, '', cors(req));
  if (url.pathname === '/ping') return send(res, 204, '', { ...cors(req), 'Timing-Allow-Origin': 'https://net.aki.sh' });
  if (url.pathname === '/down' && req.method === 'GET') return down(req, res, url);
  if (url.pathname === '/up' && req.method === 'POST') return up(req, res);
  if (url.pathname === '/') return send(res, 200, `net.aki.sh measuring point: ${REGION}\n`, { 'Content-Type': 'text/plain; charset=utf-8' });
  return send(res, 404, { error: 'not_found' });
}).listen(PORT, HOST, () => console.log(`agent ${MODE} ${REGION} on ${HOST}:${PORT}`));

if (MODE === 'measure' && LEAK_ZONE) startLeakServer();
