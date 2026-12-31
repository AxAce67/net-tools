'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS, type Region } from '@/lib/agents';
import type { Summary } from '@/lib/observationStats';
import HistoryChart from './HistoryChart';
import WorldMap from './WorldMap';
import { Badge, Card, pill } from './ui';
import PageTabs from './PageTabs';

const muted = 'text-sm leading-6 text-muted-foreground';
const ms = (n?: number | null) => (n == null ? '—' : n + ' ms');
export default function Observatory() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [summary, set] = useState<Summary | null>(),
    [days, period] = useState(1),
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
          warn(!!data && Date.now() - Date.parse(data.latest.at) > 660000);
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
  }, [endpoint]);
  const latest = summary?.latest,
    rows = summary?.series;
  const node = latest?.nodes.find((n) => n.region === origin);
  const source = node ? extra[node.region] : null;
  const active = node ? origin : AGENTS.some((a) => a.region === origin) ? origin : 'jp';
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
      <p className={muted}>
        {ja
          ? '大阪・フェニックス・シンガポールは診断と監視の拠点です。東京・アムステルダムは HTTPS の補助測定のみを行います。外部サイトの応答は参考情報です。'
          : 'Osaka, Phoenix and Singapore run diagnostics and monitoring. Tokyo and Amsterdam only measure HTTPS. External sites are shown for comparison.'}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {[1, 7, 30].map((n) => (
            <button
              key={n}
              aria-pressed={days === n}
              className={pill(days === n)}
              onClick={() => {
                if (days !== n) {
                  period(n);
                  set(undefined);
                  error(false);
                  warn(false);
                  selectDay('');
                }
              }}
            >
              {n === 1 ? (ja ? '24時間' : '24h') : n + (ja ? '日' : 'd')}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-4 px-1 text-sm text-primary">
          {['CSV', 'JSON'].map((f) => (
            <a key={f} className="py-3" download href={endpoint + '&format=' + f.toLowerCase()}>
              ↓ {f}
            </a>
          ))}
        </div>
      </div>
      <p className={muted}>
        {ja ? '5分ごとに観測 · 画面は1分ごとに更新' : 'Sampled every 5 min · refreshed every minute'}
        {summary && (
          <>
            {' '}
            · {date(summary.start)} – {date(summary.latest.at)} · {summary.count}
            {ja ? ' 回' : ' samples'}
          </>
        )}
      </p>
      {(stale || failed) && (
        <p role="status" className="rounded-2xl bg-muted p-4 text-warn">
          {ja ? '最新の観測を確認できません。' : 'Current observations are unavailable.'}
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
          <Card title={ja ? '拠点間の通信品質' : 'Inter-region performance'}>
            <PageTabs
              className="region-tabs"
              label={ja ? '測定元' : 'From'}
              items={[
                ...AGENTS.map((a) => ({ id: a.region, name: names[a.region] })),
                ...latest.nodes.map((n) => ({ id: n.region, name: extra[n.region].name })),
              ]}
              value={active}
              onChange={from}
            />
            <p className="py-3 text-sm text-muted-foreground">
              {source && node ? 'HTTPS · TTFB · ' + date(node.at) : 'Ping · ICMP · ' + date(latest.at)}
            </p>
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
            {node && source ? (
              <>
                <div className="grid gap-3 py-4 sm:grid-cols-3">
                  {node.links.map((r) => (
                    <div key={r.to} className="flex justify-between gap-2 rounded-2xl bg-muted p-3 text-sm">
                      {names[r.to]}
                      <b>{ms(r.ms)}</b>
                    </div>
                  ))}
                </div>
                <p className={muted}>
                  {ja
                    ? 'HTTPS の接続開始から最初の応答まで。Ping の往復時間とは測定方法が異なります。'
                    : 'HTTPS time to first byte includes connection setup and is measured separately from ping.'}
                </p>
              </>
            ) : (
              <>
                <div className="grid gap-5 py-4 sm:grid-cols-2">
                  {links.map((link) => {
                    const history = rows.map((row) => ({
                      at: row.at,
                      ms: row.links.find((r) => r.from === link.from && r.to === link.to)?.ms,
                    }));
                    const max = Math.max(1, ...history.map((r) => r.ms || 0));
                    return (
                      <div key={link.to} className="min-w-0">
                        <h3 className="flex flex-wrap justify-between gap-2 font-medium">
                          {names[link.from]} → {names[link.to]}
                          <span className="tabular-nums">{ms(link.ms)}</span>
                        </h3>
                        <p className={muted}>
                          {ja ? '損失率 ' : 'Loss '}
                          {link.loss == null ? '—' : link.loss + '%'} · {ja ? 'ジッター' : 'Jitter'} {ms(link.jitter)}
                        </p>
                        <p className="text-xs leading-5 text-muted-foreground">
                          {ja ? '期間内' : 'Period'} · p50 {ms(link.stats.median)} · p95 {ms(link.stats.p95)} ·{' '}
                          {ja ? '平均損失' : 'Avg loss'} {link.stats.loss == null ? '—' : link.stats.loss + '%'} ·{' '}
                          {ja ? '平均ジッター' : 'Avg jitter'} {ms(link.stats.jitter)}
                        </p>
                        <HistoryChart
                          tall
                          label={names[link.from] + ' → ' + names[link.to]}
                          points={history.map((h) => ({
                            at: h.at,
                            value: date(h.at) + ' · ' + ms(h.ms),
                            color: h.ms == null ? 'bg-border' : 'bg-primary/80',
                            height: Math.max(5, (100 * (h.ms ?? 0)) / max),
                          }))}
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          {date(history[0].at)} – {date(latest.at)} · {link.stats.count}
                          {ja ? ' 回' : ' readings'}
                        </p>
                      </div>
                    );
                  })}
                </div>
                <p className={muted}>
                  {ja ? 'グラフをタップするか、左右キーで時刻を選べます。' : 'Tap a chart or use the arrow keys to inspect it. '}
                  {days * 5}
                  {ja ? '分ごとの平均。破線・灰色・「—」は測定値なし。' : ' min averages. Dashes and gray indicate missing readings.'}
                </p>
              </>
            )}
          </Card>
          <div className="grid gap-4 md:grid-cols-2 [&>section]:mt-0">
            <Card title={ja ? 'IPv4 と IPv6' : 'IPv4 and IPv6'}>
              <p className={muted}>
                Ping · one.one.one.one
                <br />
                {ja ? '期間の中央値 / 平均損失率 / 平均ジッター' : 'Median / mean loss / mean jitter'}
              </p>
              <table className="mt-3 w-full text-left text-sm tabular-nums">
                <thead>
                  <tr>
                    <th>{ja ? '測定元' : 'From'}</th>
                    <th>IPv4</th>
                    <th>IPv6</th>
                  </tr>
                </thead>
                <tbody>
                  {AGENTS.map((a) => (
                    <tr key={a.region}>
                      <td className="py-3">{names[a.region]}</td>
                      {summary.families.map((f) => {
                        const r = f.rows.find((v) => v.region === a.region);
                        return (
                          <td key={f.family} className="py-2">
                            {ms(r?.median)}
                            <div className="text-xs text-muted-foreground">
                              {r?.loss == null ? '—' : r.loss + '%'} / {ms(r?.jitter)}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card title={ja ? '公開DNSの応答時間' : 'Public DNS latency'}>
              <p className={muted}>{ja ? '大阪からの DoH · 期間の中央値順' : 'DoH from Osaka · ranked by median'}</p>
              {summary.dns.map((r, i) => (
                <div key={r.name} className="mt-4 flex flex-wrap justify-between gap-2 text-sm capitalize">
                  <span>
                    {i + 1}. {r.name}
                  </span>
                  <span className="text-right tabular-nums normal-case">
                    {ms(r.median)}
                    <span className="block text-xs text-muted-foreground">
                      p95 {ms(r.p95)} · {r.count}/{summary.count}
                    </span>
                  </span>
                </div>
              ))}
            </Card>
          </div>
          <Card title={ja ? '主要サイトの応答比較' : 'Website reachability comparison'}>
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
          </Card>
          <Card title={ja ? 'サイト別の応答異常' : 'Website response calendar'}>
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
          </Card>
          <Card title={ja ? 'BGP 経路の変化' : 'BGP route changes'}>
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
          </Card>
          <Card title={ja ? 'NTP 時刻差' : 'Clock offsets'}>
            <p className={muted}>{ja ? '大阪の時計を基準にした推定値です。' : 'Estimated relative to Osaka.'}</p>
            {latest.clocks.map((c) => (
              <p key={c.server} className="mt-3 flex justify-between gap-2 text-sm">
                {c.server}
                <span>{ms(c.sample?.offset)}</span>
              </p>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}
