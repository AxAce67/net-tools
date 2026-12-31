// Run as an isolated non-privileged user for your own trusted site only.
// npm install playwright && npx playwright install chromium
// Set MONITOR_KEY in your runner's secret store and schedule this script.
import { chromium } from 'playwright';
const url = new URL(process.argv[2]);
const key = process.env.MONITOR_KEY;
if (!key || url.protocol !== 'https:' || url.username || url.password) throw Error('Set MONITOR_KEY and provide your HTTPS URL');
delete process.env.MONITOR_KEY;
const browser = await chromium.launch({ chromiumSandbox: true });
try {
  const page = await browser.newPage();
  const start = performance.now();
  const response = await page.goto(url.href, { waitUntil: 'load', timeout: 30000 });
  const ms = Math.round(performance.now() - start);
  if (!response?.ok()) throw Error('Page unavailable');
  const receipt = await fetch('https://net.aki.sh/api/monitor/beat?ms=' + ms, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!receipt.ok) throw Error('Heartbeat rejected ' + receipt.status);
  console.log(ms + ' ms');
} finally {
  await browser.close();
}
