import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { measure } from '../src/lib/server/monitor/probes';
import { resolvePublic } from '../src/lib/server/safeNet';
import { type Checks, decision } from '../src/lib/monitor';
import { dueJobs, type StandbyJob, type StandbyState } from '../src/lib/standby';
const origin = process.env.MONITOR_ORIGIN;
const key = process.env.MONITOR_STANDBY_KEY;
if (!origin || !key || key.length < 48) throw Error('Missing standby configuration');
const path = (process.env.STANDBY_DIR || '/state') + '/standby.json';
let state: StandbyState = { synced: 0, healthy: 0, jobs: [], due: {}, outbox: [] };
try {
  state = JSON.parse(await readFile(path, 'utf8'));
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
}
const defaults: Checks = { mode: 'https', port: 443, path: '/', threshold: 0, keyword: '', json: '', expected: '' };
async function check(j: StandbyJob) {
  const checks = { ...defaults, ...j.checks };
  const at = Date.now();
  state.due[j.id] = at + j.minutes * 60000;
  let ms: number | null = null,
    good = false;
  try {
    if (checks.mode === 'ping') {
      const [address] = await resolvePublic(j.host);
      const { stdout } = await promisify(execFile)('ping', ['-c', '1', '-W', '5', address.address], { timeout: 7000 });
      const match = stdout.match(/time[=<]([\d.]+)/);
      ms = match ? Math.round(Number(match[1])) : null;
      good = !checks.threshold || (ms !== null && ms <= checks.threshold);
    } else {
      const r = await measure(
        { ...j, checks, beat: null },
        async () => {
          throw Error('regional check');
        },
        true,
      );
      ms = r.ms;
      good = decision({ ...r, at, dns: null, domain: null }) === true;
    }
  } catch {
    /* preserve a failed measurement without recording payloads */
  }
  state.outbox.push({ id: j.id, at, ms, good });
}
async function cycle() {
  const batch = state.outbox.slice(0, 250);
  try {
    const response = await fetch(origin + '/api/monitor/standby', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error();
    const { jobs, primary } = await response.json();
    if (!Array.isArray(jobs) || typeof primary !== 'boolean') throw Error();
    state.outbox.splice(0, batch.length);
    state.jobs = jobs;
    state.synced = Date.now();
    if (primary) state.healthy = state.synced;
    state.due = Object.fromEntries(jobs.map((j) => [j.id, state.due[j.id] || 0]));
  } catch {
    console.warn('Standby sync unavailable');
  }
  const jobs = dueJobs(state, Date.now());
  await Promise.all(jobs.map(check));
  if (jobs.length) console.log('Standby checks', jobs.length);
  if (Date.now() - state.synced > 86400000) {
    state.jobs = [];
    state.due = {};
  }
  state.outbox = state.outbox.filter((r) => Date.now() - r.at < 30 * 86400000).slice(-100000);
  await writeFile(path + '.tmp', JSON.stringify(state), { mode: 0o600 });
  await rename(path + '.tmp', path);
}
do {
  await cycle();
  if (process.env.STANDBY_ONCE) break;
  await new Promise((resolve) => setTimeout(resolve, 20000));
} while (true);
