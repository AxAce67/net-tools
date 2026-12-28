import { connect as connectTcp, type Socket } from 'node:net';
import { connect as connectTls, type TLSSocket } from 'node:tls';
import { doh, mustWork, mxOf, only } from './dns';
import { cached } from './guard';
import { assertPublic, safeLookup } from './safeNet';

// Talks to a domain's mail servers the way another mail server would, up to
// the point where a message would begin: greeting, EHLO, STARTTLS. No sender,
// no recipient and no message is ever given. Port 25 is opened only to hosts
// from the domain's MX records.

const SERVERS_MAX = 4;
const OUR_NAME = 'net.aki.sh';
// Some servers let strangers wait for the greeting, to put off spam programs.
const ANSWER_MS = 20_000;
const REPLY_MAX = 16_384;

/** The next whole reply: its code and its lines ("250-…" goes on, "250 …" is the last). */
function reply(socket: Socket): Promise<{ code: number; lines: string[] }> {
  return new Promise((resolve, reject) => {
    let text = '';
    const done = (finish: () => void) => {
      socket.off('data', onData).off('error', onError).off('close', onClose);
      finish();
    };
    const onData = (chunk: Buffer) => {
      text += chunk.toString('latin1');
      const last = /^(\d{3})(?: .*)?\r?\n$/m.exec(text.slice(text.lastIndexOf('\n', text.length - 2) + 1));
      if (last) done(() => resolve({ code: Number(last[1]), lines: text.trim().split(/\r?\n/).map((line) => line.slice(4)) }));
      else if (text.length > REPLY_MAX) done(() => reject(new Error('not_smtp')));
    };
    const onError = (error: Error) => done(() => reject(error));
    const onClose = () => done(() => reject(new Error('closed')));
    socket.on('data', onData).on('error', onError).on('close', onClose);
  });
}

function say(socket: Socket, line: string) {
  const answer = reply(socket);
  socket.write(`${line}\r\n`);
  return answer;
}

function encrypt(socket: Socket, host: string): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const secure = connectTls({ socket, host, servername: host, rejectUnauthorized: false }, () => resolve(secure));
    secure.once('error', reject);
  });
}

type Server = {
  host: string;
  /** `unknown`: it did not answer us, which does not prove that it is down. */
  state: 'encrypted' | 'plain' | 'broken_tls' | 'unknown';
  protocol: string | null;
  /** Null without encryption. Most senders accept any certificate, unless MTA-STS or DANE says otherwise. */
  certificate: { trusted: boolean; error: string | null; issuer: string; validTo: string } | null;
  dane: boolean | null;
};

async function talk(host: string): Promise<Omit<Server, 'host' | 'dane'>> {
  const nothing = { protocol: null, certificate: null };
  let socket: Socket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let greeted = false;
  let upgrading = false;
  try {
    await assertPublic(host);
    socket = connectTcp({ host, port: 25, lookup: safeLookup });
    const open = socket;
    // Whatever step it is at; the pending read then fails.
    timer = setTimeout(() => open.destroy(new Error('timeout')), ANSWER_MS);
    if ((await reply(open)).code !== 220) return { state: 'unknown', ...nothing };
    const hello = await say(open, `EHLO ${OUR_NAME}`);
    if (hello.code !== 250) return { state: 'unknown', ...nothing };
    greeted = true;
    if (!hello.lines.some((line) => /^STARTTLS\b/i.test(line))) return { state: 'plain', ...nothing };
    if ((await say(open, 'STARTTLS')).code !== 220) return { state: 'broken_tls', ...nothing };
    upgrading = true;
    const secure = await encrypt(open, host);
    const cert = secure.getPeerCertificate();
    const issuer = cert.issuer as unknown as Record<string, string | string[]> | undefined;
    const result = {
      state: 'encrypted' as const,
      protocol: secure.getProtocol(),
      certificate: {
        trusted: secure.authorized,
        error: secure.authorized ? null : String(secure.authorizationError ?? ''),
        issuer: String(issuer?.CN ?? issuer?.O ?? ''),
        validTo: new Date(cert.valid_to).toISOString(),
      },
    };
    secure.end('QUIT\r\n');
    return result;
  } catch (error) {
    const slow = (error as Error).message === 'timeout';
    return { state: greeted && upgrading && !slow ? 'broken_tls' : 'unknown', ...nothing };
  } finally {
    clearTimeout(timer);
    // Errors after the answer (a peer that hangs up on QUIT) say nothing more.
    socket?.on('error', () => {}).destroy();
  }
}

/** Does the server's name carry a DANE record for port 25? Senders ignore unsigned ones (no DNSSEC). Null when that could not be asked. */
async function hasDane(host: string): Promise<boolean | null> {
  try {
    const result = await doh(`_25._tcp.${host}`, 'TLSA');
    return result.status === 0 ? result.ad && only(result, 'TLSA').length > 0 : result.status === 3 ? false : null;
  } catch {
    return null;
  }
}

/** The same provider's servers serve many domains: remember each for a while. */
const inspect = (host: string) =>
  cached(`smtp:${host}`, 10 * 60_000, async (): Promise<Server> => {
    const [state, dane] = await Promise.all([talk(host), hasDane(host)]);
    return { host, ...state, dane };
  });

export async function checkSmtp(domain: string) {
  await mustWork(domain);
  const mx = await mxOf(domain);
  if (mx.length === 1 && mx[0].host === '') throw new Error('no_mail');
  // Without MX, mail goes to the domain's own address.
  const hosts = mx.length ? [...new Set(mx.map((m) => m.host).filter(Boolean))] : [domain];
  return { domain, total: hosts.length, servers: await Promise.all(hosts.slice(0, SERVERS_MAX).map(inspect)) };
}

export type SmtpData = Awaited<ReturnType<typeof checkSmtp>>;
