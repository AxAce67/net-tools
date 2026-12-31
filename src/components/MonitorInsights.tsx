'use client';
import { useState, useEffect } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { decision, summary, type Target, type Dashboard } from '@/lib/monitor';
import { defaults, objective, type Trend } from '@/lib/monitorOps';
import { pill } from './ui';
import { RefreshCw, ZoomIn, ZoomOut } from 'lucide-react';

type Command = (action: string, params?: Record<string, unknown>) => Promise<boolean>;
const card = 'space-y-4 rounded-3xl bg-card p-4 sm:p-6';
const hint = 'text-sm leading-6 text-muted-foreground';
const field = 'mt-1 block h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base';
const ms = (value: number | null) => (value == null ? '—' : +value.toFixed(2) + ' ms');
const stamp = (date: string, locale: string) =>
  new Date(date).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
export function Spark({ t }: { t: Target }) {
  const series = (t.samples || []).slice(0, 30).reverse();
  const max = Math.max(1, ...series.map((s) => s.ms ?? 0));
  if (series.length < 2) return null;
  return (
    <svg aria-hidden className="mt-1 h-5 w-20 max-w-full text-primary" viewBox="0 0 90 24" preserveAspectRatio="none">
      <path
        d={series
          .map((s, i) =>
            s.ms == null
              ? ''
              : (i && series[i - 1].ms != null ? 'L' : 'M') + (i * 89) / (series.length - 1) + ' ' + (22 - (20 * s.ms) / max),
          )
          .join(' ')}
        stroke="currentColor"
        fill="none"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function MonthlyGoal({
  t,
  good,
  total,
  now,
  previous,
}: {
  t: Target;
  good: number;
  total: number;
  now: number;
  previous: boolean;
}) {
  const ja = useLocale() === 'ja',
    date = new Date(now);
  const days = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + (previous ? 0 : 1), 0)).getUTCDate();
  const goal = t.policy?.sla ?? defaults.sla!;
  const { allowed, met, remaining } = objective(good, total, goal, days);
  const minutes = (n: number) => +n.toFixed(2) + (ja ? ' 分' : ' min');
  return (
    <div className="rounded-2xl bg-muted p-4 text-sm">
      <strong>
        {ja ? '月間 SLA 目標' : 'Monthly SLA target'} · {goal}%
      </strong>{' '}
      · {met === null ? (ja ? '未測定' : 'No data') : met ? (ja ? '達成' : 'Met') : ja ? '未達' : 'Missed'}
      <p className={hint}>
        {ja ? '許容停止時間 ' : 'Allowed downtime '}
        {minutes(allowed)}
        {remaining !== null &&
          ' · ' + (remaining < 0 ? (ja ? '超過 ' : 'Over ') : ja ? '残り ' : 'Remaining ') + minutes(Math.abs(remaining))}
      </p>
      <p className="text-xs leading-5 text-muted-foreground">
        {ja
          ? 'この月の測定成功率を月全体に換算した目安です。未測定の期間は除きます。'
          : 'Projected from this month’s valid checks. Missing intervals are excluded.'}
      </p>
    </div>
  );
}
export function Budget({ target, now }: { target: Target; now: number }) {
  const ja = useLocale() === 'ja',
    goal = target.policy?.goal ?? defaults.goal;
  const { good, total, rate } = summary(target, now);
  const { met, allowed, remaining } = objective(good, total, goal, 30);
  const min = (n: number) => +n.toFixed(2) + (ja ? ' 分' : ' min');
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>
          {ja ? 'SLO · 30日' : 'SLO · 30 days'} · {goal}%
        </strong>
        <span className={met === null ? hint : met ? 'text-good' : 'text-bad'}>
          {rate} {met === null ? (ja ? '未測定' : 'No data') : met ? (ja ? '達成' : 'Met') : ja ? '未達' : 'Missed'}
        </span>
      </div>
      {remaining !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div
            className={'h-full rounded-full ' + (met ? 'bg-good' : 'bg-bad')}
            style={{ width: (met && allowed ? Math.min(100, Math.max(0, (100 * remaining) / allowed)) : 100) + '%' }}
          />
        </div>
      )}
      <p className={hint}>
        {ja ? '許容停止時間 ' : 'Downtime budget '}
        {min(allowed)}
        {remaining !== null &&
          ' · ' + (remaining < 0 ? (ja ? '超過 ' : 'Over ') : ja ? '残り ' : 'Remaining ') + min(Math.abs(remaining))}
      </p>
      <p className="text-xs leading-5 text-muted-foreground">
        {ja
          ? '直近30日（UTC）の有効な測定の成功率を30日分の時間に換算。未測定は除外します。'
          : 'Projected from successful checks over 30 UTC days. Missing checks are excluded.'}{' '}
        ({good}/{total})
      </p>
    </div>
  );
}
function diagnosis(t: Target, ja: boolean) {
  const s = t.latest;
  if (!s) return '';
  if (s.uncertain || decision(s) === null)
    return ja
      ? '測定データが不足しています。測定拠点や外部データの取得状況を確認してください。'
      : 'Insufficient evidence. Check region and provider availability.';
  if (decision(s) || (!s.status && !s.failure && s.health === 'up'))
    return s.health === 'down' ? (ja ? '復旧を確認中です。' : 'Confirming recovery.') : '';
  const reason = s.failure || (s.status != null ? 'HTTP ' + s.status : t.checks?.mode?.toUpperCase()) || 'HTTPS';
  const advice = [
    [
      /DNS|ENOTFOUND|EAI_AGAIN|PROPAGATION/,
      'DNS の応答と期待するレコードを確認してください。',
      'Check DNS responses and expected records.',
    ],
    [/TLS|CERT/, '証明書の期限、ホスト名、証明書チェーンを確認してください。', 'Check certificate expiry, hostname and chain.'],
    [
      /Timeout|TIMEDOUT|TIMEOUT| ms >/,
      '応答時間の推移と判定の上限を確認してください。',
      'Compare recent latency with the configured limit.',
    ],
    [/Content|Header/, 'API のレスポンスと設定した条件を比較してください。', 'Compare the API response with the configured checks.'],
    [/Heartbeat/, '送信側の実行間隔、キー、実行ログを確認してください。', 'Check sender logs, interval and key.'],
    [/HTTP [45]/, 'サーバーのアクセスログと期待するステータスを確認してください。', 'Check server logs and the expected status.'],
    [/ECONNREFUSED/, '接続を拒否されました。サービスの起動状態を確認してください。', 'Connection refused. Check the service.'],
  ] as const;
  return (
    reason +
    ' · ' +
    (advice.find(([re]) => re.test(reason))?.[ja ? 1 : 2] ??
      (ja ? '測定結果と対象サービスのログを照合してください。' : 'Compare this check with service logs.'))
  );
}
export function Insights({ t, now, run }: { t: Target; now: number; run?: Command }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [hours, period] = useState(24),
    [cursor, move] = useState(-1),
    [zoom, scale] = useState(1);
  const [record, show] = useState<{ key: string; data?: Trend }>();
  const [anchor, center] = useState(-1);
  const key = t.id + ':' + hours;
  const latest = t.latest?.at;
  const timing = !['heartbeat', 'domain'].includes(t.checks?.mode || '');
  useEffect(() => {
    if (!timing) return;
    const controller = new AbortController();
    fetch('/api/monitor/history?id=' + t.id + '&hours=' + hours, { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!controller.signal.aborted) show({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) show({ key });
      });
    return () => controller.abort();
  }, [key, t.id, hours, latest, timing]);
  const data = record?.key === key ? record.data : undefined;
  const points = data?.points || [],
    n = points.length,
    index = cursor < 0 ? n - 1 : Math.min(n - 1, cursor);
  const size = Math.ceil(n / zoom),
    first = Math.min(n - size, Math.max(0, (anchor < 0 ? n - 1 : anchor) - Math.floor(size / 2)));
  const visible = points.slice(first, first + size),
    max = Math.max(1, ...visible.map((p) => p.ms ?? 0));
  const current = points[index],
    reason = diagnosis(t, ja);
  const waiting = t.requested && Date.parse(t.requested) > (latest || 0) && now - Date.parse(t.requested) < 90000;
  return (
    <>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{ja ? '判定と稼働率' : 'Health and uptime'}</h2>
          {run && !t.paused && (
            <button disabled={!!waiting} className="quiet-action" onClick={() => void run('recheck', { id: t.id })}>
              <RefreshCw className="size-4" />
              {waiting
                ? ja
                  ? '再測定待ち'
                  : 'Queued'
                : ['browser', 'heartbeat'].includes(t.checks?.mode || '')
                  ? ja
                    ? '受信を再確認'
                    : 'Check last beat'
                  : ja
                    ? '今すぐ再測定'
                    : 'Check now'}
            </button>
          )}
        </div>
        {reason && (
          <p role="status" className="rounded-xl bg-muted p-3 text-sm leading-6">
            {reason}
          </p>
        )}
        {t.latest?.info && <p className={hint + ' break-all'}>{t.latest.info}</p>}
        <Budget target={t} now={now} />
      </section>
      {timing && (
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{ja ? '応答時間' : 'Latency'}</h2>
            <div className="flex flex-wrap gap-1">
              {[1, 24, 168, 720].map((h, i) => (
                <button
                  key={h}
                  className={pill(h === hours, true)}
                  aria-pressed={h === hours}
                  onClick={() => {
                    period(h);
                    move(-1);
                    center(-1);
                    scale(1);
                  }}
                >
                  {(ja ? ['1時間', '24時間', '7日', '30日'] : ['1h', '24h', '7d', '30d'])[i]}
                </button>
              ))}
            </div>
          </div>
          {!data ? (
            <p role="status" className={hint}>
              {record?.key === key ? (ja ? '履歴を取得できませんでした。' : 'History unavailable.') : ja ? '集計中…' : 'Loading…'}
            </p>
          ) : !n ? (
            <p className={hint}>{ja ? 'この期間に測定はありません。' : 'No checks in this period.'}</p>
          ) : (
            <>
              <dl className="grid grid-cols-3 gap-2">
                {(['p50', 'p95', 'p99'] as const).map((k) => (
                  <div key={k}>
                    <dt className={hint}>{k.toUpperCase()}</dt>
                    <dd className="text-sm font-semibold tabular-nums sm:text-xl">{ms(data[k])}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap items-center justify-between gap-1 text-sm">
                <span>
                  {stamp(current.at, locale)} · <strong>{ms(current.ms)}</strong>
                </span>
                <div className="flex items-center">
                  <button
                    className="quiet-action"
                    aria-label={ja ? '縮小' : 'Zoom out'}
                    disabled={zoom <= 1}
                    onClick={() => {
                      center(index);
                      scale(zoom / 2);
                    }}
                  >
                    <ZoomOut className="size-4" />
                  </button>
                  {zoom}×
                  <button
                    className="quiet-action"
                    aria-label={ja ? '拡大' : 'Zoom in'}
                    disabled={size <= 4 || zoom >= 8}
                    onClick={() => {
                      center(index);
                      scale(zoom * 2);
                    }}
                  >
                    <ZoomIn className="size-4" />
                  </button>
                </div>
              </div>
              <div
                className="relative flex h-36 items-end overflow-hidden rounded-xl bg-muted px-1 pt-2"
                style={{ touchAction: 'pan-y', gap: size < 100 ? 1 : 0 }}
                onPointerMove={(e) => {
                  if (e.pointerType === 'touch' && !e.buttons) return;
                  const box = e.currentTarget.getBoundingClientRect();
                  move(first + Math.max(0, Math.min(size - 1, Math.floor(((e.clientX - box.left) * size) / box.width))));
                }}
                onPointerDown={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  move(first + Math.min(size - 1, Math.floor(((e.clientX - box.left) * size) / box.width)));
                }}
              >
                {visible.map((p, i) => (
                  <span
                    key={p.at}
                    className={
                      'min-w-0 max-w-full flex-1 rounded-t-sm ' +
                      (p.failed ? 'bg-bad' : p.ms === null ? 'bg-border' : 'bg-primary') +
                      (first + i === index ? ' opacity-100' : ' opacity-60')
                    }
                    style={{ height: Math.max(4, ((p.ms || 0) * 100) / max) + '%' }}
                  />
                ))}
              </div>
              <input
                className="block h-8 w-full accent-primary"
                type="range"
                min={0}
                max={Math.max(0, n - 1)}
                value={index}
                aria-label={ja ? '履歴の時刻' : 'History time'}
                aria-valuetext={stamp(current.at, locale) + ' ' + ms(current.ms)}
                onChange={(e) => {
                  move(+e.target.value);
                  center(+e.target.value);
                }}
              />
              <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                <span>{stamp(visible[0].at, locale)}</span>
                <span>{stamp(visible[size - 1].at, locale)}</span>
              </div>
              <p className={hint}>
                {ja ? '選択区間の測定 ' : 'Selected checks '}
                {current.total} · {ja ? '失敗 ' : 'Failures '}
                {current.failed} {current.failure}
              </p>
              <p className="text-xs leading-5 text-muted-foreground">
                {ja
                  ? '棒は測定のある区間の平均です。赤は失敗を含む区間、灰色は応答時間なし。変更前の失敗記録は含みません。パーセンタイルの対象件数 '
                  : 'Bars show interval averages in order of observation. Red includes failures, grey has no latency. Older failures were not recorded. Percentile sample size '}
                {data.count}
              </p>
            </>
          )}
        </section>
      )}
    </>
  );
}
export function PolicyForm({ t, data, run }: { t: Target; data: Dashboard; run: Command }) {
  const ja = useLocale() === 'ja',
    p = { ...defaults, ...t.policy };
  return (
    <form
      className={card}
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const policy = Object.fromEntries(Object.keys(defaults).map((k) => [k, k === 'events' ? f.get(k) : Number(f.get(k))]));
        void run('policy', { id: t.id, policy, upstream: f.get('upstream') });
      }}
    >
      <h2 className="font-semibold">{ja ? '判定条件と通知ルール' : 'Detection and alert rules'}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['failures', 'recoveries', 'timeout', 'goal', 'start', 'end'] as const).map((k, i) => (
          <label key={k} className="text-sm">
            {
              (ja
                ? [
                    '障害とする連続失敗数',
                    '復旧とする連続成功数',
                    '判定上限（秒、0 は標準）',
                    '30日間の SLO（%）',
                    '通知開始（UTC 時）',
                    '通知終了（UTC 時）',
                  ]
                : [
                    'Failures to open',
                    'Successes to recover',
                    'Deadline (s, 0 = default)',
                    'Uptime goal (%)',
                    'Notify from (UTC hour)',
                    'Until (UTC hour)',
                  ])[i]
            }
            <input
              type="number"
              required
              name={k}
              min={[1, 1, 0, 90, 0, 0][i]}
              max={[10, 10, 30, 100, 23, 23][i]}
              step={k === 'goal' ? 0.001 : 1}
              className={field}
              defaultValue={p[k]}
            />
          </label>
        ))}
        <label className="text-sm">
          {ja ? '月間 SLA 目標（%）' : 'Monthly SLA target (%)'}
          <input className={field} type="number" min={90} max={100} step={0.001} name="sla" defaultValue={p.sla} required />
        </label>
        {(['priority', 'minimum'] as const).map((k) => (
          <label key={k} className="text-sm">
            {k === 'priority' ? (ja ? '監視の重要度' : 'Priority') : ja ? '通知する最低重要度' : 'Minimum alert priority'}
            <select className={field} defaultValue={p[k]} name={k}>
              {[3, 2, 1].map((v, i) => (
                <option key={v} value={v}>
                  P{i + 1} · {(ja ? ['高', '標準', '低'] : ['High', 'Normal', 'Low'])[i]}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="text-sm">
          {ja ? '通知の種類' : 'Alert types'}
          <select className={field} name="events" defaultValue={p.events}>
            <option value="all">{ja ? 'すべて' : 'All'}</option>
            <option value="incidents">{ja ? '障害・復旧・再通知' : 'Incidents only'}</option>
          </select>
        </label>
        <label className="min-w-0 text-sm">
          {ja ? '依存する上流の監視' : 'Upstream monitor'}
          <select className={field} name="upstream" defaultValue={t.upstream || ''}>
            <option value="">{ja ? 'なし' : 'None'}</option>
            {data.targets
              .filter((x) => x.id !== t.id)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label || x.host} · {x.checks?.mode || 'HTTPS'}
                </option>
              ))}
          </select>
        </label>
      </div>
      <p className={hint}>
        {ja
          ? '開始と終了が同じなら終日通知します。上流の障害中は障害・復旧通知を抑制し、履歴に理由を残します。判定上限は各方式の標準タイムアウトを短縮します。'
          : 'Equal hours allow all day. An upstream outage suppresses incident alerts. The deadline caps each method’s built-in timeout.'}
      </p>
      <button className="primary-action">{ja ? 'ルールを保存' : 'Save rules'}</button>
    </form>
  );
}
