'use client';
import HistoryChart from './HistoryChart';
import { useState } from 'react';
import { CheckCircle2, CircleAlert, MinusCircle } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { displayState, reachable, type Target, type PublicSite } from '@/lib/monitor';
import { AGENTS } from '@/lib/agents';
import { day } from '@/lib/expiry';
import { Badge, pill } from './ui';

export function StatusBadge({ site, now }: { site: PublicSite | Target; now: number }) {
  const ja = useLocale() === 'ja';
  const state = displayState(site, now);
  const labels = ja
    ? {
        paused: '停止中',
        late: '更新遅延',
        pending: '初回測定待ち',
        up: '正常',
        suspect: '再確認待ち',
        down: '障害',
        partial: '一部障害',
        unknown: '判定保留',
      }
    : {
        paused: 'Paused',
        late: 'Overdue',
        pending: 'Pending',
        up: 'Operational',
        suspect: 'Retry pending',
        down: 'Down',
        partial: 'Partial outage',
        unknown: 'Inconclusive',
      };
  return (
    <Badge tone={state === 'up' ? 'good' : state === 'down' ? 'bad' : state === 'pending' || state === 'paused' ? 'neutral' : 'warn'}>
      {labels[state]}
    </Badge>
  );
}

export function MonitorStatus({ site, now }: { site: PublicSite | Target; now: number }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [period, setPeriod] = useState(30);
  const s = site.latest;
  const mode = ('id' in site ? site.checks?.mode : site.mode) || 'https';
  const days = Array.from({ length: period }, (_, i) => {
    const date = new Date(now - (period - i - 1) * day).toISOString().slice(0, 10);
    return site.days.find((d) => d.date === date) ?? { date, total: 0, good: 0, ms: null };
  });
  const total = days.reduce((sum, d) => sum + d.total, 0);
  const good = days.reduce((sum, d) => sum + d.good, 0);

  return (
    <section className="rounded-3xl bg-card p-4 sm:p-6">
      {!('id' in site) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold tracking-tight">{site.host}</h2>
          <StatusBadge site={site} now={now} />
        </div>
      )}
      <p className="mt-1 text-sm text-muted-foreground">
        {s
          ? (ja ? '最終測定 ' : 'Last checked ') + new Date(s.at).toLocaleString(locale)
          : ja
            ? '初回の測定を待っています。'
            : 'Waiting for the first reading.'}{' '}
        · {ja ? site.minutes + '分間隔' : 'Every ' + site.minutes + ' min'}
      </p>
      {!s?.regions ? (
        <p className="my-4 rounded-2xl bg-muted p-4">
          {mode.toUpperCase()} ·{' '}
          {mode === 'browser'
            ? 'Playwright'
            : mode === 'propagation'
              ? ja
                ? '3拠点'
                : '3 regions'
              : mode === 'heartbeat'
                ? 'Cron'
                : s
                  ? ja
                    ? '監視ワーカー'
                    : 'Worker'
                  : '—'}{' '}
          {s?.ms != null ? s.ms + ' ms' : ''} {'id' in site && site.latest?.failure}
        </p>
      ) : (
        <div className="my-5 grid gap-2 sm:grid-cols-3">
          {AGENTS.map(({ region }) => {
            const r = s?.regions?.find((x) => x.region === region);
            const up = reachable(r?.status ?? null);
            const Icon = !r?.available ? MinusCircle : up ? CheckCircle2 : CircleAlert;
            const name = ja ? { jp: '大阪', us: 'フェニックス', sg: 'シンガポール' } : { jp: 'Osaka', us: 'Phoenix', sg: 'Singapore' };
            return (
              <div key={region} className="flex items-center gap-2 rounded-2xl bg-muted px-3.5 py-3 sm:block sm:p-4">
                <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
                  <Icon
                    aria-hidden
                    className={'size-4 shrink-0 ' + (!r?.available ? 'text-muted-foreground' : up ? 'text-good' : 'text-bad')}
                  />
                  {name[region]}
                </div>
                <div className="text-right sm:mt-2 sm:text-left">
                  <div className="font-semibold tabular-nums sm:text-xl">{r?.ms != null ? r.ms + ' ms' : '—'}</div>
                  <div className="text-xs text-muted-foreground">
                    {!r?.available
                      ? ja
                        ? '測定なし'
                        : 'No reading'
                      : r.status
                        ? mode === 'ping'
                          ? 'ICMP'
                          : 'HTTP ' + r.status
                        : ja
                          ? '接続失敗'
                          : 'Failed'}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs text-muted-foreground">
            {ja ? '稼働率' : 'Uptime'} · {good} / {total}
          </div>
          <div className="text-2xl font-semibold tabular-nums">{ratio(good, total)}</div>
        </div>
        <div className="flex gap-1">
          {[7, 30, 90].map((n) => (
            <button key={n} aria-pressed={period === n} className={pill(n === period, true)} onClick={() => setPeriod(n)}>
              {n}
              {ja ? '日' : 'd'}
            </button>
          ))}
        </div>
      </div>
      <DailyHistory days={days} />
    </section>
  );
}

export function DailyHistory({ days }: { days: Target['days'] }) {
  const ja = useLocale() === 'ja';
  return (
    <div>
      <HistoryChart
        label={ja ? '日別稼働率' : 'Daily uptime'}
        points={days.map((d) => ({
          at: d.date,
          value: d.date + ' UTC · ' + ratio(d.good, d.total) + ' · ' + d.good + '/' + d.total,
          color: !d.total ? 'bg-border' : d.good === d.total ? 'bg-good' : d.good ? 'bg-warn' : 'bg-bad',
        }))}
      />
      <div className="mt-1 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
        <span>{days[0]?.date}</span>
        <span>{ja ? '灰色は測定なし' : 'Gray = no data'}</span>
        <span>{days.at(-1)?.date}</span>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer py-2 text-sm font-medium text-primary">
          {ja ? '日別の稼働率と平均応答時間' : 'Daily uptime and mean latency'}
        </summary>
        <div className="max-h-60 overflow-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr>
                <th>UTC</th>
                <th>{ja ? '稼働率' : 'Uptime'}</th>
                <th>{ja ? '成功 / 全体' : 'Up / total'}</th>
                <th>{ja ? '平均' : 'Mean'}</th>
              </tr>
            </thead>
            <tbody>
              {days
                .slice()
                .reverse()
                .map((d) => (
                  <tr key={d.date}>
                    <td className="py-1">{d.date}</td>
                    <td>{ratio(d.good, d.total)}</td>
                    <td>
                      {d.good} / {d.total}
                    </td>
                    <td>{d.ms != null ? d.ms + ' ms' : '—'}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

const ratio = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(2) + '%' : '—');
