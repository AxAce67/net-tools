import { X509Certificate } from 'node:crypto';

export function certificateLink(raw: Buffer, issuerRaw: Buffer | undefined) {
  try {
    const cert = new X509Certificate(raw);
    const issuer = issuerRaw ? new X509Certificate(issuerRaw) : cert;
    const matches = cert.checkIssued(issuer) && cert.verify(issuer.publicKey);
    // A missing issuer is common when the peer omits the trust anchor.
    // A self-signature does not establish trust.
    if (!issuerRaw) return matches ? 'selfSigned' : 'unavailable';
    return matches ? 'verified' : 'mismatch';
  } catch {
    return 'unavailable';
  }
}
