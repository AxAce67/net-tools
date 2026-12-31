#!/usr/bin/env node
// Node 20+. Use NET_MONITOR_KEY only for the private summary endpoint.
const [method, q, asn] = process.argv.slice(2);
const methods = ['ip', 'ipinfo', 'dns', 'dnssec', 'ssl', 'http', 'whois', 'bgp', 'rpki', 'summary', 'observations'];
if (!methods.includes(method) || (!['ip', 'summary', 'observations'].includes(method) && !q)) {
  console.error('node net-tools.mjs <' + methods.join('|') + '> [query] [asn]');
  process.exit(method === '--help' ? 0 : 1);
}
const summary = method === 'summary';
const path = summary ? 'monitor/summary' : method === 'observations' ? method : 'v1/' + method;
const url = new URL('/api/' + path, 'https://net.aki.sh');
if (path.startsWith('v1/') && method !== 'ip') url.searchParams.set('q', q);
if (method === 'rpki' && asn) url.searchParams.set('asn', asn);
if (summary && !process.env.NET_MONITOR_KEY) throw Error('Set NET_MONITOR_KEY');
const res = await fetch(url, {
  redirect: 'error',
  signal: AbortSignal.timeout(35000),
  headers: summary ? { Authorization: 'Bearer ' + process.env.NET_MONITOR_KEY } : {},
});
if (!res.ok) process.exitCode = 1;
console.log(JSON.stringify(await res.json(), null, 2));
