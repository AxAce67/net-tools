import { cached } from '@/lib/server/cache';
import { ok, fail } from '@/lib/server/guard';
import { monitors, endOfDay, serverHistory } from '@/lib/serverHistory';

export async function GET() {
  const end = endOfDay(Date.now());
  const report = await cached('kener:servers:' + end, 60000, async () => {
    try {
      const url = new URL('https://status.aki.sh/dashboard-apis/monitor-bars');
      url.search = new URLSearchParams({
        days: '30',
        endOfDayTodayAtTz: String(end),
        tags: Object.values(monitors).join(','),
      }).toString();
      const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4500) });
      if (!response.ok) return null;
      const payload = await response.json();
      if (!Object.values(monitors).some((tag) => payload?.data?.[tag])) return null;
      return { servers: serverHistory(payload.data, end), fetchedAt: new Date().toISOString() };
    } catch {
      return null;
    }
  });
  return report ? ok(report) : fail('unavailable', 503);
}
