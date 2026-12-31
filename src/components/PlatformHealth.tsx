'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { RefreshCw, CircleCheck, CircleAlert, CircleHelp } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS } from '@/lib/agents';
import { overall, type Check, type WebHistory } from '@/lib/platform';
import type { RegionStatus } from '@/lib/server/agents';
import ServerHistory from './ServerHistory';
import type { ServerReport } from '@/lib/serverHistory';
import HistoryChart from './HistoryChart';
import { Badge, Card, More } from './ui';

type State = {
  external: ServerReport | null;
  web: WebHistory | null;
  regions: RegionStatus | null;
  monitor: Check;
  api: Check;
  at: number;
};
async function read(path: string, signal: AbortSignal) {
  try {
    const response = await fetch(path, { signal, cache: 'no-store' });
    const body = await response.json();
    if (response.ok || response.status >= 500) return { ok: response.ok, body };
  } catch {
    /* Network errors and rate limits aren't evidence of an outage. */
  }
  return null;
}
async function check(signal: AbortSignal): Promise<State> {
  const [web, regions, monitor, api, external] = await Promise.all(
    ['/api/observations?view=platform', '/api/regions', '/api/monitor/health', '/api/v1/ip', '/api/platform/servers'].map((path) =>
      read(path, signal),
    ),
  );
  return {
    at: Date.now(),
    external: external?.ok && external.body?.servers ? external.body : null,
    web: web?.ok && Array.isArray(web.body?.days) ? web.body : null,
    regions: Array.isArray(regions?.body?.results) ? regions.body : null,
    monitor: monitor?.body?.healthy === true ? 'up' : monitor?.body?.error === 'unavailable' ? 'down' : 'unknown',
    api: api?.body?.ok === true ? 'up' : api?.body?.ok === false ? 'down' : 'unknown',
  };
}
const muted = 'text-sm leading-6 text-muted-foreground';
export default function PlatformHealth() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [data, set] = useState<State>(),
    [revision, refresh] = useState(0),
    [busy, wait] = useState(true);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    async function load() {
      const result = await check(AbortSignal.any([controller.signal, AbortSignal.timeout(22000)]));
      if (live) {
        set(result);
        wait(false);
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    return () => {
      live = false;
      controller.abort();
      clearInterval(timer);
    };
  }, [revision]);
  const web = data?.web,
    latest = web?.latest,
    regions = data?.regions;
  const format = (at: string | number) =>
    new Date(at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const names = ja ? { jp: '大阪', us: 'フェニックス', sg: 'シンガポール' } : { jp: 'Osaka', us: 'Phoenix', sg: 'Singapore' };
  const checks = AGENTS.map(({ region }) => {
    const r = regions?.results.find((r) => r.region === region);
    const status: Check = !r ? 'unknown' : r.publicPing.ok && r.control.ok && r.measurement?.ok ? 'up' : 'down';
    return { region, name: names[region], status, r };
  });
  const services: { name: string; note: string; status: Check }[] = [
    {
      name: 'net.aki.sh',
      note: latest
        ? (web?.stale ? (ja ? '最終測定が古いため判定保留' : 'Stale reading') : 'HTTPS · ' + latest.success + '/3') +
          ' · ' +
          format(latest.at)
        : ja
          ? '3拠点からの HTTPS 測定'
          : 'HTTPS from three regions',
      status: web && !web.stale && latest ? latest.state : 'unknown',
    },
    { name: ja ? '公開 API' : 'Public API', note: 'GET /api/v1/ip', status: data?.api ?? 'unknown' },
    {
      name: ja ? '定期監視' : 'Monitoring',
      note: ja ? 'データベース・ワーカー・測定の遅延' : 'Database, worker and overdue checks',
      status: data?.monitor ?? 'unknown',
    },
  ];
  const servers = data?.external?.servers;
  const primary = [
    { name: 'net.aki.sh', state: servers?.web.state },
    ...checks.map((c) => ({ name: c.name, state: servers?.[c.region].state })),
  ];
  const issues = primary.filter((s) => s.state && s.state !== 'UP' && s.state !== 'UNKNOWN');
  const incomplete = primary.some((s) => !s.state || s.state === 'UNKNOWN');
  const status = overall([...services, ...checks].map((s) => s.status).concat(incomplete && !issues.length ? ['unknown'] : []));
  const warning = status === 'up' && issues.length > 0;
  const Icon = warning ? CircleAlert : status === 'up' ? CircleCheck : status === 'down' ? CircleAlert : CircleHelp;
  const title = ja
    ? { up: 'サービスの動作チェックは正常です', down: '一部のサービスで異常を検出しました', unknown: '確認できない項目があります' }
    : { up: 'Service checks passed', down: 'Some checks failed', unknown: 'Some checks are unavailable' };
  const badge = (state: Check) => (
    <Badge tone={state === 'up' ? 'good' : state === 'down' ? 'bad' : 'neutral'}>
      {!data
        ? ja
          ? '確認中'
          : 'Checking'
        : (ja ? { up: '正常', down: '異常', unknown: '判定保留' } : { up: 'Operational', down: 'Failed', unknown: 'Unknown' })[state]}
    </Badge>
  );
  const up = web?.days.reduce((n, d) => n + d.up, 0) ?? 0,
    down = web?.days.reduce((n, d) => n + d.down, 0) ?? 0;
  return (
    <div className="space-y-5">
      <section
        className={
          'flex items-center gap-3 rounded-3xl p-4 sm:p-6 ' +
          (warning ? 'bg-warn-soft' : status === 'up' ? 'bg-good-soft' : status === 'down' ? 'bg-bad-soft' : 'bg-card')
        }
      >
        <Icon
          aria-hidden
          className={
            'size-7 shrink-0 ' +
            (warning ? 'text-warn' : status === 'up' ? 'text-good' : status === 'down' ? 'text-bad' : 'text-muted-foreground')
          }
        />
        <div className="min-w-0 flex-1">
          <h2 role="status" className="text-lg font-semibold sm:text-xl">
            {data
              ? warning
                ? ja
                  ? '診断は正常ですが、外部監視に要確認の項目があります'
                  : 'Checks passed, but external monitors need attention'
                : title[status]
              : ja
                ? '稼働状況を確認中…'
                : 'Checking service status…'}
          </h2>
          {issues.length > 0 && <p className="text-sm">Kener · {issues.map((s) => s.name).join(ja ? '、' : ', ')}</p>}
          <p className={muted}>
            {data && format(data.at) + ' · '}
            {ja ? '1分ごとに更新' : 'Refreshes every minute'}
          </p>
        </div>
        <button
          onClick={() => {
            wait(true);
            refresh((n) => n + 1);
          }}
          disabled={busy}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-foreground/10"
          aria-label={ja ? '更新' : 'Refresh'}
        >
          <RefreshCw className={'size-5 ' + (busy ? 'motion-safe:animate-spin' : '')} />
        </button>
      </section>
      <Card title={ja ? 'サービス別の状況' : 'Services'}>
        <ul className="divide-y divide-border">
          {services.map((s) => (
            <li key={s.name} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div>
                <h3 className="font-medium">{s.name}</h3>
                <p className={muted}>{s.note}</p>
              </div>
              {badge(s.status)}
            </li>
          ))}
        </ul>
      </Card>
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 className="text-lg font-semibold">{ja ? '測定サーバー' : 'Measurement servers'}</h2>
          <Link className="py-2 text-sm" href={'/' + locale + '/status?view=network'}>
            {ja ? '通信品質を見る' : 'Network performance'} →
          </Link>
        </div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 px-1 text-xs leading-6 text-muted-foreground">
          <span>
            {data?.external
              ? (ja ? 'Kener 取得 ' : 'Kener fetched ') + format(data.external.fetchedAt)
              : data
                ? ja
                  ? 'Kener の情報を取得できません。診断機能は個別に確認しています。'
                  : 'Kener unavailable. Diagnostics are checked separately.'
                : ja
                  ? '外部監視を確認中…'
                  : 'Checking external monitors…'}
          </span>
          <a href="https://status.aki.sh/" className="text-primary">
            {ja ? '全サーバーの稼働状況' : 'All servers'} ↗
          </a>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {checks.map(({ region, name, r, status }) => (
            <div key={name} className="rounded-3xl bg-card p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
                <h3 className="font-medium">{name}</h3>
                <span className="text-xs text-muted-foreground">{region}.net.aki.sh</span>
              </div>
              <ServerHistory
                location={name}
                server={servers?.[region]}
                label={ja ? 'サーバー · Kener' : 'Host · Kener'}
                ja={ja}
                loading={!data}
              />
              <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-1 border-t border-border pt-3 text-sm">
                <span>{ja ? '診断機能' : 'Diagnostics'}</span>
                {badge(status)}
              </div>
              <dl className="space-y-1 text-sm">
                {[r?.publicPing, r?.control, r?.measurement].map((probe, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">
                      {(ja ? ['公開接続', 'エージェント', 'DNS 測定'] : ['Public endpoint', 'Agent', 'DNS check'])[i]}
                    </dt>
                    <dd className="tabular-nums">{!probe ? '—' : probe.ok ? probe.ms + ' ms' : ja ? '失敗' : 'Failed'}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <p className="mt-2 px-1 text-xs leading-5 text-muted-foreground">
          {ja
            ? '左から過去30日間（UTC）。緑は正常、赤は停止、黄は一部異常、青はメンテナンス、灰は記録なし。棒を選ぶと日別の確認回数を表示します。'
            : 'Last 30 days in UTC, oldest first. Green is up, red down, amber degraded, blue maintenance and gray no data. Select a bar for daily counts.'}
        </p>
        <More label={ja ? '補助サーバー · HTTPS 測定のみ' : 'Supplemental servers · HTTPS only'}>
          <div className="grid gap-5 sm:grid-cols-2">
            {(['tyo', 'ams'] as const).map((id, i) => (
              <ServerHistory
                key={id}
                ja={ja}
                label={(ja ? ['東京', 'アムステルダム'] : ['Tokyo', 'Amsterdam'])[i] + ' · Kener'}
                server={servers?.[id]}
                loading={!data}
              />
            ))}
          </div>
        </More>
      </section>
      <Card title={ja ? 'Web サイトの応答履歴' : 'Website history'} aside="net.aki.sh · HTTPS">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <strong className="text-2xl tabular-nums">{up + down ? ((up * 100) / (up + down)).toFixed(2) + '%' : '—'}</strong>
          <span className={muted}>
            {ja ? '過去30日 · 正常応答 ' : 'Last 30 days · successful '}
            {up.toLocaleString(locale)} / {(up + down).toLocaleString(locale)}
          </span>
        </div>
        {web && (
          <HistoryChart
            label={ja ? '日別の正常応答' : 'Daily successful checks'}
            points={web.days.map((d) => ({
              at: d.date,
              value: d.date + ' UTC · ' + d.up + '/' + (d.up + d.down) + ' · ' + (ja ? '保留 ' : 'unknown ') + d.unknown,
              color: d.down ? 'bg-bad' : d.up ? 'bg-good' : 'bg-border',
            }))}
          />
        )}
        <p className={muted}>
          {ja
            ? '5分ごとに測定し、2拠点以上の一致で判定します。判定保留と欠測は集計から除きます。灰色は判定なし、赤は異常があった日です。'
            : 'Measured every five minutes by a two-region quorum. Unknown and missing checks are excluded. Gray indicates no verdict, red marks days with failures.'}
        </p>
        {web && (
          <details className="mt-3">
            <summary className="py-2 text-sm font-medium text-primary">
              {ja ? '異常応答の記録' : 'Failed check periods'} · {web.total}
            </summary>
            {web.incidents.length === 0 ? (
              <p className={muted}>
                {up
                  ? ja
                    ? '観測した範囲に異常応答はありません。'
                    : 'No failures in the available measurements.'
                  : ja
                    ? '判定できる測定がありません。'
                    : 'No conclusive checks.'}
              </p>
            ) : (
              web.incidents.map((i) => (
                <p className="py-2 text-sm" key={i.first}>
                  {format(i.first)} · {i.count}
                  {ja ? ' 回異常' : ' failures'} ·{' '}
                  {i.recovery
                    ? (ja ? '次の正常応答 ' : 'Next success ') + format(i.recovery)
                    : ja
                      ? '復旧未確認'
                      : 'Recovery unconfirmed'}
                </p>
              ))
            )}
          </details>
        )}
      </Card>
      <Card title={ja ? '外部からの Web 監視' : 'External website monitoring'}>
        <ServerHistory ja={ja} label="net.aki.sh · Kener" server={servers?.web} loading={!data} />
        <p className={muted}>
          {ja
            ? 'Kener が2分ごとにトップページへ接続します。上の3拠点測定とは測定元と間隔が異なります。'
            : 'Kener checks the homepage every two minutes, independently of the three-region checks above.'}
        </p>
      </Card>
      <More label={ja ? '判定方法と対象範囲' : 'Scope and methodology'}>
        <p className={muted}>
          {ja
            ? 'サーバーは Kener が取得するオンライン状態です。診断機能は公開接続、エージェント、DNS の実測で判定します。Kener の取得失敗だけで障害とは判定しません。'
            : 'Host status comes from Kener’s online checks. Diagnostics test the public endpoint, agent and DNS separately. Missing Kener data does not imply an outage.'}
        </p>
        <p className={muted}>
          {ja
            ? 'Web は直近の観測が11分以上前なら判定を保留します。公開 API はこの端末からの代表リクエストで確認します。定期監視は DB 接続、2分以内のワーカー更新、3分を超える測定遅延の有無を確認します。補助拠点と外部サイトの結果は含みません。'
            : 'Website readings expire after 11 minutes. The API check uses one request from your browser. Monitoring checks database access, a worker heartbeat within two minutes and checks overdue by three minutes. Supplemental regions and external sites do not affect status.'}
        </p>
      </More>
    </div>
  );
}
