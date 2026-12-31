import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { AGENTS, type Region } from '@/lib/agents';
import type { Summary } from '@/lib/observationStats';

type Link = Summary['latest']['links'][number];
const ms = (v: number | null | undefined) => (v == null ? '—' : v + ' ms');
const loss = (v: number | null | undefined) => (v == null ? '—' : v + '%');
const grid =
  'grid grid-cols-[minmax(0,1fr)_auto_3.5rem_1rem] items-center gap-x-2 sm:grid-cols-[2.6fr_1fr_1fr_1fr_1fr_1.5rem] sm:gap-x-3';
function Trend({ summary, link, label, ja, days }: { summary: Summary; link: Link; label: string; ja: boolean; days: number }) {
  const [at, pick] = useState('');
  const interval = days * 300000;
  const series = summary.series.map((r) => ({
    at: r.at,
    bin: Math.floor(Date.parse(r.at) / interval),
    ms: r.links.find((l) => l.from === link.from && l.to === link.to)?.ms,
  }));
  const values = series.flatMap((s) => (s.ms == null ? [] : [s.ms]));
  const fmt = (at: string) =>
    new Date(at).toLocaleString(ja ? 'ja' : 'en', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const stats = link.stats;
  const first = series[0]?.bin,
    last = series.at(-1)?.bin ?? first;
  const x = (bin: number) => (first === last ? 50 : (100 * (bin - first)) / (last - first));
  const max = Math.max(...values, 1);
  const min = Math.min(...values, max);
  const padding = Math.max(0.5, (max - min) * 0.1);
  const high = Math.ceil(max + padding);
  const low = Math.max(0, Math.floor(min - padding));
  const y = (v: number) => 100 - ((v - low) * 100) / (high - low);
  const selected = series.find((s) => s.at === at) ?? series.at(-1);
  const describe = (s: (typeof series)[number]) => fmt(s.at) + ' · ' + ms(s.ms);
  return (
    <div className="px-3 pb-5 pt-2 sm:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-1 text-sm">
        <span className="text-muted-foreground">{ja ? days * 5 + '分平均の往復時間' : days * 5 + ' min average RTT'}</span>
        {selected && <span className="font-medium tabular-nums">{describe(selected)}</span>}
      </div>
      {selected && values.length > 0 ? (
        <div className="mt-4 mb-5">
          <div className="relative ml-10 mr-1 h-28 text-xs tabular-nums text-muted-foreground sm:h-36">
            {[high, (high + low) / 2, low].map((n) => (
              <div key={n} className="absolute w-full border-t border-border" style={{ top: y(n) + '%' }}>
                <span className="absolute right-full mr-2 -translate-y-1/2">{n}</span>
              </div>
            ))}
            <svg
              aria-hidden
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible text-primary"
            >
              <path
                d={series
                  .map((s, i) =>
                    s.ms == null
                      ? ''
                      : (series[i - 1]?.ms != null && series[i - 1].bin + 1 === s.bin ? 'L' : 'M') + x(s.bin) + ' ' + y(s.ms),
                  )
                  .join(' ')}
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                fill="none"
              />
            </svg>
            {series.map((s, i) =>
              s.ms != null &&
              (series[i - 1]?.ms == null || series[i - 1].bin + 1 !== s.bin) &&
              (series[i + 1]?.ms == null || series[i + 1].bin - 1 !== s.bin) ? (
                <span
                  key={s.at}
                  className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
                  style={{ left: x(s.bin) + '%', top: y(s.ms) + '%' }}
                />
              ) : null,
            )}
            <span className="absolute inset-y-0 border-l border-primary/50" style={{ left: x(selected.bin) + '%' }} />
            {selected.ms != null && (
              <span
                className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-card"
                style={{ left: x(selected.bin) + '%', top: y(selected.ms) + '%' }}
              />
            )}
            <div
              role="slider"
              tabIndex={0}
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={series.length - 1}
              aria-valuenow={series.indexOf(selected)}
              aria-valuetext={describe(selected)}
              className="absolute inset-0 cursor-crosshair touch-pan-y"
              onKeyDown={(e) => {
                const i = series.indexOf(selected);
                const index = (
                  { ArrowLeft: i - 1, ArrowDown: i - 1, ArrowRight: i + 1, ArrowUp: i + 1, Home: 0, End: series.length - 1 } as Record<
                    string,
                    number
                  >
                )[e.key];
                if (index != null) {
                  e.preventDefault();
                  pick(series[Math.max(0, Math.min(series.length - 1, index))].at);
                }
              }}
              onPointerDown={(e) => inspect(e.currentTarget, e.clientX)}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' || e.buttons) inspect(e.currentTarget, e.clientX);
              }}
            />
          </div>
          <div className="mt-2 ml-10 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
            <span>{fmt(series[0].at)}</span>
            {series.length > 1 && <span>{fmt(series[series.length - 1].at)}</span>}
          </div>
        </div>
      ) : (
        <p className="py-4 text-sm">{ja ? '往復時間の記録がありません' : 'No latency data'}</p>
      )}
      <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums sm:grid-cols-3">
        {[
          [ja ? '中央値' : 'Median', ms(stats.median)],
          ['P95', ms(stats.p95)],
          [ja ? '有効な測定' : 'Valid RTTs', stats.count + ' / ' + summary.count],
          [ja ? '平均損失率' : 'Mean loss', loss(stats.loss)],
          [ja ? '平均ジッター' : 'Mean jitter', ms(stats.jitter)],
          [ja ? '直近のジッター' : 'Latest jitter', ms(link.jitter)],
        ].map(([title, value]) => (
          <div key={title}>
            <dt className="text-xs text-muted-foreground">{title}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
  function inspect(el: HTMLElement, clientX: number) {
    const box = el.getBoundingClientRect();
    const target = first + ((last - first) * (clientX - box.left)) / box.width;
    pick(series.reduce((a, b) => (Math.abs(b.bin - target) < Math.abs(a.bin - target) ? b : a)).at);
  }
}

export default function RegionQuality({
  summary,
  names,
  days,
  ja,
  fresh,
}: {
  summary: Summary;
  names: Record<Region, string>;
  days: number;
  ja: boolean;
  fresh: boolean;
}) {
  const links = AGENTS.flatMap((a) => summary.latest.links.filter((l) => l.from === a.region));
  const [open, select] = useState('');
  const lost = links.filter((l) => l.loss != null && l.loss > 0);
  const missing = links.filter((l) => l.ms == null && l.loss !== 100);
  const route = (l: Link) => names[l.from] + ' → ' + names[l.to];
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-1">
        <h2 className="text-lg font-semibold">{ja ? '拠点間の Ping' : 'Inter-region ping'}</h2>
        <span className="text-sm text-muted-foreground">
          {ja ? '5分間隔 · ' + summary.count + ' 回' : '5 min · ' + summary.count + ' samples'}
        </span>
      </div>
      <div className="rounded-3xl bg-card">
        {fresh && !!lost.length && (
          <p role="status" className="px-4 pt-4 text-sm text-warn sm:px-6">
            {ja ? 'パケット損失あり' : 'Packet loss'} · {lost.map(route).join(ja ? '、' : ', ')}
          </p>
        )}
        {fresh && !!missing.length && (
          <p className="px-4 pt-4 text-sm text-muted-foreground sm:px-6">
            {ja ? '往復時間なし' : 'Missing RTT'} · {missing.map(route).join(ja ? '、' : ', ')}
          </p>
        )}
        <div className={grid + ' px-3 pb-2 pt-4 text-right text-xs text-muted-foreground sm:px-6 sm:text-sm'}>
          <span className="text-left">{ja ? '測定元 → 宛先' : 'From → To'}</span>
          <span>{ja ? '往復時間' : 'RTT'}</span>
          <span className="hidden sm:block">{ja ? '中央値' : 'Median'}</span>
          <span className="hidden sm:block">P95</span>
          <span>{ja ? '損失率' : 'Loss'}</span>
        </div>
        <div className="divide-y divide-border/70">
          {links.map((l) => {
            const id = l.from + '-' + l.to;
            const chosen = id === open;
            return (
              <div key={id}>
                <button
                  type="button"
                  aria-label={
                    route(l) + ' · ' + (ja ? '往復時間 ' : 'RTT ') + ms(l.ms) + ' · ' + (ja ? '損失率 ' : 'Loss ') + loss(l.loss)
                  }
                  aria-expanded={chosen}
                  aria-controls={chosen ? id : undefined}
                  onClick={() => select(chosen ? '' : id)}
                  className={grid + ' min-h-14 w-full rounded-2xl px-3 py-3 text-right text-sm tabular-nums hover:bg-accent sm:px-6'}
                >
                  <span className={'text-left font-medium ' + (chosen ? 'text-primary' : '')}>
                    <span className="inline-block">{names[l.from]}</span>{' '}
                    <span className="inline-block">
                      <span className="text-muted-foreground">→ </span>
                      {names[l.to]}
                    </span>
                  </span>
                  <span className="whitespace-nowrap font-medium">{ms(l.ms)}</span>
                  <span className="hidden text-muted-foreground sm:block">{ms(l.stats.median)}</span>
                  <span className="hidden text-muted-foreground sm:block">{ms(l.stats.p95)}</span>
                  <span className={l.loss ? 'font-semibold text-warn' : ''}>{loss(l.loss)}</span>
                  <ChevronDown
                    aria-hidden
                    className={'size-4 justify-self-end text-muted-foreground ' + (chosen ? 'rotate-180' : '')}
                  />
                </button>
                {chosen && (
                  <div id={id}>
                    <Trend label={route(l)} link={l} summary={summary} ja={ja} days={days} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
