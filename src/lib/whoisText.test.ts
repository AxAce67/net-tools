import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isRegistered, parseWhois } from './whoisText.ts';

test('the usual "Name: value" layout', () => {
  const w = parseWhois(`Domain Name: example.sh\r
Creation Date: 2025-11-15T10:00:00Z\r
Registry Expiry Date: 2027-11-15T10:00:00Z\r
Registrar: Example Registrar, Inc.\r
Domain Status: clientTransferProhibited https://icann.org/epp#clientTransferProhibited\r
Name Server: NS1.EXAMPLE.NET\r
Name Server: ns2.example.net.\r
>>> Last update of WHOIS database: 2026-12-28T00:00:00Z <<<`);
  assert.deepEqual(w, { registrar: 'Example Registrar, Inc.', registrant: null, registered: '2025-11-15', expires: '2027-11-15', updated: null, status: ['clientTransferProhibited'], nameServers: ['ns1.example.net', 'ns2.example.net'] });
});

test('JPRS, a .jp name', () => {
  const w = parseWhois(`[ JPRS database provides information on network administration. ]
[Domain Name]                   EXAMPLE.JP
[Registrant]                    Example Corporation
[Name Server]                   ns1.example.jp
[Signing Key]
[Created on]                    2001/06/11
[Expires on]                    2027/06/30
[Status]                        Active
[Last Updated]                  2026/09/02 10:05:37 (JST)`);
  assert.deepEqual([w.registrant, w.registered, w.expires, w.updated, w.status, w.nameServers], ['Example Corporation', '2001-06-11', '2027-06-30', '2026-09-02', ['Active'], ['ns1.example.jp']]);
});

test('JPRS, a co.jp name: the end date is in the state', () => {
  const w = parseWhois(`a. [Domain Name]                EXAMPLE.CO.JP
g. [Organization]               Example Co.,Ltd.
p. [Name Server]                ns1.example.co.jp
[State]                         Connected (2027/01/31)
[Registered Date]               2001/01/22`);
  assert.deepEqual([w.registrant, w.expires, w.registered, w.nameServers], ['Example Co.,Ltd.', '2027-01-31', '2001-01-22', ['ns1.example.co.jp']]);
});

test('answers about names nobody registered', () => {
  assert.equal(isRegistered(parseWhois('Domain: nobody.de\nStatus: free\n')), false);
  assert.equal(isRegistered(parseWhois('No match!!\n')), false);
  assert.equal(isRegistered(parseWhois('Domain: heise.de\nNserver: ns.heise.de 193.99.145.37\nStatus: connect\n')), true);
});
