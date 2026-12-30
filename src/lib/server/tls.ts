import { X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import { connect, type DetailedPeerCertificate, type PeerCertificate, type TLSSocket } from 'node:tls';
import { crlUrls, isRevoked } from '@/lib/der';
import { certificateLink } from './certPath';
import { diagnosticRequest } from './cache';
import { assertPublic, discard, readBytes, safeFetch, safeLookup } from './safeNet';

// Opens a TLS connection the way a browser would (SNI = the host name) and
// reports the certificate chain, whether it validates, and which protocol
// versions the server accepts.

type Cert = {
  subject: string;
  link: ReturnType<typeof certificateLink>;
  validity: 'future' | 'expired' | 'current';
  issuer: string;
  /** The company behind the issuer: "Let's Encrypt" for "YE1". */
  authority: string | null;
  validFrom: string;
  validTo: string;
  daysLeft: number;
  /** Should have been renewed by now: two weeks before the end, sooner for certificates that live only days. */
  endsSoon: boolean;
  san: string[];
  serial: string;
  fingerprint256: string;
  keyType: string;
  /** Organization and country the certificate names, if any: a CA checked them (OV/EV); otherwise only the domain was checked (DV). */
  organization: string | null;
  country: string | null;
  signature: string | null;
};

const one = (value: string | string[] | undefined) => [value].flat()[0] ?? null;

function signatureOf(raw: Buffer): string | null {
  try {
    // Newer than Node's type definitions.
    return (new X509Certificate(raw) as X509Certificate & { signatureAlgorithm?: string }).signatureAlgorithm ?? null;
  } catch {
    return null;
  }
}

const CRL_LIMIT = 10 * 1024 * 1024;

/** Has the authority taken the certificate back? Null when its list could not be read. */
async function revoked(cert: PeerCertificate): Promise<boolean | null> {
  try {
    const [url] = crlUrls(cert.raw);
    if (!url) return null;
    const response = await safeFetch(new URL(url), { timeoutMs: 6_000 });
    if (!response.ok) {
      await discard(response);
      return null;
    }
    const list = await readBytes(response, CRL_LIMIT);
    return list.length < CRL_LIMIT ? isRevoked(list, cert.serialNumber) : null;
  } catch {
    return null;
  }
}

function describeCert(cert: DetailedPeerCertificate, now: number): Cert {
  const [from, to] = [new Date(cert.valid_from).getTime(), new Date(cert.valid_to).getTime()];
  const name = (part: Record<string, string | string[]> | undefined) => (part ? String(part.CN ?? part.O ?? Object.values(part)[0] ?? '') : '');
  const key = cert as PeerCertificate & { asn1Curve?: string; bits?: number; pubkey?: Buffer };
  return {
    link: certificateLink(cert.raw, cert.issuerCertificate?.fingerprint256 === cert.fingerprint256 ? undefined : cert.issuerCertificate?.raw),
    validity: now < from ? 'future' : now > to ? 'expired' : 'current',
    subject: name(cert.subject as unknown as Record<string, string>),
    issuer: name(cert.issuer as unknown as Record<string, string>),
    authority: one(cert.issuer?.O),
    validFrom: new Date(from).toISOString(),
    validTo: new Date(to).toISOString(),
    daysLeft: Math.floor((to - now) / 86_400_000),
    endsSoon: to - now < Math.min(14 * 86_400_000, (to - from) / 4),
    san: (cert.subjectaltname ?? '').split(', ').filter(Boolean).map((s) => s.replace(/^DNS:/, '')),
    serial: cert.serialNumber,
    fingerprint256: cert.fingerprint256,
    organization: one(cert.subject?.O),
    country: one(cert.subject?.C),
    signature: signatureOf(cert.raw),
    keyType: key.asn1Curve ? `EC ${key.asn1Curve}` : key.bits ? `RSA ${key.bits}` : '',
  };
}

const TLS_VERSIONS = ['TLSv1.3', 'TLSv1.2', 'TLSv1.1', 'TLSv1'] as const;
type TlsVersion = (typeof TLS_VERSIONS)[number];

/** Key exchange that a future quantum computer could not undo. */
const POST_QUANTUM = 'X25519MLKEM768';

const stapled = new WeakSet<TLSSocket>();

function handshake(host: string, port: number, version?: TlsVersion, ecdhCurve?: string) {
  return new Promise<TLSSocket>((resolve, reject) => {
    const socket = connect({
      host,
      port,
      // SNI carries names only; for an IP address Node checks the certificate against `host`.
      ...(isIP(host) ? {} : { servername: host }),
      lookup: safeLookup,
      ...(!version ? { requestOCSP: true } : {}),
      rejectUnauthorized: false,
      ALPNProtocols: ['h2', 'http/1.1'],
      timeout: 8_000,
      ...(ecdhCurve ? { ecdhCurve } : {}),
      ...(version ? { minVersion: version, maxVersion: version, ciphers: 'DEFAULT@SECLEVEL=0' } : {}),
    });
    socket.once('OCSPResponse', (response) => { if (response?.length) stapled.add(socket); });
    socket.once('secureConnect', () => resolve(socket));
    socket.once('timeout', () => socket.destroy(new Error('timeout')));
    socket.once('error', reject);
  });
}

/** The cipher used with one version, or how the server turned it down; no answer at all says nothing about the version. */
async function cipherFor(host: string, port: number, version: TlsVersion): Promise<string> {
  try {
    const connection = await handshake(host, port, version);
    const used = connection.getCipher();
    connection.destroy();
    return used?.standardName ?? used?.name ?? '';
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    return message === 'timeout' ? 'silent' : code === 'ECONNRESET' ? 'reset' : 'refused';
  }
}

/** Does the server agree when nothing but the post-quantum exchange is offered? Null when it did not say. */
async function postQuantum(host: string, port: number): Promise<boolean | null> {
  try {
    (await handshake(host, port, 'TLSv1.3', POST_QUANTUM)).destroy();
    return true;
  } catch (error) {
    // Turned down with a TLS alert; a cut or silent connection says nothing.
    return /^ERR_SSL/.test((error as NodeJS.ErrnoException).code ?? '') ? false : null;
  }
}

export async function inspectTls(host: string) {
  const port = 443;
  await assertPublic(host);
  // Some servers drop a connection now and then: one more try before calling it down.
  const socket = await handshake(host, port).catch(() => handshake(host, port));
  try {
    const leaf = socket.getPeerCertificate(true) as DetailedPeerCertificate;
    const chain: Cert[] = [];
    const seen = new Set<string>();
    const now = Date.now();
    for (let cert: DetailedPeerCertificate | undefined = leaf; cert && !seen.has(cert.fingerprint256); cert = cert.issuerCertificate) {
      seen.add(cert.fingerprint256);
      chain.push(describeCert(cert, now));
    }
    const cipher = socket.getCipher();
    const exchange = socket.getEphemeralKeyInfo() as { name?: string; type?: string } | null;
    const result = {
      host,
      port,
      address: socket.remoteAddress ?? null,
      authorized: socket.authorized,
      ocspStapled: stapled.has(socket),
      authorizationError: socket.authorized ? null : String(socket.authorizationError ?? ''),
      protocol: socket.getProtocol(),
      cipher: cipher?.standardName ?? cipher?.name ?? null,
      alpn: socket.alpnProtocol || null,
      keyExchange: exchange?.name ?? exchange?.type ?? null,
      chain,
    };
    const revocation = socket.authorized ? revoked(leaf) : null;
    const versions = await Promise.all(TLS_VERSIONS.map(async (version) => [version, await cipherFor(host, port, version)] as [TlsVersion, string]));
    // Some servers cut off several connections at once, which looks like a refusal: ask those again, one by one.
    for (const entry of versions) if (entry[1] === 'reset') entry[1] = await cipherFor(host, port, entry[0]);
    const quantum = versions[0][1] === 'refused' ? false : await postQuantum(host, port);
    return {
      ...result,
      // Node has no name for the exchange when it is a post-quantum one.
      keyExchange: result.keyExchange ?? (quantum && result.protocol === 'TLSv1.3' ? POST_QUANTUM : null),
      postQuantum: quantum,
      revoked: await revocation,
      versions: Object.fromEntries(versions.map(([version, used]) => [version, used === 'silent' ? null : used !== 'refused' && used !== 'reset'])) as Record<TlsVersion, boolean | null>,
      ciphers: Object.fromEntries(versions) as Record<TlsVersion, string>, // only meaningful for the versions accepted
    };
  } finally {
    socket.destroy();
  }
}

export type SslData = Awaited<ReturnType<typeof inspectTls>>;

/** Composite checks reuse the same domain result as the standalone SSL tool. */
export function domainTls(domain: string): Promise<SslData> {
  return diagnosticRequest('ssl', { query: { kind: 'domain', domain }, target: domain, options: {} }, () => inspectTls(domain)).result;
}
