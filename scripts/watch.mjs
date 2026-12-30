// Run from cron on your own machine. stdout contains only changes.
// Use a private state directory. Never interpolate event text into a shell.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { domainName } from '../src/lib/expiry.ts';
import { report, watches, sample as reading } from '../src/lib/watch.ts';
const host = domainName(process.argv[2] || '');
if (!host) throw Error('Usage: node --experimental-strip-types scripts/watch.mjs example.org');
const dir = process.env.NET_WATCH_DIR || join(homedir(), '.net-aki-watch');
await mkdir(dir, { recursive: true, mode: 0o700 });
const path = join(dir, host + '.json');
const old = await readFile(path, 'utf8').catch((e) => {
  if (e.code === 'ENOENT') return '[]';
  throw e;
});
const log = watches(old)[0]?.log || [];
const last = log[0];
async function load(tool) {
  try {
    const res = await fetch('https://net.aki.sh/api/v1/' + tool + '?q=' + encodeURIComponent(host), {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (res.ok) return (await res.json()).data;
  } catch {
    /* handled as an unavailable sample */
  }
  return null;
}
const [dns, whois, ssl] = await Promise.all(['dns', 'whois', 'ssl'].map(load));
const sample = reading(dns, whois, ssl, last);
const events = report(last, sample);
const tmp = path + '.' + process.pid;
await writeFile(tmp, JSON.stringify([{ host, log: [sample, ...log].slice(0, 12) }]), { mode: 0o600, flag: 'wx' });
await rename(tmp, path);
if (events.length) console.log(JSON.stringify({ host, at: new Date(sample.time), events }));
if (sample.errors.includes('DNS') || sample.errors.includes('TLS')) process.exitCode = 1;
