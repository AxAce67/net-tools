import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crlUrls, isRevoked } from './der.ts';

// Made with openssl: a certificate with serial 0x1234, an empty CRL and one that revokes it.
const der = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));
const CERT = der('MIIBazCCARGgAwIBAgICEjQwCgYIKoZIzj0EAwIwDzENMAsGA1UEAwwEdGVzdDAeFw0yNjEyMjgxMzU3MDRaFw0zNjEyMjUxMzU3MDRaMA8xDTALBgNVBAMMBHRlc3QwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASNgSHnors39OWnJQ1BIDoow10DxxaoLXcvPDAnMdfI1v/BX8NLLnGJo4nEUHbo3pPi7E2FuZ5D+HEcvjmCvZmeo10wWzAdBgNVHQ4EFgQUltYEFzdDQd5Wm2IddRtXP2XQE1wwDwYDVR0TAQH/BAUwAwEB/zApBgNVHR8EIjAgMB6gHKAahhhodHRwOi8vY3JsLmV4YW1wbGUvYS5jcmwwCgYIKoZIzj0EAwIDSAAwRQIhANRj7wHILUwoik3utvQlgpkB2en0oZJ1j0Fs3N40zhAlAiA9zervTyBgUBxpxD88cXFiG0mJ7YDniaBGHyi4meGiqQ==');
const EMPTY = der('MIGmME4CAQEwCgYIKoZIzj0EAwIwDzENMAsGA1UEAwwEdGVzdBcNMjYxMjI4MTM1NzA0WhcNMjcwMTI3MTM1NzA0WqAOMAwwCgYDVR0UBAMCAQEwCgYIKoZIzj0EAwIDSAAwRQIhAIXL4qmoonbufISrD4OP62J19qbzQX9gbYfF1XyIYT05AiAKaCQn2M4uf0kgXoa1JIaT3Lvje53uWMLr3uU6F9OjgQ==');
const CRL = der('MIG8MGUCAQEwCgYIKoZIzj0EAwIwDzENMAsGA1UEAwwEdGVzdBcNMjYxMjI4MTM1NzA0WhcNMjcwMTI3MTM1NzA0WjAVMBMCAhI0Fw0yNjEyMjgxMzU3MDRaoA4wDDAKBgNVHRQEAwIBAjAKBggqhkjOPQQDAgNHADBEAiBAoWtklDrLZInLwpG9dP6AaGh465JMC8Qzk9JrOxRNfgIgedmJmhZpydq0o5myVA8LOrfNeAbrCTxHxwvkubQcJ3w=');
const MADE = 1798466224_000;

test('the address of the revocation list is read from a certificate', () => {
  assert.deepEqual(crlUrls(CERT), ['http://crl.example/a.crl']);
});

test('a serial number is found in a revocation list', () => {
  assert.equal(isRevoked(CRL, '1234', MADE), true);
  assert.equal(isRevoked(CRL, '001234', MADE), true);
  assert.equal(isRevoked(CRL, '1235', MADE), false);
  assert.equal(isRevoked(EMPTY, '1234', MADE), false);
});

test('an outdated or damaged list gives no answer', () => {
  assert.equal(isRevoked(CRL, '1234', MADE + 40 * 86_400_000), null);
  assert.throws(() => isRevoked(CRL.subarray(0, 60), '1234', MADE));
});
