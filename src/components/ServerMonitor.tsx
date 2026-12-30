'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, RefreshCw, Mail, Activity } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { watches } from '@/lib/watch';
import { day } from '@/lib/expiry';
import type { Dashboard, Target, EventKind } from '@/lib/monitor';
import SettingSwitch from './SettingSwitch';
import Picker from './Picker';
import { Badge, More, pill } from './ui';

const field = 'h-11 w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base';
const card = 'rounded-3xl bg-card p-5 sm:p-6';
const api = '/api/monitor';
type Command = (action: string, params?: Record<string, unknown>) => Promise<boolean>;

function Interval({ value, change }: { value: number; change: (v: number) => void }) {
  const ja = useLocale() === 'ja';
  return (
    <Picker
      label={ja ? '監視間隔' : 'Check interval'}
      items={[5, 15, 60].map((v) => ({ value: String(v), label: ja ? v + ' 分ごと' : 'Every ' + v + ' min' }))}
      value={String(value)}
      onChange={(v) => change(Number(v))}
    />
  );
}

function Site({ target: t, run, busy, now }: { target: Target; run: Command; busy: boolean; now: number }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const s = t.latest;
  const stale = s && now - s.at > (t.minutes + 3) * 60000;
  const state = t.paused ? 'paused' : stale ? 'late' : (s?.health ?? 'pending');
  const label = ja
    ? { paused: '停止中', late: '更新遅延', pending: '初回測定待ち', up: '正常', suspect: '再確認待ち', down: '障害' }
    : { paused: 'Paused', late: 'Overdue', pending: 'Pending', up: 'Up', suspect: 'Retry pending', down: 'Down' };
  const names: Record<EventKind, string> = ja
    ? { down: '障害', recovered: '復旧', tls: '証明書の期限', domain: 'ドメインの期限', dns: 'DNS 変更' }
    : { down: 'Down', recovered: 'Recovered', tls: 'TLS expiry', domain: 'Domain expiry', dns: 'DNS changed' };
  const [period, setPeriod] = useState(30);
  const days = Array.from({ length: period }, (_, i) => {
    const date = new Date(now - (period - i - 1) * day).toISOString().slice(0, 10);
    return t.days.find((d) => d.date === date) ?? { date, good: 0, total: 0, ms: null };
  });
  const total = days.reduce((n, d) => n + d.total, 0);
  const good = days.reduce((n, d) => n + d.good, 0);
  const ratio = (n: number, d: number) => (d ? ((100 * n) / d).toFixed(2) + '%' : '—');
  const date = (v: number) => new Date(v).toLocaleString(locale);
  const expiry = (v?: number | null) => (v ? new Date(v).toLocaleDateString(locale) : '—');
  const id = t.id;
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t.host}</h2>
        <Badge
          tone={state === 'up' ? 'good' : state === 'down' ? 'bad' : state === 'late' || state === 'suspect' ? 'warn' : 'neutral'}
        >
          {label[state]}
        </Badge>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {s
          ? (ja ? '最終測定 ' : 'Last checked ') + date(s.at)
          : ja
            ? '初回の測定結果を待っています。'
            : 'Waiting for the first reading.'}
      </p>
      <div className="my-4 flex flex-wrap gap-2">
        {[7, 30, 90].map((n) => (
          <button key={n} aria-pressed={n === period} className={pill(period === n, true)} onClick={() => setPeriod(n)}>
            {n}
            {ja ? '日' : ' days'}
          </button>
        ))}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          [ja ? '稼働率' : 'Uptime', ratio(good, total)],
          [ja ? '直近の応答時間' : 'Latest latency', s?.ms != null ? s.ms + ' ms' : '—'],
          ['HTTPS', s?.status ? 'HTTP ' + s.status : '—'],
          [ja ? '成功 / 測定回数' : 'Successful / total', good + ' / ' + total],
          [ja ? '証明書の期限' : 'TLS expiry', expiry(s?.tls)],
          [ja ? 'ドメインの期限' : 'Domain expiry', expiry(s?.domain)],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex gap-px" aria-hidden>
        {days.map((d) => (
          <span
            key={d.date}
            title={d.date + ' · ' + ratio(d.good, d.total)}
            className={
              'h-7 min-w-0 flex-1 rounded-sm ' +
              (!d.total ? 'bg-border' : d.good === d.total ? 'bg-good' : d.good ? 'bg-warn' : 'bg-bad')
            }
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{days[0].date}</span>
        <span>{ja ? '灰色は測定なし' : 'Gray = no data'}</span>
        <span>{days.at(-1)?.date}</span>
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer py-2 text-sm font-medium text-primary">
          {ja ? '障害・変更履歴' : 'Incidents and changes'} ({t.events.length})
        </summary>
        {!t.events.length && <p className="text-sm text-muted-foreground">{ja ? 'まだ記録はありません。' : 'No events yet.'}</p>}
        <div className="max-h-72 overflow-auto">
          {t.events.map((e, i) => (
            <div key={i} className="py-2 text-sm">
              <b>{names[e.kind]}</b> · {date(e.at)}
              <div className="text-xs text-muted-foreground">
                {
                  (ja
                    ? { sent: 'メール送信済み', pending: '送信待ち', failed: '送信失敗', off: '通知なし' }
                    : { sent: 'Email sent', pending: 'Queued', failed: 'Delivery failed', off: 'No email' })[e.delivery]
                }
              </div>
              <p className="whitespace-pre-wrap text-muted-foreground">{e.detail}</p>
            </div>
          ))}
        </div>
      </details>
      <details>
        <summary className="cursor-pointer py-2 text-sm font-medium text-primary">
          {ja ? '日別集計・DNS レコード' : 'Daily totals and DNS'}
        </summary>
        <p className="mb-3 whitespace-pre-wrap font-mono text-xs">{s?.dns?.join('\n') || '—'}</p>
        <div className="max-h-56 overflow-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr>
                <th>UTC</th>
                <th>{ja ? '稼働率' : 'Uptime'}</th>
                <th>{ja ? '成功 / 全体' : 'Up / total'}</th>
                <th>{ja ? '平均' : 'Avg'}</th>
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
      <fieldset disabled={busy} className="mt-2 min-w-0">
        <SettingSwitch
          label={ja ? 'メール通知' : 'Email alerts'}
          checked={t.notify}
          onChange={() => void run('notify', { id, value: !t.notify })}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Interval value={t.minutes} change={(minutes) => void run('interval', { id, minutes })} />
          <button className="quiet-action" onClick={() => void run('pause', { id, value: !t.paused })}>
            {t.paused ? (ja ? '再開' : 'Resume') : ja ? '一時停止' : 'Pause'}
          </button>
          <button
            className="ml-auto min-h-11 px-2 text-sm text-bad"
            onClick={() => {
              if (confirm(t.host + (ja ? ' の監視と履歴を削除しますか？' : ' — remove monitor and history?')))
                void run('remove', { id });
            }}
          >
            {ja ? '削除' : 'Delete'}
          </button>
        </div>
      </fieldset>
    </section>
  );
}

export default function ServerMonitor() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [data, setData] = useState<Dashboard | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [now, setNow] = useState(0);
  const [email, setEmail] = useState(''),
    [sent, setSent] = useState(false),
    [code, setCode] = useState('');
  const [host, setHost] = useState(''),
    [minutes, setMinutes] = useState(15),
    [notify, setNotify] = useState(true),
    [saved, setSaved] = useState<string[]>([]);
  const serial = useRef(0),
    pending = useRef(false);
  const message = ja ? '接続できません。もう一度お試しください。' : 'Unable to connect. Please try again.';
  const errors: Record<string, string> = ja
    ? {
        email: 'メールアドレスを確認してください。',
        limit: '時間をおいて再度お試しください。',
        code: 'コードが違うか、有効期限が切れています。',
        expired: '再度ログインしてください。',
        duplicate: '登録済みか、上限の5件に達しています。',
        host: '名前解決できる公開ドメインを指定してください。',
        mail: 'メールを送信できませんでした。',
      }
    : {
        email: 'Check your email address.',
        limit: 'Please wait before retrying.',
        code: 'Incorrect or expired code.',
        expired: 'Please sign in again.',
        duplicate: 'Already registered or five domains reached.',
        host: 'Use a publicly resolvable domain.',
        mail: 'Email delivery failed.',
      };
  const run: Command = async (action, params = {}) => {
    if (pending.current) return false;
    pending.current = true;
    serial.current++;
    setBusy(true);
    setError('');
    try {
      const r = await fetch(
        api,
        action === 'refresh'
          ? { cache: 'no-store', signal: AbortSignal.timeout(12000) }
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action, locale, ...params }),
              signal: AbortSignal.timeout(30000),
            },
      );
      const v = await r.json();
      if (!r.ok) {
        if (v.error === 'expired') {
          setData({ email: null, targets: [] });
          setSent(false);
        }
        setError(errors[v.error] ?? message);
        return false;
      }
      if (action === 'code') setSent(true);
      else {
        setData(v);
        setNow(Date.now());
        setSent(false);
        setCode('');
        if (!v.email) setEmail('');
        if (action === 'add') setHost('');
      }
      return true;
    } catch {
      setError(message);
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (pending.current) return;
      const n = ++serial.current;
      try {
        const r = await fetch(api, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw Error();
        const v = await r.json();
        if (active && serial.current === n) {
          setData(v);
          setNow(Date.now());
          setError((old) => (old === message ? '' : old));
        }
      } catch {
        if (active && serial.current === n) {
          setError(message);
          setNow(Date.now());
        }
      }
    };
    try {
      setSaved(watches(localStorage.getItem('net.watch.1')).map((w) => w.host));
    } catch {
      /* Private browsing can disable local storage. */
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    const resume = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [message]);
  return (
    <div className="mx-auto max-w-3xl space-y-3 [overflow-wrap:anywhere]">
      <Link className="inline-flex min-h-10 items-center gap-1 text-sm" href={'/' + locale + '/monitor'}>
        <ChevronLeft className="size-4" />
        {ja ? 'モニター' : 'Monitor'}
      </Link>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{ja ? '常時監視' : 'Continuous monitoring'}</h1>
        <button
          disabled={busy}
          className="quiet-action"
          aria-label={ja ? '表示を更新' : 'Refresh'}
          onClick={() => void run('refresh')}
        >
          <RefreshCw className="size-4" />
        </button>
      </div>
      {error && (
        <p role="alert" className="rounded-2xl bg-bad-soft p-3 text-sm text-bad">
          {error}
        </p>
      )}
      {!data && !error && <p role="status">{ja ? '読み込み中…' : 'Loading…'}</p>}
      {data && !data.email && (
        <section className={card}>
          <Activity className="mb-3 size-7 text-primary" />
          <h2 className="text-xl font-semibold">{ja ? 'サイトの障害と復旧をメールでお知らせ' : 'Get outage and recovery emails'}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {ja
              ? 'ブラウザを閉じても、最大5件の公開ドメインを5・15・60分間隔で確認します。稼働率は最長90日分を比較できます。'
              : 'Monitor up to five public domains every 5, 15 or 60 minutes, even with the browser closed. Compare up to 90 days of uptime.'}
          </p>
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              void run(sent ? 'login' : 'code', { email, code });
            }}
          >
            <label className="block text-sm font-medium">
              {sent ? (ja ? '8桁の確認コード' : '8-digit code') : ja ? 'メールアドレス' : 'Email'}
              {sent ? (
                <input
                  key="code"
                  autoFocus
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  className={field + ' mt-2'}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              ) : (
                <input
                  key="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  placeholder="you@example.com"
                  className={field + ' mt-2'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              )}
            </label>
            <p role="status" className="my-3 text-sm text-muted-foreground">
              {sent
                ? ja
                  ? email + ' に送信しました。10分以内に入力してください。'
                  : 'Sent to ' + email + '. Valid for 10 minutes.'
                : ja
                  ? '初回ログイン時にアカウントが作成されます。'
                  : 'An account is created on first sign-in.'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button disabled={busy} className="primary-action">
                <Mail className="size-4" />
                {busy ? '…' : sent ? (ja ? 'ログイン' : 'Sign in') : ja ? '確認コードを送信' : 'Send code'}
              </button>
              {sent && (
                <button
                  type="button"
                  disabled={busy}
                  className="min-h-11 text-sm text-primary"
                  onClick={() => {
                    setCode('');
                    setSent(false);
                    setError('');
                  }}
                >
                  {ja ? 'メール変更・再送' : 'Change email or resend'}
                </button>
              )}
            </div>
          </form>
        </section>
      )}
      {data?.email && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{data.email}</span>
            <button className="min-h-10 text-primary" disabled={busy} onClick={() => void run('logout')}>
              {ja ? 'ログアウト' : 'Sign out'}
            </button>
          </div>
          {data.targets.map((t) => (
            <Site key={t.id} target={t} run={run} busy={busy} now={now} />
          ))}
          {data.targets.length < 5 && (
            <form
              className={card}
              onSubmit={(e) => {
                e.preventDefault();
                void run('add', { host, minutes, notify });
              }}
            >
              <h2 className="mb-3 font-semibold">
                {ja ? '監視対象を追加' : 'Add monitor'} · {data.targets.length}/5
              </h2>
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label={ja ? 'ドメイン名' : 'Domain'}
                  className={field + ' min-w-36 flex-1'}
                  required
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="example.org"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                />
                <Interval value={minutes} change={setMinutes} />
              </div>
              {saved.some((h) => !data.targets.some((t) => t.host === h)) && (
                <div className="my-3 flex flex-wrap items-center gap-2 text-sm">
                  {ja ? 'この端末から選択' : 'From this device'}
                  {saved
                    .filter((h) => !data.targets.some((t) => t.host === h))
                    .map((h) => (
                      <button className="rounded-full bg-muted px-3 py-2 text-left" type="button" key={h} onClick={() => setHost(h)}>
                        {h}
                      </button>
                    ))}
                </div>
              )}
              <SettingSwitch label={ja ? 'メール通知' : 'Email alerts'} checked={notify} onChange={() => setNotify(!notify)} />
              <button disabled={busy} className="primary-action">
                {ja ? '監視を開始' : 'Start monitoring'}
              </button>
            </form>
          )}
        </>
      )}
      <More label={ja ? '監視方法と通知条件' : 'Checks and alerts'}>
        <div className="space-y-2 text-sm text-muted-foreground">
          {ja ? (
            <>
              <p>
                大阪から HTTPS でトップページを確認します。転送先はたどらず、HTTP 200〜399
                を成功とします。稼働率は測定回数に対する成功の割合です。未測定の時間は含みません。
              </p>
              <p>
                2回連続で失敗すると障害、次の成功で復旧を通知します。DNS
                の変更（通知は1時間に1通まで）と、証明書・ドメインの期限まで30日・7日・1日・当日にも通知します。ドメイン登録情報は1日ごとに確認し、取得できない値は前回の情報を表示します。
              </p>
              <p>日別集計は UTC 基準で90日間、イベントは90日以内の最新50件を表示します。</p>
            </>
          ) : (
            <>
              <p>
                We check the HTTPS root from Osaka. HTTP 200–399 counts as success without following redirects. Uptime is the share of
                successful checks, excluding gaps.
              </p>
              <p>
                Two consecutive failures trigger an incident. The next success triggers recovery. Alerts also cover DNS changes (one
                email per hour) and TLS or domain expiry at 30, 7, 1 and 0 days. Registration is checked daily. Missing DNS and expiry
                values retain the last reading.
              </p>
              <p>Daily totals use UTC. View 90 days and the latest 50 events within this period.</p>
            </>
          )}
          <Link href={'/' + locale + '/privacy'}>{ja ? 'プライバシー' : 'Privacy'}</Link>
        </div>
      </More>
      {data?.email && (
        <button
          disabled={busy}
          className="min-h-11 px-2 text-sm text-bad"
          onClick={() => {
            if (confirm(ja ? 'アカウントとすべての常時監視データを削除しますか？' : 'Delete this account and all monitoring data?'))
              void run('erase');
          }}
        >
          {ja ? 'アカウントを削除' : 'Delete account'}
        </button>
      )}
    </div>
  );
}
