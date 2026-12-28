import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ja } from '../i18n/ja.ts';
import type { SmtpData } from './server/smtp.ts';
import { smtpVerdict } from './verdicts.ts';

type Server = SmtpData['servers'][number];
const s = ja.lookup.smtp;
const server = (state: Server['state'], trusted = true): Server => ({ host: 'mx.example', state, protocol: null, dane: null, certificate: state === 'encrypted' ? { trusted, error: null, issuer: '', validTo: '' } : null });

test('mail servers: "encrypted" only when every server was seen to be', () => {
  assert.deepEqual(smtpVerdict([server('encrypted')], s), { tone: 'good', headline: s.allGood });
  assert.equal(smtpVerdict([server('encrypted'), server('unknown')], s).tone, 'neutral');
  assert.equal(smtpVerdict([server('encrypted', false), server('unknown')], s).headline, s.goodButCertificate);
  assert.equal(smtpVerdict([server('encrypted'), server('plain')], s).tone, 'warn');
  assert.equal(smtpVerdict([server('unknown')], s).headline, s.nobody);
});
