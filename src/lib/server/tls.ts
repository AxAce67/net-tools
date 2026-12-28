import { X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import { connect, type DetailedPeerCertificate, type PeerCertificate, type TLSSocket } from 'node:tls';
import { cached } from './guard';
import { assertPublic, safeLookup } from './safeNet';

// Opens a TLS connection the way a browser would (SNI = the host name) and
// reports the certificate chain, whether it validates, and which protocol
// versions the server accepts.

type Cert = {
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  daysLeft: number;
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

function describeCert(cert: PeerCertificate): Cert {
  const name = (part: Record<string, string | string[]> | undefined) => (part ? String(part.CN ?? part.O ?? Object.values(part)[0] ?? '') : '');
  const key = cert as PeerCertificate & { asn1Curve?: string; bits?: number; pubkey?: Buffer };
  return {
    subject: name(cert.subject as unknown as Record<string, string>),
    issuer: name(cert.issuer as unknown as Record<string, string>),
    validFrom: new Date(cert.valid_from).toISOString(),
    validTo: new Date(cert.valid_to).toISOString(),
    daysLeft: Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / 86_400_000),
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

function handshake(host: string, port: number, version?: TlsVersion) {
  return new Promise<TLSSocket>((resolve, reject) => {
    const socket = connect({
      host,
      port,
      // SNI carries names only; for an IP address Node checks the certificate against `host`.
      ...(isIP(host) ? {} : { servername: host }),
      lookup: safeLookup,
      rejectUnauthorized: false,
      ALPNProtocols: ['h2', 'http/1.1'],
      timeout: 8_000,
      ...(version ? { minVersion: version, maxVersion: version, ciphers: 'DEFAULT@SECLEVEL=0' } : {}),
    });
    socket.once('secureConnect', () => resolve(socket));
    socket.once('timeout', () => socket.destroy(new Error('timeout')));
    socket.once('error', reject);
  });
}

async function inspect(host: string, port = 443) {
  await assertPublic(host);
  const socket = await handshake(host, port);
  try {
    const leaf = socket.getPeerCertificate(true) as DetailedPeerCertificate;
    const chain: Cert[] = [];
    const seen = new Set<string>();
    for (let cert: DetailedPeerCertificate | undefined = leaf; cert && !seen.has(cert.fingerprint256); cert = cert.issuerCertificate) {
      seen.add(cert.fingerprint256);
      chain.push(describeCert(cert));
    }
    const cipher = socket.getCipher();
    const exchange = socket.getEphemeralKeyInfo() as { name?: string; type?: string } | null;
    const result = {
      host,
      port,
      address: socket.remoteAddress ?? null,
      authorized: socket.authorized,
      authorizationError: socket.authorized ? null : String(socket.authorizationError ?? ''),
      protocol: socket.getProtocol(),
      cipher: cipher?.standardName ?? cipher?.name ?? null,
      alpn: socket.alpnProtocol || null,
      keyExchange: exchange?.name ?? exchange?.type ?? null,
      chain,
    };
    const versions = await Promise.all(
      TLS_VERSIONS.map(async (version) => {
        try {
          const connection = await handshake(host, port, version);
          const used = connection.getCipher();
          connection.destroy();
          return [version, used?.standardName ?? used?.name ?? ''] as const;
        } catch {
          return [version, null] as const;
        }
      }),
    );
    return {
      ...result,
      versions: Object.fromEntries(versions.map(([version, used]) => [version, used !== null])) as Record<TlsVersion, boolean>,
      ciphers: Object.fromEntries(versions) as Record<TlsVersion, string | null>,
    };
  } finally {
    socket.destroy();
  }
}

/** The SSL tool, the domain check and the site stack all ask this, often one after another: keep it for a minute. */
export function inspectTls(host: string) {
  return cached(`ssl:${host}`, 60_000, () => inspect(host));
}

export type SslData = Awaited<ReturnType<typeof inspect>>;
