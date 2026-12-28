import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isoDate, parseWhois, whoisVerdict } from './whoisText.ts';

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

test('headings with their lines below: .eu, .gg, .it', () => {
  const eu = parseWhois('Domain: example.eu\nScript: LATIN\n\nRegistrant:\n        NOT DISCLOSED!\n        Visit www.eurid.eu for the web-based WHOIS.\n\nRegistrar:\n        Name: Example Inc.\n        Website: https://example.net/\n\nName servers:\n        ns1.example.net\n        ns2.example.net (192.0.2.1)\n\nPlease visit www.eurid.eu for more info.\n');
  assert.deepEqual([eu.registrar, eu.registrant, eu.nameServers], ['Example Inc.', null, ['ns1.example.net', 'ns2.example.net']]);
  const gg = parseWhois('Domain:\n     example.gg\n\nDomain Status:\n     Active\n\nRegistrant:\n     Example & Sons\n\nRegistrar:\n     Gandi SAS (http://www.gandi.net)\n\nRelevant dates:\n     Registered on 26th February 2015 at 22:52:30.894\n     Registry fee due on 26th February each year\n\nName servers:\n     a.example.net\n');
  assert.deepEqual([gg.registrar, gg.registrant, gg.registered, gg.expires, gg.status, gg.nameServers], ['Gandi SAS', 'Example & Sons', '2015-02-26', null, ['Active'], ['a.example.net']]);
  const it = parseWhois('Domain:             example.it\nStatus:             ok\nCreated:            1996-01-29 00:00:00\nExpire Date:        2027-08-05\n\nRegistrant\n  Organization:     Example S.p.A\n  Created:          2007-03-01 10:00:00\n\nRegistrar\n  Organization:     Tuo S.r.l.\n  Name:             TUO-REG\n\nNameservers\n  ns1.example.it\n');
  assert.deepEqual([it.registrar, it.registrant, it.registered, it.expires, it.nameServers], ['Tuo S.r.l.', 'Example S.p.A', '1996-01-29', '2027-08-05', ['ns1.example.it']]);
});

test('a contact\'s "State" is not the state of the domain, and a code is not a name', () => {
  const mx = parseWhois('Domain Name:       example.com.mx\nExpiration Date:   2027-02-23\n\nRegistrant:\n   Name:           Example\n   State:          California\n\nBilling Contact:\n   Name:           Someone\n   State:          Idaho\n\nName Servers:\n   DNS:            ns1.example.com\n');
  assert.deepEqual([mx.registrant, mx.status, mx.nameServers], ['Example', [], ['ns1.example.com']]);
  assert.equal(parseWhois('domain: example.at\nregistrant: NG8867695-NICAT\n\norganization: Example GmbH\n').registrant, 'Example GmbH');
  assert.equal(parseWhois('holder: mmr-171440\ncreated: 1999-06-07\n').registrant, null);
});

test('dates as registries write them', () => {
  for (const [text, day] of [['20030610 00:00:00', '2003-06-10'], ['13.05.2027', '2027-05-13'], ['16/08/2027 23:59:39', '2027-08-16'], ['14-07-2001', '2001-07-14'], ['2001-Aug-23.', '2001-08-23'], ['Mon Jan 1 1996', '1996-01-01'], ['31st October 2002 at 00:00', '2002-10-31'], ['DATA REDACTED', null], ['12.31.2027', null]] as const) assert.equal(isoDate(text), day, text);
});

test('not registered, registered, and no real answer are three things', () => {
  for (const free of ['Domain: nobody.de\nStatus: free\n', 'No match!!\n', 'Domain: nobody.eu\nStatus: AVAILABLE\n', 'The domain has not been registered.', 'NOT FOUND', 'Domain Name: nobody.pe\nDomain Status: No Object Found\n']) assert.equal(whoisVerdict(free), 'free', free);
  assert.equal(whoisVerdict('Domain: heise.de\nNserver: ns.heise.de 193.99.145.37\nStatus: connect\n'), 'registered');
  for (const unclear of ['Requests of this client are not permitted. Please use https://www.nic.ch/whois/ for queries.\n', '']) assert.equal(whoisVerdict(unclear), 'unclear');
});
