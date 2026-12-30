'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Plus, RefreshCw, Mail, Activity } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { watches } from '@/lib/watch';
import PageTabs from './PageTabs';
import { MonitorStatus, StatusBadge } from './MonitorStatus';
import MonitorQuality from './MonitorQuality';
import type { Dashboard, Target, EventKind } from '@/lib/monitor';
import SettingSwitch from './SettingSwitch';
import Picker from './Picker';
import { Badge, More, CopyButton } from './ui';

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

function Endpoint({ target, channel, run, busy }: { target: Target; channel: 'discord' | 'webhook'; run: Command; busy: boolean }) {
  const ja = useLocale() === 'ja';
  const [url, setUrl] = useState('');
  const [notice, setNotice] = useState('');
  const connected = target.channels.includes(channel);
  const name = channel === 'discord' ? 'Discord' : 'Webhook';
  const id = target.id;
  const save = async (value: string | null) => {
    setNotice('');
    if (await run('channel', { id, channel, url: value })) {
      setUrl('');
      setNotice(value ? (ja ? '保存しました。' : 'Saved.') : '');
    } else setNotice(ja ? '設定を変更できませんでした。' : 'Could not update settings.');
  };
  return (
    <form
      className="py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void save(url.trim());
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="font-medium" htmlFor={channel}>
          {name}
        </label>
        {connected && <Badge tone="good">{ja ? '設定済み' : 'Connected'}</Badge>}
      </div>
      {connected ? (
        <div className="mt-1 flex flex-wrap gap-x-4 text-sm">
          <button
            type="button"
            disabled={busy}
            className="min-h-11 text-primary"
            onClick={async () => {
              setNotice('');
              const ok = await run('test', { id, channel });
              setNotice(ok ? (ja ? 'テストを送信しました。' : 'Test sent.') : ja ? '送信できませんでした。' : 'Delivery failed.');
            }}
          >
            {ja ? 'テストを送信' : 'Send test'}
          </button>
          <button
            type="button"
            disabled={busy}
            className="min-h-11 text-bad"
            onClick={() => {
              if (confirm(name + (ja ? ' の通知先を削除しますか？' : ' — remove this endpoint?'))) void save(null);
            }}
          >
            {ja ? '解除' : 'Disconnect'}
          </button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            type="password"
            autoComplete="off"
            required
            id={channel}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={channel === 'discord' ? 'https://discord.com/api/webhooks/…' : 'https://example.org/hooks/…'}
            className={field + ' min-w-36 flex-1'}
          />
          <button disabled={busy || !url.trim()} className="quiet-action">
            {ja ? '保存' : 'Save'}
          </button>
        </div>
      )}
      <p role="status" className="text-sm text-muted-foreground">
        {notice}
      </p>
    </form>
  );
}

function Site({ target: t, run, busy, now }: { target: Target; run: Command; busy: boolean; now: number }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const id = t.id;
  const [tab, select] = useState('summary');
  const names: Record<EventKind, string> = ja
    ? { down: '障害', recovered: '復旧', tls: '証明書の期限', domain: 'ドメインの期限', dns: 'DNS 変更' }
    : { down: 'Outage', recovered: 'Recovery', tls: 'TLS expiry', domain: 'Domain expiry', dns: 'DNS changed' };
  const expiry = (v?: number | null) => (v ? new Date(v).toLocaleDateString(locale) : '—');
  const link = '/' + locale + '/status?site=' + t.publication;
  const delivery: Record<string, string> = ja
    ? { sent: '送信済み', pending: '送信待ち', failed: '送信失敗', off: '通知なし' }
    : { sent: 'Sent', pending: 'Queued', failed: 'Failed', off: 'Off' };
  return (
    <>
      <PageTabs
        label={ja ? '監視メニュー' : 'Monitor sections'}
        value={tab}
        onChange={select}
        items={[
          { id: 'summary', name: ja ? '概要' : 'Overview' },
          { id: 'events', name: ja ? '履歴' : 'Events' },
          { id: 'alerts', name: ja ? '通知' : 'Alerts' },
          { id: 'settings', name: ja ? '設定' : 'Settings' },
        ]}
      />
      {tab === 'summary' && (
        <>
          <MonitorStatus site={t} now={now} />
          <section className={card}>
            <h2 className="font-semibold">{ja ? '有効期限と DNS' : 'Expiry and DNS'}</h2>
            <dl className="my-3 grid grid-cols-2 gap-3">
              {[
                [ja ? '証明書' : 'Certificate', expiry(t.latest?.tls)],
                [ja ? 'ドメイン' : 'Domain', expiry(t.latest?.domain)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-sm text-muted-foreground">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            <details>
              <summary className="cursor-pointer py-2 text-sm font-medium text-primary">{ja ? 'DNS レコード' : 'DNS records'}</summary>
              <p className="whitespace-pre-wrap font-mono text-xs">{t.latest?.dns?.join('\n') || '—'}</p>
            </details>
          </section>
        </>
      )}
      {tab === 'events' && (
        <section className={card}>
          <h2 className="mb-3 text-lg font-semibold">{ja ? '障害・変更履歴' : 'Incidents and changes'}</h2>
          {!t.events.length && <p className="text-sm text-muted-foreground">{ja ? 'まだ記録はありません。' : 'No events yet.'}</p>}
          {t.events.map((e, i) => (
            <div key={i} className="py-3">
              <div className="flex flex-wrap justify-between gap-1 text-sm">
                <strong>{names[e.kind]}</strong>
                <time>{new Date(e.at).toLocaleString(locale)}</time>
              </div>
              <p className="my-1 whitespace-pre-wrap text-sm">{e.detail}</p>
              <p className="text-xs text-muted-foreground">
                {ja ? 'メール' : 'Email'} · {delivery[e.delivery]}
                {Object.entries(e.channels).map(([ch, status]) => (
                  <span key={ch} className="ml-3">
                    {ch === 'discord' ? 'Discord' : 'Webhook'} · {delivery[status]}
                  </span>
                ))}
              </p>
            </div>
          ))}
        </section>
      )}
      {tab === 'alerts' && (
        <section className={card}>
          <h2 className="text-lg font-semibold">{ja ? '通知先' : 'Notification channels'}</h2>
          <p className="my-2 text-sm text-muted-foreground">
            {ja
              ? '障害・復旧、DNS の変更、期限の通知を送ります。追加した通知先にはドメイン名とイベントの内容が送信されます。管理している HTTPS の URL を登録してください。'
              : 'Send incidents, DNS changes and expiry reminders. Each destination receives the domain and event details. Only use HTTPS URLs you control.'}
          </p>
          <SettingSwitch
            label={ja ? 'メール通知' : 'Email alerts'}
            checked={t.notify}
            disabled={busy}
            onChange={() => void run('notify', { id, value: !t.notify })}
          />
          <Endpoint target={t} channel="discord" busy={busy} run={run} />
          <Endpoint target={t} channel="webhook" busy={busy} run={run} />
          <p className="text-xs text-muted-foreground">
            {ja
              ? 'URL は暗号化して保存します。汎用 Webhook は JSON を POST します。'
              : 'URLs are encrypted at rest. Generic webhooks receive JSON via POST.'}
          </p>
        </section>
      )}
      {tab === 'settings' && (
        <>
          <section className={card}>
            <h2 className="text-lg font-semibold">{ja ? '公開ステータスページ' : 'Public status page'}</h2>
            <SettingSwitch
              label={ja ? 'リンクを知っている人に公開' : 'Anyone with the link'}
              hint={
                ja
                  ? 'ドメイン名、拠点別の結果、稼働率、障害と復旧の日時を表示します。非公開にすると以前のリンクは失効します。'
                  : 'Shares the domain, regional results, uptime and incident times. Turning off sharing revokes this URL.'
              }
              checked={!!t.publication}
              disabled={busy}
              onChange={() => void run('publish', { id, value: !t.publication })}
            />
            {t.publication && (
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <Link className="text-sm" href={link} target="_blank" rel="noreferrer">
                  {ja ? '公開ページを見る' : 'Open page'} ↗
                </Link>
                <CopyButton
                  text={() => location.origin + link}
                  labels={{ copy: ja ? 'リンクをコピー' : 'Copy link', copied: ja ? 'コピーしました' : 'Copied' }}
                />
              </div>
            )}
          </section>
          <section className={card}>
            <h2 className="mb-4 font-semibold">{ja ? '監視間隔と停止' : 'Schedule and controls'}</h2>
            <fieldset disabled={busy} className="flex min-w-0 flex-wrap items-center gap-2">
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
            </fieldset>
          </section>
        </>
      )}
    </>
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
  const [selection, choose] = useState('');
  const [adding, add] = useState(false);
  const current = data?.targets.find((t) => t.id === selection) ?? data?.targets[0];
  const [legacy, setLegacy] = useState('');
  const serial = useRef(0),
    pending = useRef(false);
  const message = ja ? '接続できません。もう一度お試しください。' : 'Unable to connect. Please try again.';
  const errors: Record<string, string> = ja
    ? {
        endpoint: '公開 HTTPS URL を確認してください。Discord は公式の Webhook URL を指定してください。',
        delivery: '送信先に接続できませんでした。',
        email: 'メールアドレスを確認してください。',
        limit: '時間をおいて再度お試しください。',
        code: 'コードが違うか、有効期限が切れています。',
        expired: '再度ログインしてください。',
        duplicate: '登録済みか、上限の5件に達しています。',
        host: '名前解決できる公開ドメインを指定してください。',
        mail: 'メールを送信できませんでした。',
      }
    : {
        endpoint: 'Check the HTTPS URL. Discord requires an official webhook URL.',
        delivery: 'Could not deliver the test.',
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
        if (action === 'add') {
          choose(v.targets.find((t: Target) => !data?.targets.some((old) => old.id === t.id))?.id ?? '');
          add(false);
          setHost('');
        }
        if (!v.email) {
          choose('');
          add(false);
          setHost('');
        }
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
      const rows = watches(localStorage.getItem('net.watch.1'));
      setSaved(rows.map((w) => w.host));
      if (rows.length) setLegacy(JSON.stringify(rows, null, 2));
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
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{ja ? 'モニター' : 'Monitor'}</h1>
        <button
          disabled={busy}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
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
          <h2 className="text-xl font-semibold">{ja ? '3拠点からサイトの稼働状況を監視' : 'Monitor uptime from three regions'}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {ja
              ? '大阪・フェニックス・シンガポールから最大5件を定期測定。障害と復旧をメール、Discord、Webhook でお知らせします。'
              : 'Track five domains from Osaka, Phoenix and Singapore. Get alerts by email, Discord or webhook.'}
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
          {!!current && (
            <div className="flex flex-wrap items-center gap-2">
              {data.targets.length > 1 ? (
                data.targets.map((t) => (
                  <button
                    key={t.id}
                    className="flex min-h-11 max-w-full items-center gap-2 rounded-2xl bg-card px-3 py-2 text-sm hover:bg-accent aria-pressed:bg-secondary"
                    aria-pressed={!adding && t.id === current.id}
                    onClick={() => {
                      choose(t.id);
                      add(false);
                    }}
                  >
                    <span className="min-w-0 text-left">{t.host}</span>
                    <StatusBadge site={t} now={now} />
                  </button>
                ))
              ) : (
                <>
                  <h2 className="text-lg font-semibold tracking-tight">{current.host}</h2>
                  <StatusBadge site={current} now={now} />
                </>
              )}
              {data.targets.length < 5 && (
                <button className="quiet-action ml-auto" onClick={() => add(!adding)}>
                  {adding ? (
                    ja ? (
                      '閉じる'
                    ) : (
                      'Close'
                    )
                  ) : (
                    <>
                      <Plus className="size-4" />
                      {ja ? '追加' : 'Add'}
                    </>
                  )}
                </button>
              )}
            </div>
          )}
          {current && !adding && <Site key={current.id} target={current} run={run} busy={busy} now={now} />}
          {(!current || adding) && data.targets.length < 5 && (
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
      {legacy && (
        <More label={ja ? '以前の端末内データ' : 'Previous local data'}>
          <p className="mb-3 text-sm">
            {ja
              ? '登録先はログイン後の追加フォームで選択できます。以前の履歴は端末に残り、自動送信されません。'
              : 'Pick a saved domain in the add form after sign-in. Previous readings stay on this device.'}
          </p>
          <button
            className="quiet-action"
            onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([legacy], { type: 'application/json' }));
              a.download = 'monitor-history.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            }}
          >
            {ja ? '履歴を保存' : 'Export history'} · JSON
          </button>
          <button
            className="ml-2 min-h-11 text-sm text-bad"
            onClick={() => {
              if (confirm(ja ? '以前の端末内データを削除しますか？' : 'Clear previous local monitor data?')) {
                localStorage.removeItem('net.watch.1');
                setLegacy('');
                setSaved([]);
              }
            }}
          >
            {ja ? '端末から削除' : 'Clear device data'}
          </button>
        </More>
      )}
      <More label={ja ? '回線品質・測定拠点' : 'Connection quality and regions'}>
        <MonitorQuality />
      </More>
      <More label={ja ? '監視方法と通知条件' : 'Checks and alerts'}>
        <div className="space-y-2 text-sm text-muted-foreground">
          {ja ? (
            <>
              <p>
                大阪・フェニックス・シンガポールから HTTPS
                でトップページを確認します。2拠点以上の判定が一致した回だけを集計します。転送先はたどらず、HTTP 200〜399
                を成功とします。稼働率は測定回数に対する成功の割合です。未測定の時間は含みません。
              </p>
              <p>
                2回連続で失敗すると障害、次の成功で復旧を通知します。DNS
                の変更（通知は各通知先に1時間1通まで）と、証明書・ドメインの期限まで30日・7日・1日・当日にも通知します。ドメイン登録情報は1日ごとに確認し、取得できない値は前回の情報を表示します。
              </p>
              <p>日別集計は UTC 基準で90日間、イベントは90日以内の最新50件を表示します。</p>
            </>
          ) : (
            <>
              <p>
                We check the HTTPS root from Osaka, Phoenix and Singapore. Only rounds with two matching votes count. HTTP 200–399
                counts as success without following redirects. Uptime is the share of successful checks, excluding gaps.
              </p>
              <p>
                Two consecutive failures trigger an incident. The next success triggers recovery. Alerts also cover DNS changes (one
                alert per channel per hour) and TLS or domain expiry at 30, 7, 1 and 0 days. Registration is checked daily. Missing DNS
                and expiry values retain the last reading.
              </p>
              <p>Daily totals use UTC. View 90 days and the latest 50 events within this period.</p>
            </>
          )}
          <Link href={'/' + locale + '/privacy'}>{ja ? 'プライバシー' : 'Privacy'}</Link>
        </div>
      </More>
      {data?.email && (
        <More label={ja ? 'アカウント' : 'Account'}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{data.email}</span>
            <button className="min-h-10 text-primary" disabled={busy} onClick={() => void run('logout')}>
              {ja ? 'ログアウト' : 'Sign out'}
            </button>
          </div>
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
        </More>
      )}
    </div>
  );
}
