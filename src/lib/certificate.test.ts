import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rootCertificates } from 'node:tls';
import { X509Certificate } from 'node:crypto';
import { inspectCertificates, maxCertificateBytes } from './certificate.ts';

test('local PEM bundles and DER give the same identity as Node', async () => {
  const pem = rootCertificates[0];
  const native = new X509Certificate(pem);
  const [a, b] = await inspectCertificates(pem + '\n' + pem);
  const [der] = await inspectCertificates(Uint8Array.from(native.raw).buffer);
  assert.equal(a.fingerprint, native.fingerprint256);
  assert.deepEqual(a, b);
  assert.deepEqual(a, der);
});
test('reject private keys, unexpected trailers and oversized inputs', async () => {
  for (const value of [
    '-----BEGIN PRIVATE KEY-----',
    rootCertificates[0] + 'garbage',
    new ArrayBuffer(maxCertificateBytes + 1),
    rootCertificates[0].repeat(17),
  ])
    await assert.rejects(inspectCertificates(value));
});
