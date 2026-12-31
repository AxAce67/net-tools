'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS, type Region } from '@/lib/agents';
import type { Summary } from '@/lib/observationStats';
import HistoryChart from './HistoryChart';
import WorldMap from './WorldMap';
import { Badge, More } from './ui';
import { ChevronDown } from 'lucide-react';
import Picker from './Picker';
import RegionQuality from './RegionQuality';

const muted = 'text-sm leading-6 text-muted-foreground';
const ms = (n?: number | null) => (n == null ? '—' : n + ' ms');
function freshCount(sites: Summary['latest']['services'], ja: boolean) {
  const count = sites.filter((s) => s.state === 'up').length;
  return (ja ? '応答あり ' : 'Up ') + count + '/' + sites.length;
}
export default function Observatory() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [summary, set] = useState<Summary | null>(),
    [days, period] = useState(1),
    [revision, retry] = useState(0),
    [map, showMap] = useState(false),
    [selectedDay, selectDay] = useState(''),
    [failed, error] = useState(false),
    [origin, from] = useState('jp'),
    [stale, warn] = useState(false);
  const names = ja ? { jp: '大阪', us: 'フェニックス', sg: 'シンガポール' } : { jp: 'Osaka', us: 'Phoenix', sg: 'Singapore' };
  const extra = {
    tyo: { lon: 139.69, lat: 35.68, name: ja ? '東京' : 'Tokyo' },
    ams: { lon: 4.9, lat: 52.37, name: ja ? 'アムステルダム' : 'Amsterdam' },
    syd: { lon: 151.21, lat: -33.87, name: ja ? 'シドニー' : 'Sydney' },
  };
  const endpoint = '/api/observations?days=' + days;
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const response = await fetch(endpoint + '&view=summary', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (live) {
          set(data);
          error(false);
          warn(!!data && Date.now() - Date.parse(data.latest.at) >= 660000);
        }
      } catch {
        if (live) error(true);
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [endpoint, revision]);
  const latest = summary?.latest,
    rows = summary?.series;
  const node = latest?.nodes.find((n) => n.region === origin);
  const source = node ? extra[node.region] : null;
  const active = node ? origin : AGENTS.some((a) => a.region === origin) ? origin : 'jp';
  const fastest = summary?.dns.find((d) => d.median != null);
  const clockOffsets = latest?.clocks.flatMap((c) => (c.sample ? [Math.abs(c.sample.offset)] : [])) ?? [];
  const day = summary?.calendar.find((c) => c.day === selectedDay) ?? summary?.calendar.at(-1);
  const date = (at: string) =>
    new Date(at).toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  const point = (id: Region): [number, number] => {
    const a = AGENTS.find((a) => a.region === id)!;
    return [a.lon, a.lat];
  };
  const links = latest?.links.filter((r) => r.from === active) || [];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Picker
          label={ja ? '集計期間' : 'Period'}
          value={String(days)}
          items={[1, 7, 30].map((n) => ({
            value: String(n),
            label: ja ? (n === 1 ? '過去24時間' : '過去' + n + '日間') : n === 1 ? 'Last 24 hours' : 'Last ' + n + ' days',
          }))}
          onChange={(v) => {
            period(Number(v));
            set(undefined);
            error(false);
            warn(false);
            selectDay('');
          }}
        />
        {latest && (
          <span className="text-sm tabular-nums text-muted-foreground">
            {ja ? '最終測定 ' : 'Last check '}
            {date(latest.at)}
          </span>
        )}
      </div>
      {(stale || failed) && (
        <p role="status" className="rounded-2xl bg-muted px-4 py-2 text-sm text-warn">
          {ja ? '最新の観測を確認できません。' : 'Current observations are unavailable.'}{' '}
          <button className="min-h-11 px-2 text-primary" onClick={() => retry((v) => v + 1)}>
            {ja ? '再試行' : 'Retry'}
          </button>
        </p>
      )}
      {!latest && !failed && (
        <div role="status" className="grid min-h-48 place-items-center rounded-3xl bg-card">
          {summary === undefined
            ? ja
              ? '読み込み中…'
              : 'Loading…'
            : ja
              ? '最初の観測を待っています。'
              : 'Waiting for the first sample.'}
        </div>
      )}
      {latest && rows && summary && (
        <>
          <RegionQuality summary={summary} names={names} days={days} ja={ja} fresh={!stale && !failed} />
          <details className="group rounded-2xl bg-card px-4 sm:px-6" onToggle={(e) => showMap(e.currentTarget.open)}>
            <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between gap-2 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
              {ja ? '拠点マップと補助測定' : 'Map and supplemental measurements'}
              <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground group-open:rotate-180" />
            </summary>
            {map && (
              <div className="pb-4">
                <Picker
                  label={ja ? '測定元' : 'From'}
                  value={active}
                  onChange={from}
                  items={[
                    ...AGENTS.map((a) => ({ value: a.region, label: names[a.region] + ' · Ping' })),
                    ...latest.nodes.map((n) => ({ value: n.region, label: extra[n.region].name + ' · HTTPS' })),
                  ]}
                />
                <p className="py-3 text-sm text-muted-foreground">{source && node ? 'TTFB · ' + date(node.at) : date(latest.at)}</p>
                <WorldMap
                  points={[
                    ...AGENTS.map((a) => ({
                      ...a,
                      kind: a.region === active ? ('main' as const) : ('site' as const),
                      label:
                        names[a.region] +
                        (a.region === active ? '' : ' · ' + ms((node?.links ?? links).find((r) => r.to === a.region)?.ms)),
                    })),
                    ...(source ? [{ ...source, kind: 'main' as const, label: source.name }] : []),
                  ]}
                  lines={
                    source && node
                      ? node.links.map((r) => ({ points: [[source.lon, source.lat], point(r.to)], dashed: r.ms == null }))
                      : links.map((r) => ({ points: [point(r.from), point(r.to)], dashed: r.ms == null }))
                  }
                />
                {node && source && (
                  <>
                    <div className="mt-3 divide-y divide-border">
                      {node.links.map((r) => (
                        <div key={r.to} className="flex justify-between py-2 text-sm">
                          <span>
                            {source.name} → {names[r.to]}
                          </span>
                          <span className="tabular-nums">{ms(r.ms)}</span>
                        </div>
                      ))}
                    </div>
                    <p className={muted}>
                      {ja
                        ? '補助拠点では HTTPS 接続開始から最初の応答までを測定します。'
                        : 'Supplemental locations measure HTTPS time to first byte.'}
                    </p>
                  </>
                )}
              </div>
            )}
          </details>
          <section>
            <h2 className="section-heading">{ja ? 'その他の測定' : 'Other measurements'}</h2>
            <div className="divide-y divide-border/70 rounded-3xl bg-card [&>details]:mt-0 [&>details]:rounded-none [&>details]:bg-transparent [&>details]:open:ring-0 [&_summary]:hover:bg-accent">
              <More label={ja ? 'IPv4 と IPv6' : 'IPv4 and IPv6'}>
                <p className={muted}>Ping · one.one.one.one</p>
                {AGENTS.map((a) => (
                  <section key={a.region} className="mt-4">
                    <h3 className="font-medium">{names[a.region]}</h3>
                    <table className="mt-2 w-full table-fixed text-right text-sm tabular-nums">
                      <thead className="text-muted-foreground">
                        <tr>
                          <th className="w-1/3 text-left font-normal">{ja ? '指標' : 'Metric'}</th>
                          {summary.families.map((f) => (
                            <th key={f.family} className="font-normal">
                              IPv{f.family}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(['median', 'loss', 'jitter'] as const).map((k, i) => (
                          <tr key={k}>
                            <th className="py-1 text-left font-normal">
                              {(ja ? ['中央値', '平均損失率', '平均ジッター'] : ['Median', 'Mean loss', 'Mean jitter'])[i]}
                            </th>
                            {summary.families.map((f) => {
                              const value = f.rows.find((v) => v.region === a.region)?.[k];
                              return <td key={f.family}>{value == null ? '—' : value + (k === 'loss' ? '%' : ' ms')}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                ))}
              </More>
              <More
                label={ja ? '公開 DNS の応答時間' : 'Public DNS latency'}
                aside={
                  fastest ? (
                    <span>
                      <span className="capitalize">{fastest.name}</span> · {ms(fastest.median)}
                    </span>
                  ) : (
                    '—'
                  )
                }
              >
                <p className={muted}>{ja ? '大阪からの DoH · 期間の中央値順' : 'DoH from Osaka · ranked by median'}</p>
                {summary.dns.map((r, i) => (
                  <div key={r.name} className="mt-4 flex flex-wrap justify-between gap-2 text-sm capitalize">
                    <span>
                      {i + 1}. {r.name}
                    </span>
                    <span className="text-right tabular-nums normal-case">
                      {ms(r.median)}
                      <span className="block text-xs text-muted-foreground">
                        P95 {ms(r.p95)} · {r.count}/{summary.count}
                      </span>
                    </span>
                  </div>
                ))}
              </More>
              <More
                label={ja ? 'Web サイトの応答' : 'Website reachability'}
                aside={stale || failed ? '—' : freshCount(latest.services, ja)}
              >
                <p className={muted}>
                  {ja
                    ? 'HTTPSで確認し、2拠点以上の一致で判定します。各サービスの公式発表とは異なる場合があります。'
                    : 'HTTPS checks require two matching results. These are independent measurements.'}
                </p>
                {latest.services.map((s) => {
                  const changes = s.transitions;
                  return (
                    <div key={s.host} className="mt-5">
                      <div className="flex flex-wrap justify-between gap-2 font-medium">
                        {s.host}
                        <Badge tone={s.state === 'unknown' ? 'neutral' : s.state === 'up' ? 'good' : 'bad'}>
                          {s.state === 'unknown'
                            ? ja
                              ? '判定保留'
                              : 'Unknown'
                            : s.state === 'up'
                              ? ja
                                ? '応答あり'
                                : 'Up'
                              : ja
                                ? '応答異常'
                                : 'Down'}{' '}
                          · {s.success}/3
                        </Badge>
                      </div>
                      <HistoryChart
                        label={s.host}
                        points={rows.map((r) => {
                          const state = r.services.find((x) => x.host === s.host)?.state;
                          const status =
                            state === 'up'
                              ? ja
                                ? '応答あり'
                                : 'Up'
                              : state === 'down'
                                ? ja
                                  ? '異常あり'
                                  : 'Down'
                                : ja
                                  ? '判定保留'
                                  : 'Unknown';
                          return {
                            at: r.at,
                            value: date(r.at) + ' · ' + status,
                            color: state === 'up' ? 'bg-good' : state === 'down' ? 'bg-bad' : 'bg-border',
                          };
                        })}
                      />
                      <p className={muted}>
                        {ja ? '正常応答率' : 'Up'} {s.up + s.down ? ((100 * s.up) / (s.up + s.down)).toFixed(2) + '%' : '—'} · {s.up}/
                        {s.up + s.down} · {ja ? '判定保留' : 'Unknown'} {summary.count - s.up - s.down}
                      </p>
                      {changes.length > 0 && (
                        <details>
                          <summary className={muted}>
                            {ja ? '応答異常への変化' : 'Down transitions'} · {changes.length}
                          </summary>
                          {changes.map((r) => (
                            <p key={r}>{new Date(r).toLocaleString(locale)}</p>
                          ))}
                        </details>
                      )}
                    </div>
                  );
                })}
              </More>
              <More label={ja ? '応答異常カレンダー' : 'Website response calendar'}>
                <p className={muted}>
                  UTC ·{' '}
                  {ja
                    ? '観測日のみ表示。赤は異常あり、灰色は全件判定保留。数値は異常を観測した回数です。'
                    : 'Observed dates only. Red marks failures, gray means no verdict. Counts are failed checks.'}
                </p>
                <div className="mt-4 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
                  {(ja ? ['月', '火', '水', '木', '金', '土', '日'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']).map((d) => (
                    <span key={d}>{d}</span>
                  ))}
                </div>
                <div className="my-2 grid grid-cols-7 gap-1 sm:gap-2">
                  {summary.calendar.map((c, i) => (
                    <button
                      key={c.day}
                      style={{ gridColumnStart: ((new Date(c.day).getUTCDay() + 6) % 7) + 1 }}
                      aria-label={
                        c.day +
                        ' UTC · ' +
                        (!c.sites.length
                          ? ja
                            ? '判定保留'
                            : 'Unknown'
                          : c.sites.reduce((n, s) => n + s.down, 0) + (ja ? ' 回異常' : ' failed checks'))
                      }
                      aria-pressed={day?.day === c.day}
                      onClick={() => selectDay(c.day)}
                      className={
                        'rounded-xl py-3 text-xs font-medium tabular-nums ' +
                        (day?.day === c.day ? 'ring-2 ring-primary ' : '') +
                        (!c.sites.length ? 'bg-muted' : c.sites.some((s) => s.down) ? 'bg-bad/15 text-bad' : 'bg-good/15 text-good')
                      }
                    >
                      {!i || c.day.endsWith('-01') ? (
                        <span className="block text-[11px] leading-4">
                          {Number(c.day.slice(5, 7))}/{Number(c.day.slice(8))}
                        </span>
                      ) : (
                        Number(c.day.slice(8))
                      )}
                      {c.sites.some((s) => s.down) && <span aria-hidden> !</span>}
                    </button>
                  ))}
                </div>
                {day && (
                  <div aria-live="polite" className="mt-4 grid gap-2 rounded-2xl bg-muted p-3 text-sm sm:grid-cols-2">
                    <h3 className="font-semibold sm:col-span-2">{day.day} UTC</h3>
                    {latest.services.map((s) => (
                      <p className="flex justify-between gap-3 px-1" key={s.host}>
                        {s.host}
                        <b>{day.sites.find((v) => v.host === s.host)?.down ?? '—'}</b>
                      </p>
                    ))}
                  </div>
                )}
              </More>
              <More
                label={ja ? 'BGP 経路の変化' : 'BGP route changes'}
                aside={summary.routes.some((r) => r.item.route) ? summary.changes.length + (ja ? ' 回' : ' changes') : '—'}
              >
                <p className={muted}>
                  RIPEstat ·{' '}
                  {ja
                    ? '約1時間ごとにプレフィックスと起点 AS を確認。∅ は経路なし。'
                    : 'Hourly prefix and origin checks. ∅ means unannounced.'}
                </p>
                {!summary.routes.length && <p>{ja ? '期間内の観測なし' : 'No observations yet'}</p>}
                {summary.routes.map(({ item, at }) => (
                  <div key={item.ip} className="mt-3 flex flex-wrap justify-between gap-1 text-sm">
                    <span>
                      {item.ip} · {date(at)}
                    </span>
                    <code className="break-all">
                      {item.route
                        ? item.route.prefix
                          ? item.route.prefix + ' ' + item.route.origins.map((n) => 'AS' + n).join(' ')
                          : '∅'
                        : '—'}
                    </code>
                  </div>
                ))}
                <details className="mt-4 text-sm">
                  <summary>
                    {ja ? '変更履歴' : 'Changes'} · {summary.changes.length}
                  </summary>
                  {summary.changes.map((c, i) => (
                    <p className="mt-3 break-all" key={i}>
                      {date(c.at)} · {c.ip}
                      <br />
                      {c.before} → {c.after}
                    </p>
                  ))}
                </details>
              </More>
              <More
                label={ja ? 'NTP 時刻差' : 'Clock offsets'}
                aside={!stale && !failed && clockOffsets.length ? (ja ? '最大 ' : 'Max ') + ms(Math.max(...clockOffsets)) : '—'}
              >
                <p className={muted}>{ja ? '大阪の時計を基準にした推定値です。' : 'Estimated relative to Osaka.'}</p>
                {latest.clocks.map((c) => (
                  <p key={c.server} className="mt-3 flex justify-between gap-2 text-sm">
                    {c.server}
                    <span>{ms(c.sample?.offset)}</span>
                  </p>
                ))}
              </More>
            </div>
          </section>
          <More label={ja ? '測定方法とデータの保存' : 'Method and downloads'}>
            <p className={muted}>
              {date(summary.start)} – {date(latest.at)} · {summary.count}
              {ja ? ' 回測定' : ' samples'}
            </p>
            <p className={muted}>
              {ja
                ? '直近は ICMP の往復時間と損失率です。中央値と P95（95パーセンタイル）は選択期間の有効な測定から計算します。値がない箇所は「—」で示します。'
                : 'Latest shows ICMP round-trip time and loss. Median and P95 use valid measurements in the selected period. A dash indicates missing data.'}
            </p>
            <div className="flex gap-5 text-sm">
              {['CSV', 'JSON'].map((f) => (
                <a key={f} className="py-3" download href={endpoint + '&format=' + f.toLowerCase()}>
                  {f}
                  {ja ? ' を保存' : ' download'} ↓
                </a>
              ))}
            </div>
          </More>
        </>
      )}
    </div>
  );
}
