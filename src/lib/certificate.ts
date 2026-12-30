import 'reflect-metadata';
import { X509Certificate, SubjectAlternativeNameExtension } from '@peculiar/x509';

export const maxCertificateBytes = 512 * 1024;

export async function inspectCertificates(input: string | ArrayBuffer) {
  if ((typeof input === 'string' ? input.length : input.byteLength) > maxCertificateBytes) throw Error('size');
  const pem = typeof input === 'string' ? input : new Uint8Array(input)[0] === 48 ? null : new TextDecoder().decode(input);
  const blocks = pem === null ? [input] : (pem.match(/-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----/g) ?? []);
  if (!blocks.length || blocks.length > 16 || (pem !== null && blocks.join('').replace(/\s/g, '') !== pem.replace(/\s/g, '')))
    throw Error('invalid');
  return Promise.all(
    blocks.map(async (raw) => {
      const cert = new X509Certificate(raw, { berOptions: { maxDepth: 48, maxNodes: 12000, maxContentLength: maxCertificateBytes } });
      if (typeof raw !== 'string' && cert.rawData.byteLength !== raw.byteLength) throw Error('invalid');
      const fingerprint = globalThis.crypto?.subtle
        ? Array.from(new Uint8Array(await cert.getThumbprint('SHA-256')), (n) => n.toString(16).padStart(2, '0'))
            .join(':')
            .toUpperCase()
        : null;
      const names = cert.getExtension(SubjectAlternativeNameExtension)?.names.items.map((n) => n.type + ' · ' + n.value) ?? [];
      const key = cert.publicKey.algorithm as KeyAlgorithm & { modulusLength?: number; namedCurve?: string };
      const from = cert.notBefore.getTime(),
        to = cert.notAfter.getTime();
      if (!Number.isFinite(from) || !Number.isFinite(to)) throw Error('invalid');
      return {
        subject: cert.subject,
        issuer: cert.issuer,
        serial: cert.serialNumber,
        from,
        to,
        names,
        fingerprint,
        signature: [cert.signatureAlgorithm.name, cert.signatureAlgorithm.hash?.name].filter(Boolean).join(' · '),
        key: [key.name, key.modulusLength ? key.modulusLength + ' bit' : key.namedCurve].filter(Boolean).join(' · '),
      };
    }),
  );
}
