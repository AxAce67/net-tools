'use client';
import { useEffect, useState } from 'react';

import { ChevronDown, RefreshCw, CircleCheck, CircleAlert, CircleHelp } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS } from '@/lib/agents';
import { overall, type Check, type WebHistory } from '@/lib/platform';
import type { RegionStatus } from '@/lib/server/agents';
import ServerHistory, { hostLabels, uptimeText } from './ServerHistory';
import type { ServerReport } from '@/lib/serverHistory';
import HistoryChart from './HistoryChart';
import { Card, More } from './ui';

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
export default function PlatformHealth({ history }: { history: boolean }) {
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
    ? { up: 'すべて正常です', down: '一部の機能に障害があります', unknown: '確認できない項目があります' }
    : { up: 'All systems operational', down: 'Some checks failed', unknown: 'Some checks are unavailable' };
  const labels = hostLabels(ja);
  const health = (state: Check | 'DEGRADED' | 'MAINTENANCE' | 'DOWN' | 'UP' | 'UNKNOWN') => {
    const word =
      state === 'up' ? labels.UP : state === 'down' ? (ja ? '異常' : 'Failed') : state === 'unknown' ? labels.UNKNOWN : labels[state];
    const dot =
      state === 'up' || state === 'UP'
        ? 'bg-good'
        : state === 'DOWN' || state === 'down'
          ? 'bg-bad'
          : state === 'DEGRADED'
            ? 'bg-warn'
            : state === 'MAINTENANCE'
              ? 'bg-primary'
              : 'bg-muted-foreground';
    return (
      <span className="inline-flex items-center gap-2 text-sm">
        <span aria-hidden className={'size-2 shrink-0 rounded-full ' + (!data ? 'bg-border' : dot)} />
        {data ? word : '—'}
      </span>
    );
  };
  const affected = [...services, ...checks].filter((s) => s.status === 'down').map((s) => s.name);
  const grid = 'grid items-center gap-x-2 grid-cols-[minmax(0,1fr)_auto_1.25rem] md:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_1.25rem]';
  const extra = [
    { region: 'tyo', name: ja ? '東京' : 'Tokyo' },
    { region: 'ams', name: ja ? 'アムステルダム' : 'Amsterdam' },
  ] as const;
  const updated = (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted-foreground">
      <span>
        {data?.external
          ? (ja ? '外部監視 · ' : 'External checks · ') + format(data.external.fetchedAt)
          : data
            ? ja
              ? '外部監視の情報を取得できません'
              : 'External checks unavailable'
            : '…'}
      </span>
      <a className="inline-flex min-h-11 items-center text-primary" href="https://status.aki.sh/">
        {ja ? 'Kener で見る' : 'View on Kener'} ↗
      </a>
    </div>
  );
  const up = web?.days.reduce((n, d) => n + d.up, 0) ?? 0,
    down = web?.days.reduce((n, d) => n + d.down, 0) ?? 0;
  if (history)
    return (
      <div className="space-y-4">
        <Card title={ja ? 'サーバー稼働率' : 'Server uptime'} aside={ja ? '過去30日 · UTC' : 'Last 30 days · UTC'}>
          <div className="divide-y divide-border">
            {[...checks, ...extra].map(({ region, name }) => (
              <div className="py-3 first:pt-0" key={region}>
                <ServerHistory
                  compact
                  label={name + (['ams', 'tyo'].includes(region) ? (ja ? '（補助）' : ' (supplemental)') : '')}
                  server={servers?.[region]}
                  ja={ja}
                  loading={!data}
                />
              </div>
            ))}
          </div>
          <p className={muted}>
            {ja
              ? '棒を選ぶと日別の確認回数を表示します。緑は正常、赤は停止、黄は一部異常、青はメンテナンス、灰は記録なしです。'
              : 'Select a day to see counts. Green indicates up, red down, amber degraded, blue maintenance and gray no data.'}
          </p>
          {updated}
        </Card>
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
      </div>
    );
  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-card px-4 sm:px-6">
        <div className="flex items-center gap-3 border-b border-border py-5 sm:gap-4 sm:py-6">
          <Icon
            aria-hidden
            className={
              'size-7 shrink-0 sm:size-9 ' +
              (warning ? 'text-warn' : status === 'up' ? 'text-good' : status === 'down' ? 'text-bad' : 'text-muted-foreground')
            }
          />
          <div className="min-w-0 flex-1">
            <h2 role="status" className="text-lg font-semibold tracking-tight sm:text-2xl">
              {!data
                ? ja
                  ? '確認中…'
                  : 'Checking…'
                : warning
                  ? ja
                    ? '外部監視を確認してください'
                    : 'External checks need attention'
                  : title[status]}
            </h2>
            {affected.length > 0 && <p className="text-sm text-bad">{affected.join(ja ? '、' : ', ')}</p>}
            {issues.length > 0 && <p className="text-sm text-warn">Kener · {issues.map((s) => s.name).join(ja ? '、' : ', ')}</p>}
            <p className="mt-1 text-sm text-muted-foreground">
              {data && format(data.at) + ' · '}
              {ja ? '毎分更新' : 'Updates every minute'}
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
        </div>
        <ul className="py-2">
          {services.map((s) => (
            <li key={s.name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 py-2.5 sm:grid-cols-[1fr_2fr_auto]">
              <span className="font-medium">{s.name}</span>
              <span className="col-span-2 row-start-2 text-sm text-muted-foreground sm:col-span-1 sm:row-auto">{s.note}</span>
              {health(s.status)}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 px-1 text-lg font-semibold">{ja ? '測定サーバー' : 'Measurement servers'}</h2>
        <div className="rounded-3xl bg-card">
          <div className={grid + ' px-6 pt-4 pb-2 text-sm text-muted-foreground max-md:hidden'}>
            {(ja
              ? ['拠点', 'サーバー', '診断機能', '応答時間', '稼働率（30日）']
              : ['Location', 'Server', 'Diagnostics', 'Response', 'Uptime (30d)']
            ).map((a, i) => (
              <span key={a} className={i >= 3 ? 'text-right' : ''}>
                {a}
              </span>
            ))}
          </div>
          <div className="divide-y divide-border">
            {checks.map(({ region, name, status, r }) => {
              const host = servers?.[region];
              const ms = r?.publicPing.ok ? r.publicPing.ms + ' ms' : '—';
              return (
                <details key={region} className="group">
                  <summary
                    className={
                      grid +
                      ' min-h-16 cursor-pointer list-none rounded-2xl px-4 py-3 hover:bg-accent md:px-6 [&::-webkit-details-marker]:hidden'
                    }
                  >
                    <span className="font-medium">{name}</span>
                    <span className="hidden md:block">{health(host?.state ?? 'UNKNOWN')}</span>
                    <span className="hidden md:block">{health(status)}</span>
                    <span className="hidden text-right text-sm tabular-nums md:block">{ms}</span>
                    <span className="text-right text-sm tabular-nums">
                      <span className="mr-1 text-xs text-muted-foreground md:hidden">{ja ? '30日' : '30d'}</span>
                      {uptimeText(host?.uptime)}
                    </span>
                    <ChevronDown aria-hidden className="size-5 text-muted-foreground group-open:rotate-180" />
                    <span className="col-span-3 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground md:hidden">
                      {host?.state === 'UP' && status === 'up' ? (
                        health('up')
                      ) : (
                        <>
                          <span className="flex w-full items-center justify-between">
                            {ja ? 'サーバー' : 'Host'} {health(host?.state ?? 'UNKNOWN')}
                          </span>
                          <span className="flex w-full items-center justify-between">
                            {ja ? '診断' : 'Checks'} {health(status)}
                          </span>
                        </>
                      )}
                      <span>
                        {ja ? '応答 ' : 'Response '}
                        {ms}
                      </span>
                    </span>
                  </summary>
                  <div className="grid items-center gap-4 px-4 pt-1 pb-4 sm:grid-cols-2 sm:gap-8 sm:px-6">
                    <div>
                      <p className="mb-2 text-sm font-medium">{region}.net.aki.sh</p>
                      <dl className="space-y-1.5 text-sm">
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
                    <ServerHistory
                      location={name}
                      label={ja ? 'サーバー · Kener' : 'Host · Kener'}
                      server={host}
                      ja={ja}
                      loading={!data}
                    />
                  </div>
                </details>
              );
            })}
            <details className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 rounded-2xl px-4 text-sm text-muted-foreground hover:bg-accent sm:px-6 [&::-webkit-details-marker]:hidden">
                {ja ? '補助サーバー（HTTPS のみ）' : 'Supplemental servers (HTTPS only)'}
                <ChevronDown aria-hidden className="size-5 shrink-0 group-open:rotate-180" />
              </summary>
              <div className="grid gap-4 px-4 pb-4 sm:grid-cols-2 sm:gap-8 sm:px-6">
                {extra.map(({ name, region }) => (
                  <ServerHistory key={region} server={servers?.[region]} label={name} ja={ja} loading={!data} />
                ))}
              </div>
            </details>
          </div>
        </div>
        {updated}
      </section>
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
