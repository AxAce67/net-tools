import type { ServerReport } from '@/lib/serverHistory';
import HistoryChart from './HistoryChart';
import { Badge } from './ui';

type Server = ServerReport['servers']['web'];
export function uptimeText(rate?: number | null) {
  return rate == null ? '—' : rate.toFixed(rate < 100 && rate >= 99.995 ? 4 : 2) + '%';
}
export function hostLabels(ja: boolean) {
  return ja
    ? { UP: '正常', DOWN: '停止', DEGRADED: '一部異常', MAINTENANCE: 'メンテナンス', UNKNOWN: '不明' }
    : { UP: 'Up', DOWN: 'Down', DEGRADED: 'Degraded', MAINTENANCE: 'Maintenance', UNKNOWN: 'Unknown' };
}
export default function ServerHistory({
  server,
  ja,
  label,
  loading,
  location,
  compact,
}: {
  server?: Server;
  ja: boolean;
  label: string;
  loading: boolean;
  location?: string;
  compact?: boolean;
}) {
  const state = server?.state ?? 'UNKNOWN';
  const names = hostLabels(ja);
  const tone = state === 'UP' ? 'good' : state === 'DOWN' ? 'bad' : state === 'DEGRADED' ? 'warn' : 'neutral';
  const rate = server?.uptime;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="mr-auto font-medium">{label}</span>
        {compact && <strong className="tabular-nums">{uptimeText(rate)}</strong>}
        {(!compact || state !== 'UP') && <Badge tone={tone}>{loading ? (ja ? '確認中' : 'Checking') : names[state]}</Badge>}
      </div>
      {server && (
        <>
          {!compact && (
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-1 text-xs text-muted-foreground">
              <span>{ja ? '30日間の稼働率' : '30-day uptime'}</span>
              <strong className="text-base tabular-nums text-foreground">{uptimeText(rate)}</strong>
            </div>
          )}
          <HistoryChart
            label={(location ? location + ' · ' : '') + label + (ja ? ' の日別記録' : ' daily checks')}
            points={server.days.map((d) => {
              const counts = [d.up, d.down, d.degraded, d.maintenance];
              return {
                at: d.date,
                color: d.down ? 'bg-bad' : d.degraded ? 'bg-warn' : d.maintenance ? 'bg-primary' : d.up ? 'bg-good' : 'bg-border',
                value:
                  d.date +
                  ' UTC · ' +
                  (counts
                    .map((n, i) => (n ? [names.UP, names.DOWN, names.DEGRADED, names.MAINTENANCE][i] + ' ' + n : ''))
                    .filter(Boolean)
                    .join(' / ') || (ja ? '記録なし' : 'No data')),
              };
            })}
          />
        </>
      )}
    </div>
  );
}
