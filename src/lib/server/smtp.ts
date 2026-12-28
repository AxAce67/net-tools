import { doh, mustWork, mxOf, only } from './dns';
import { cached } from './guard';
import { resolvePublic } from './safeNet';

// Asks a domain's mail servers whether they encrypt, the way another mail
// server would, up to the point where a message would begin. No sender, no
// recipient and no message is ever given, and only hosts from MX records are
// asked. This server cannot open port 25 to the Internet (its provider closes
// it), so agent/smtp-probe does the talking on two machines that can.

const SERVERS_MAX = 4;
// In the private network, like the measuring agents: Singapore, then Amsterdam.
// They answer only this server; SMTP_PROBES names others for work on a local copy.
const PROBES = process.env.SMTP_PROBES?.split(',') ?? ['http://100.76.90.6:8091', 'http://100.119.203.92:8091'];
// Some servers let strangers wait for the greeting, to put off spam programs.
const ANSWER_S = 20;
// Large mail servers that always answer at once. If neither does, the fault is on our side.
const KNOWN_GOOD = ['gmail-smtp-in.l.google.com', 'mx1.mail.yahoo.co.jp'];
const KNOWN_GOOD_S = 5;

type Talk = {
  /** `unknown`: it did not answer us, which does not prove that it is down. */
  state: 'encrypted' | 'plain' | 'broken_tls' | 'unknown';
  protocol: string | null;
  /** Null without encryption. Most senders accept any certificate, unless MTA-STS or DANE says otherwise. */
  certificate: { trusted: boolean; error: string | null; issuer: string; validTo: string } | null;
};
type Server = Talk & { host: string; dane: boolean | null };

const NO_ANSWER: Talk = { state: 'unknown', protocol: null, certificate: null };

/** The probes have IPv4 only. Null when the name has no public IPv4 address. */
const ipv4Of = (host: string) => resolvePublic(host).then((all) => all.find((a) => a.family === 4)?.address ?? null, () => null);

/** One probe's answer about one server; throws when the probe itself does not answer or has done enough for this hour. */
async function ask(probe: string, host: string, address: string, seconds: number): Promise<Talk> {
  const response = await fetch(`${probe}/check?${new URLSearchParams({ host, address, wait: String(seconds) })}`, { signal: AbortSignal.timeout((seconds + 3) * 1000), cache: 'no-store' });
  if (!response.ok) throw new Error('probe_failed');
  return response.json();
}

/** Is the probe running, and can it still reach mail servers? Otherwise every domain would look unreachable. */
async function works(probe: string): Promise<boolean> {
  const test = async (host: string) => {
    const address = await ipv4Of(host);
    if (!address || (await ask(probe, host, address, KNOWN_GOOD_S)).state === 'unknown') throw new Error('no_answer');
    return true;
  };
  return Promise.any(KNOWN_GOOD.map(test)).catch(() => false);
}

/** A probe that works is believed for five minutes; one that does not is tried again after one. */
const usable = (probe: string) =>
  cached(`smtp-probe:${probe}`, 60_000, () =>
    cached(`smtp-probe-ok:${probe}`, 5 * 60_000, async () => {
      // Failures are not cached here, only for the minute above.
      if (!(await works(probe))) throw new Error('down');
      return true;
    }).catch(() => false),
  );

async function talk(host: string): Promise<Talk> {
  const address = await ipv4Of(host);
  if (!address) return NO_ANSWER;
  for (const probe of PROBES) {
    if (!(await usable(probe))) continue;
    try {
      return await ask(probe, host, address, ANSWER_S);
    } catch {
      // The other one may still answer.
    }
  }
  throw new Error('smtp_unavailable');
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
