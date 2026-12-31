'use client';
import { Insights, PolicyForm } from './MonitorInsights';
import { askConfirm } from './askConfirm';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Desk, { SignInOptions, CheckFields, Samples } from './MonitorDesk';
import { monitorLimit, checkName, type Checks } from '@/lib/monitor';
import { RefreshCw, Mail, Activity, CircleHelp } from 'lucide-react';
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
      items={[1, 5, 15, 60].map((v) => ({ value: String(v), label: ja ? v + ' 分ごと' : 'Every ' + v + ' min' }))}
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
      className="mt-3 rounded-2xl bg-background p-4"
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
        <div className="mt-2 flex flex-wrap gap-2 text-sm [&>button]:rounded-full [&>button]:bg-muted [&>button]:px-4 [&>button]:hover:bg-accent">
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
            onClick={async () => {
              if (await askConfirm(name + (ja ? ' の通知先を削除しますか？' : ' — remove this endpoint?'))) void save(null);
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

function DnsChanges({ id, ja }: { id: string; ja: boolean }) {
  const [rows, set] = useState<{ at: string; detail: string }[] | null>();
  const [type, pick] = useState('');
  const [open, toggle] = useState(false);
  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    fetch('/api/monitor/dns-history?id=' + id, { signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const changes = await r.json();
        if (!ctl.signal.aborted) set(changes);
      })
      .catch(() => {
        if (!ctl.signal.aborted) set(null);
      });
    return () => ctl.abort();
  }, [id, open]);
  const filtered = rows?.flatMap((r) => {
    const lines = r.detail.split('\n').filter((line) => !type || line.startsWith(type));
    return lines.length ? [{ ...r, lines }] : [];
  });
  return (
    <details onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary className="cursor-pointer py-2 text-sm font-medium text-primary">{ja ? 'DNS 変更履歴' : 'DNS change history'}</summary>
      <p className="text-xs text-muted-foreground">
        {ja
          ? '過去90日、最新250件まで。長い変更は一部省略されます。'
          : 'Last 90 days, up to 250 changes. Long diffs may be truncated.'}
      </p>
      <div className="flex gap-2 py-3">
        {['', '+', '−'].map((sign, i) => (
          <button
            className={'rounded-full px-4 py-2 text-sm ' + (sign === type ? 'bg-primary text-primary-foreground' : 'bg-secondary')}
            key={sign}
            aria-pressed={sign === type}
            onClick={() => pick(sign)}
          >
            {(ja ? ['すべて', '追加', '削除'] : ['All', 'Added', 'Removed'])[i]}
          </button>
        ))}
      </div>
      <div className="max-h-96 overflow-auto text-sm">
        {!rows
          ? rows === null
            ? ja
              ? '取得できません。開き直して再試行してください。'
              : 'Reopen to retry.'
            : '…'
          : !filtered?.length
            ? ja
              ? '該当する変更はありません。'
              : 'No matching changes.'
            : filtered.map(({ at, lines }, i) => (
                <div key={i} className="pb-4">
                  <time>{new Date(at).toLocaleString(ja ? 'ja' : 'en')}</time>
                  {lines.map((line, n) => (
                    <p key={n} className={'break-all font-mono text-xs ' + (line.startsWith('+') ? 'text-good' : 'text-warn')}>
                      {line}
                    </p>
                  ))}
                </div>
              ))}
      </div>
    </details>
  );
}

function Site({
  tab,
  select,
  target: t,
  data,
  run,
  busy,
  now,
}: {
  tab: string;
  select: (tab: string) => void;
  target: Target;
  data: Dashboard;
  run: Command;
  busy: boolean;
  now: number;
}) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const id = t.id;
  const [draft, change] = useState<Checks>(
    t.checks?.mode ? t.checks : { mode: 'https', path: '/', port: 443, keyword: '', json: '', expected: '', threshold: 0 },
  );

  const [eventFilter, setEventFilter] = useState(0);
  const events = t.events.filter(
    (e) =>
      !eventFilter ||
      (eventFilter === 1
        ? ['down', 'recovered', 'reminder'].includes(e.kind)
        : eventFilter === 2
          ? e.kind === 'dns'
          : ['tls', 'domain'].includes(e.kind)),
  );
  const names: Record<EventKind, string> = ja
    ? { reminder: '再通知', down: '障害', recovered: '復旧', tls: '証明書の期限', domain: 'ドメインの期限', dns: 'DNS 変更' }
    : { reminder: 'Reminder', down: 'Outage', recovered: 'Recovery', tls: 'TLS expiry', domain: 'Domain expiry', dns: 'DNS changed' };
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
          <Insights t={t} now={now} run={run} />
          <Samples t={t} />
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
              {t.latest?.info && <p className="break-all py-2 text-sm">{t.latest.info}</p>}
              {t.latest?.uncertain && <p>{ja ? '判定保留' : 'Inconclusive'}</p>}
              <p className="whitespace-pre-wrap break-all font-mono text-xs">{t.latest?.dns?.join('\n') || '—'}</p>
            </details>
            <DnsChanges key={id} id={id} ja={ja} />
          </section>
        </>
      )}
      {tab === 'events' && (
        <section className={card}>
          <h2 className="mb-3 text-lg font-semibold">{ja ? '障害・変更履歴' : 'Incidents and changes'}</h2>
          {!!t.events.length && (
            <div className="mb-4 flex flex-wrap gap-1">
              {(ja ? ['すべて', '障害と復旧', 'DNS', '期限'] : ['All', 'Incidents', 'DNS', 'Expiry']).map((name, i) => (
                <button
                  key={name}
                  aria-pressed={eventFilter === i}
                  className="min-h-10 rounded-full px-3 text-sm hover:bg-accent aria-pressed:bg-secondary aria-pressed:text-secondary-foreground"
                  onClick={() => setEventFilter(i)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {eventFilter !== 0 && !events.length && (
            <p role="status" className="text-sm text-muted-foreground">
              {ja ? '該当する記録はありません。' : 'No matching events.'}
            </p>
          )}
          {!t.events.length && <p className="text-sm text-muted-foreground">{ja ? 'まだ記録はありません。' : 'No events yet.'}</p>}
          {events.map((e) => (
            <div key={e.id} className="relative ml-2 border-l pl-5 pb-5 last:border-transparent last:pb-0 [overflow-wrap:anywhere]">
              <span
                aria-hidden
                className={
                  'absolute top-1 -left-1.5 size-3 rounded-full ring-4 ring-card ' +
                  (e.kind === 'down' ? 'bg-bad' : e.kind === 'recovered' ? 'bg-good' : 'bg-primary')
                }
              />
              <div className="flex flex-wrap justify-between gap-1 text-sm">
                <strong>{names[e.kind]}</strong>
                <time>{new Date(e.at).toLocaleString(locale)}</time>
              </div>
              <p className="my-1 whitespace-pre-wrap text-sm">{e.detail}</p>
              {e.suppressed && (
                <p className="text-sm text-muted-foreground">
                  {ja ? '通知を抑制 · ' : 'Suppressed · '}
                  {ja
                    ? (
                        {
                          dependency: '上流障害',
                          maintenance: 'メンテナンス',
                          priority: '重要度',
                          event: '通知の種類',
                          schedule: '時間帯',
                          paused: '停止中',
                        } as Record<string, string>
                      )[e.suppressed]
                    : e.suppressed}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {ja ? 'メール' : 'Email'} · {delivery[e.delivery]}
                {Object.entries(e.channels).map(([ch, status]) => (
                  <span key={ch} className="ml-3">
                    {ch === 'discord' ? 'Discord' : 'Webhook'} · {delivery[status]}
                    {status === 'failed' && now - e.at < 86400000 && !t.paused && (
                      <button className="quiet-action" onClick={() => void run('redeliver', { id, event: e.id, channel: ch })}>
                        {ja ? '再送' : 'Retry'}
                      </button>
                    )}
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
          <PolicyForm t={t} data={data} run={run} />
          <form
            className={card + ' space-y-4'}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run('rename', { id, label: f.get('label'), tags: f.get('tags'), group: f.get('group') });
            }}
          >
            <h2 className="font-semibold">
              {ja ? '監視対象' : 'Monitor'} · {t.checks?.mode?.toUpperCase() || 'HTTPS'}{' '}
              {t.checks?.mode === 'tcp' ? t.checks.port : t.checks?.path}
            </h2>
            <label className="block text-sm">
              {ja ? '表示名' : 'Name'}
              <input name="label" className={field + ' mt-2'} maxLength={64} defaultValue={t.label} />
            </label>
            <label className="block text-sm">
              {ja ? 'タグ' : 'Tags'}
              <input name="tags" className={field + ' mt-2'} maxLength={100} defaultValue={t.tags} />
            </label>
            <label className="grid gap-2 text-sm">
              {ja ? 'グループ' : 'Group'}
              <input name="group" maxLength={40} defaultValue={t.group_name} className={field} />
            </label>
            <button className="quiet-action">{ja ? '保存' : 'Save'}</button>
          </form>
          <details className={card}>
            <summary className="cursor-pointer font-medium">{ja ? '監視条件を編集' : 'Edit conditions'}</summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run('conditions', { id, checks: draft });
              }}
            >
              <CheckFields locked checks={draft} set={change} />
              <button className="quiet-action">{ja ? '保存して再測定' : 'Save and recheck'}</button>
            </form>
          </details>
          {t.checks?.mode === 'browser' && (
            <p className="p-3 text-sm">
              <a className="text-primary" download href="/browser-check.mjs">
                Playwright runner ↓
              </a>{' '}
              ·{' '}
              {ja
                ? '送信用キーを MONITOR_KEY に設定し、監視間隔より短い周期で実行してください。'
                : 'Set MONITOR_KEY and run more often than the monitor interval.'}
              <code className="block break-all">node browser-check.mjs https://{t.host}/</code>
            </p>
          )}
          {(t.checks?.mode === 'browser' || t.checks?.mode === 'heartbeat') && (
            <section className={card}>
              <h3>POST /api/monitor/beat</h3>
              <p className="my-2 text-sm">Authorization: Bearer &lt;key&gt;</p>
              <button
                className="quiet-action"
                onClick={async () => {
                  if (!t.hasbeat || (await askConfirm(ja ? '古いキーを無効にしますか？' : 'Replace existing key?')))
                    void run('beat', { id });
                }}
              >
                {ja ? '送信用キーを発行' : 'Create heartbeat key'}
              </button>
            </section>
          )}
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
                onClick={async () => {
                  if (await askConfirm(t.host + (ja ? ' の監視と履歴を削除しますか？' : ' — remove monitor and history?')))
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
export default function ServerMonitor({ accountOnly = false }: { accountOnly?: boolean }) {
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
  const [confirming, review] = useState(false);
  const [notice, tell] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => tell(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  const [details, setDetails] = useState({ label: '', tags: '', group: '' });
  const [creating, add] = useState(false);
  const adding = creating && !!data?.email && (!data.role || data.role === 'owner') && data.targets.length < monitorLimit;
  const current = data?.targets.find((t) => t.id === selection);
  const [tab, setTab] = useState('summary'),
    [space, setSpace] = useState(''),
    [secret, show] = useState('');
  const scrollPosition = useRef(0);
  function openDetail(id: string, next: string, replace = false) {
    const section = location.hash.slice(1).split('/')[0] || 'dashboard';
    const hash = '#' + section + '/' + id + '/' + next;
    if (replace) history.replaceState(history.state, '', hash);
    else {
      scrollPosition.current = window.scrollY;
      history.pushState({ fromDesk: true }, '', hash);
    }
    choose(id);
    setTab(next);
    window.scrollTo({ top: 0 });
  }
  function closeDetail() {
    const section = location.hash.split('/')[0];
    history.replaceState(null, '', section || '#dashboard');
    choose('');
    add(false);
    show('');
    requestAnimationFrame(() => window.scrollTo({ top: scrollPosition.current }));
  }
  useEffect(() => {
    function sync(event?: HashChangeEvent) {
      tell('');
      if (event) setError('');
      const [, id, next] = location.hash.slice(1).split('/');
      choose(id === 'new' ? '' : id || '');
      setTab(['alerts', 'events', 'settings'].includes(next) ? next : 'summary');
      show('');
      add(id === 'new');
      if (!event && id === 'new') setHost(new URLSearchParams(location.search).get('host')?.slice(0, 253) ?? '');
      if (!id && event && new URL(event.oldURL).hash.includes('/'))
        requestAnimationFrame(() => window.scrollTo({ top: scrollPosition.current }));
    }
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  const [checks, setChecks] = useState<Checks>({
    mode: 'https',
    path: '/',
    port: 443,
    keyword: '',
    json: '',
    expected: '',
    threshold: 0,
  });
  const endpoint = space ? api + '?workspace=' + encodeURIComponent(space) : api;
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
        duplicate: '同じ監視方法・パスまたはポートが登録済みか、上限の25件に達しています。',
        missing: '対象が見つかりません。画面を更新してください。',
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
        duplicate: 'This method and path or port already exists, or you reached 25 monitors.',
        missing: 'No longer available. Refresh this page.',
        host: 'Use a publicly resolvable domain.',
        mail: 'Email delivery failed.',
      };
  const watch = useRef(0);
  const run: Command = async (action, params = {}) => {
    if (pending.current) {
      setError(ja ? '保存中です。完了後に再度お試しください。' : 'Saving changes. Please try again in a moment.');
      return false;
    }
    pending.current = true;
    serial.current++;
    setBusy(true);
    tell('');
    setError('');
    try {
      const r = await fetch(
        endpoint,
        action === 'refresh'
          ? { cache: 'no-store', signal: AbortSignal.timeout(12000) }
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action, locale, workspace: space || undefined, ...params }),
              signal: AbortSignal.timeout(30000),
            },
      );
      const v = await r.json();
      if (!r.ok) {
        if (v.error === 'expired') {
          setData({ email: null, targets: [] });
          setSent(false);
        }
        setError(
          action === 'recheck' && v.error === 'limit'
            ? ja
              ? '測定中または再測定直後です。30秒後にお試しください。'
              : 'Check already running or recently requested. Try in 30 seconds.'
            : action === 'shift' && v.error === 'invalid'
              ? ja
                ? '当番の重複や期間（最長31日）を確認してください。'
                : 'Check for overlapping shifts and a maximum duration of 31 days.'
              : v.error === 'fresh'
                ? ja
                  ? 'この操作には再ログインが必要です。'
                  : 'Sign in again to continue.'
                : v.error === 'invalid'
                  ? ja
                    ? '入力内容をご確認ください。'
                    : 'Check your input.'
                  : (errors[v.error] ?? message),
        );
        return false;
      }
      if (action === 'recheck') watch.current = Date.now() + 45000;
      if (action === 'code') setSent(true);
      else {
        if (action === 'key' || action === 'beat') show('');
        if (v.secret) {
          window.scrollTo({ top: 0 });
          show(v.secret);
          delete v.secret;
        }
        if (!v.email) {
          show('');
          setSpace('');
        }
        setData(v);
        setNow(Date.now());
        setSent(false);
        setCode('');
        if (!v.email) setEmail('');
        if (action === 'remove' || action === 'logout' || action === 'erase') closeDetail();
        if (action === 'add') {
          setChecks({ mode: 'https', path: '/', port: 443, keyword: '', json: '', expected: '', threshold: 0 });
          const created = v.targets.find((t: Target) => !data?.targets.some((old) => old.id === t.id));
          if (created) openDetail(created.id, ['heartbeat', 'browser'].includes(checks.mode) ? 'settings' : 'summary', true);
          setDetails({ label: '', tags: '', group: '' });
          add(false);
          setHost('');
          review(false);
        }
        if (!v.email) {
          choose('');
          add(false);
          setHost('');
          setDetails({ label: '', tags: '', group: '' });
        }
      }
      if (!['refresh', 'login', 'code', 'logout', 'erase', 'test'].includes(action))
        tell(
          action === 'recheck'
            ? ja
              ? '再測定を予約しました。完了後に自動更新します。'
              : 'Check queued. Results will refresh automatically.'
            : action === 'invite'
              ? ja
                ? '招待メールを送信しました'
                : 'Invitation sent'
              : action === 'accept'
                ? ja
                  ? '参加しました。チームを選択できます。'
                  : 'Joined. Select your workspace.'
                : ja
                  ? '変更を保存しました'
                  : 'Changes saved',
        );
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
        const r = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw Error();
        const v = await r.json();
        if (active && serial.current === n) {
          if (!v.email || (v.workspace !== space && space)) {
            show('');
            setSpace('');
          }
          setData(v);
          setNow(Date.now());
          const auth = new URLSearchParams(location.search).get('auth');
          if (auth) {
            history.replaceState(null, '', location.pathname);
            setError(
              auth === 'link'
                ? ja
                  ? '先にメールでログインして連携してください。'
                  : 'Sign in with email and link first.'
                : ja
                  ? '連携できませんでした。再ログインしてください。'
                  : 'Sign in again to link.',
            );
          } else setError((old) => (old === message ? '' : old));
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
    const fast = setInterval(() => {
      if (!document.hidden && Date.now() < watch.current) void load();
    }, 5000);
    const resume = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(fast);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [message, endpoint, ja, space]);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const guest = data && !data.email;
  const incident = current?.incidents?.find((i) => !i.ended);
  return (
    <div
      className={
        'mx-auto space-y-3 [overflow-wrap:anywhere] ' +
        (guest ? 'max-w-[944px] md:pt-6' : adding ? 'max-w-2xl' : current ? 'max-w-4xl' : 'max-w-6xl')
      }
    >
      {!data && error && (
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{ja ? 'モニター' : 'Monitor'}</h1>
          <button
            disabled={busy}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
            aria-label={ja ? '表示を更新' : 'Refresh'}
            onClick={() => void run('refresh')}
          >
            <RefreshCw className={busy ? 'size-4 motion-safe:animate-spin' : 'size-4'} />
          </button>
        </div>
      )}
      {busy && !guest && (
        <div
          role="status"
          className="fixed bottom-6 inset-x-0 z-50 mx-auto w-fit rounded-full bg-foreground text-background px-5 py-3 text-sm"
        >
          {ja ? '処理中…' : 'Working…'}
        </div>
      )}
      {notice && (
        <div
          className="fixed inset-x-4 bottom-6 z-50 mx-auto w-fit max-w-[90vw] rounded-2xl bg-foreground px-5 py-3 text-sm text-background shadow-lg pointer-events-none"
          role="status"
        >
          {notice}
        </div>
      )}
      {error && !guest && (
        <p role="alert" className="sticky top-24 z-20 rounded-2xl bg-bad-soft p-3 text-sm text-bad">
          {error}
        </p>
      )}
      {!data && !error && (
        <div role="status" className="space-y-3 motion-safe:animate-pulse">
          <span className="sr-only">{ja ? '読み込み中…' : 'Loading…'}</span>
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-3xl bg-card" />
          ))}
        </div>
      )}
      {secret && data?.email && (
        <section className={card}>
          <p>{ja ? '今回のみ表示します。安全な場所に保存してください。' : 'Shown once. Save securely.'}</p>
          <code>{secret}</code>
          <CopyButton
            text={() => secret}
            labels={{ copy: ja ? 'キーをコピー' : 'Copy key', copied: ja ? 'コピー済み' : 'Copied' }}
          />{' '}
          <button className="quiet-action" onClick={() => show('')}>
            {ja ? '閉じる' : 'Close'}
          </button>
        </section>
      )}
      {data && guest && (
        <section className="grid items-center gap-7 rounded-3xl bg-card p-5 sm:p-9 md:grid-cols-2 md:gap-12 md:rounded-[32px] lg:gap-20 lg:p-12">
          <div className="min-w-0">
            <div className="flex items-center gap-3 md:block">
              <svg aria-hidden viewBox="0 0 128 88" className="w-16 shrink-0 text-primary md:mb-6 md:w-32" fill="none">
                <path d="M10 59V33Q10 24 19 24H110Q119 24 119 33V52" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" />
                <circle cx="10" cy="59" r="5" fill="currentColor" />
                <circle cx="119" cy="52" r="5" fill="currentColor" />
                <rect x="25" y="6" width="78" height="61" rx="11" className="fill-secondary" />
                <path d="M26 21H102" stroke="currentColor" opacity=".45" />
                <path d="M35 14h.1m6 0h.1m6 0h.1" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                <path
                  d="M35 45h12l7-15 10 27 7-17 4 5h16"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="94" cy="66" r="18" className="fill-good stroke-card" strokeWidth="4" />
                <path d="m87 66 5 5 9-10" className="stroke-card" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
              </svg>
              <h1 className="text-[22px] font-semibold tracking-tight md:text-3xl">{ja ? 'サイトの稼働監視' : 'Uptime monitoring'}</h1>
            </div>
            <p className="mt-3 text-sm leading-6 text-muted-foreground md:text-base md:leading-7">
              {ja
                ? '大阪・フェニックス・シンガポールの3拠点から監視し、障害や復旧をメール、Discord、Webhook でお知らせします。'
                : 'Monitor from Osaka, Phoenix and Singapore. Get downtime and recovery alerts by email, Discord or webhook.'}
            </p>
          </div>
          <div className="min-w-0">
            <h2 className="mb-4 text-xl font-semibold">
              {data.pending
                ? ja
                  ? '二段階認証'
                  : 'Two-step verification'
                : sent
                  ? ja
                    ? 'メールを確認'
                    : 'Check your email'
                  : ja
                    ? 'ログイン'
                    : 'Sign in'}
            </h2>
            {data.pending ? (
              <p className="mb-4 text-sm text-muted-foreground">
                {ja ? 'パスキーでログインを完了してください。' : 'Use your passkey to finish signing in.'}
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy && !passkeyBusy) void run(sent ? 'login' : 'code', { email, code });
                }}
              >
                {sent && (
                  <p role="status" className="mb-4 text-sm leading-6 text-muted-foreground">
                    {ja
                      ? email + ' に送信したコードを10分以内に入力してください。'
                      : 'Enter the code sent to ' + email + ' within 10 minutes.'}
                  </p>
                )}
                <label className="block text-sm font-medium">
                  {sent ? (ja ? '8桁の確認コード' : '8-digit code') : ja ? 'メールアドレス' : 'Email address'}
                  {sent ? (
                    <input
                      key="code"
                      autoFocus
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{8}"
                      maxLength={8}
                      className={field + ' mt-2 h-12 text-center text-xl tracking-[.25em] tabular-nums'}
                      value={code}
                      readOnly={busy}
                      onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
                    />
                  ) : (
                    <input
                      key="email"
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                      placeholder="you@example.com"
                      className={field + ' mt-2 h-12 font-normal'}
                      value={email}
                      readOnly={busy}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  )}
                </label>
                {!sent && (
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    {ja ? '初回ログイン時にアカウントを作成します。' : 'Your first sign-in creates an account.'}
                  </p>
                )}
                <button disabled={busy || passkeyBusy} className="primary-action mt-5 w-full">
                  {!sent && <Mail className="size-4" aria-hidden />}
                  {busy
                    ? ja
                      ? '処理中…'
                      : 'Working…'
                    : sent
                      ? ja
                        ? 'ログイン'
                        : 'Sign in'
                      : ja
                        ? '確認コードを送信'
                        : 'Send verification code'}
                </button>
                {sent && (
                  <button
                    type="button"
                    disabled={busy}
                    className="mt-2 min-h-11 w-full text-sm text-primary hover:underline"
                    onClick={() => {
                      setCode('');
                      setSent(false);
                      setError('');
                    }}
                  >
                    {ja ? 'メールアドレスの変更・再送' : 'Change email or resend'}
                  </button>
                )}
              </form>
            )}
            {error && (
              <p role="alert" className="mt-3 rounded-xl bg-bad-soft p-3 text-sm text-bad">
                {error}
              </p>
            )}
            {!sent && !data.pending && (
              <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                {ja ? 'または' : 'or'}
              </div>
            )}
            {(!sent || data.pending) && (
              <fieldset disabled={busy} className="min-w-0">
                <SignInOptions data={data} run={run} onBusy={setPasskeyBusy} />
              </fieldset>
            )}
          </div>
        </section>
      )}
      {data?.email && (
        <>
          <div hidden={!!current || adding} inert={busy} aria-busy={busy}>
            <Desk
              accountOnly={accountOnly}
              key={data.workspace}
              data={data}
              run={run}
              now={now}
              workspace={(v) => {
                history.replaceState(null, '', '#dashboard');
                setSpace(v);
                setData(null);
                show('');
              }}
              add={() => {
                history.pushState({ fromDesk: true }, '', '#' + (location.hash.slice(1).split('/')[0] || 'dashboard') + '/new');
                setTab('summary');
                scrollPosition.current = window.scrollY;
                window.scrollTo({ top: 0 });
                review(false);
                add(true);
              }}
              open={openDetail}
              account={
                <section className={card}>
                  <h2 className="font-semibold">{ja ? 'アカウントの削除' : 'Account deletion'}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {ja
                      ? 'すべての監視設定と履歴を削除します。この操作は取り消せません。'
                      : 'This permanently deletes your monitor settings and history.'}
                  </p>
                  <button
                    disabled={busy}
                    className="mt-2 min-h-11 rounded-full px-3 text-sm text-bad hover:bg-bad-soft"
                    onClick={async () => {
                      if (
                        await askConfirm(
                          ja ? 'アカウントとすべての常時監視データを削除しますか？' : 'Delete this account and all monitoring data?',
                        )
                      )
                        void run('erase');
                    }}
                  >
                    {ja ? 'アカウントを削除' : 'Delete account'}
                  </button>
                </section>
              }
            />
          </div>
          {(current || adding) && (
            <div className="flex items-center justify-between">
              <button
                className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-medium text-primary hover:bg-accent"
                onClick={() => {
                  if (history.state?.fromDesk) history.back();
                  else closeDetail();
                }}
              >
                ← {ja ? '戻る' : 'Back'}
              </button>
              {current && (
                <button
                  className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-xs text-muted-foreground hover:bg-accent"
                  disabled={busy}
                  aria-label={ja ? '表示を更新' : 'Refresh'}
                  onClick={() => void run('refresh')}
                >
                  {ja ? '更新 ' : 'Updated '}
                  {new Date(now).toLocaleTimeString(locale)}
                  <RefreshCw className="size-4" />
                </button>
              )}
              {adding && <span className="text-sm tabular-nums text-muted-foreground">{confirming ? 2 : 1} / 2</span>}
            </div>
          )}
          {current && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
                <h1 className="text-2xl font-semibold tracking-tight">
                  {current.label || checkName(current)}
                  <span className="mt-1 block text-sm font-normal tracking-normal text-muted-foreground">
                    {current.label && checkName(current) + ' · '}
                    {current.checks?.mode?.toUpperCase() || 'HTTPS'} {current.tags}
                  </span>
                </h1>
                <StatusBadge site={current} now={now} />
              </div>
              {incident && tab === 'summary' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-bad-soft px-4 py-3 text-sm">
                  <div>
                    <strong>{incident.reason}</strong>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {incident.ack ? (ja ? '対応中' : 'In progress') : ja ? '未対応' : 'Open'} ·{' '}
                      {new Date(incident.started).toLocaleString(locale)}
                    </p>
                  </div>
                  <a href="#incidents" className="inline-flex min-h-11 items-center font-medium text-primary">
                    {ja ? '障害対応へ →' : 'View incidents →'}
                  </a>
                </div>
              )}
              {!!current.standbySamples?.length && (
                <More label={ja ? 'シンガポールでの代替測定' : 'Standby checks in Singapore'}>
                  <p className="mb-3 text-sm">
                    {ja
                      ? '単一拠点での補足記録です。通常の稼働率には含めません。'
                      : 'Single-region samples are excluded from normal uptime.'}
                  </p>
                  {current.standbySamples.map((s) => (
                    <p key={s.at} className="py-1 text-sm">
                      {new Date(s.at).toLocaleString(locale)} · {s.good ? 'OK' : 'NG'} · {s.ms ?? '—'} ms
                    </p>
                  ))}
                </More>
              )}
              {data.role && data.role !== 'owner' ? (
                <>
                  <MonitorStatus site={current} now={now} />
                  <Insights t={current} now={now} />
                  <Samples t={current} />
                </>
              ) : (
                <Site
                  data={data}
                  tab={tab}
                  select={(v) => openDetail(current.id, v, true)}
                  key={current.id}
                  target={current}
                  run={run}
                  busy={busy}
                  now={now}
                />
              )}
            </>
          )}
          {adding && data.targets.length < monitorLimit && (
            <form
              className={card}
              onSubmit={(e) => {
                e.preventDefault();
                if (!confirming) {
                  window.scrollTo({ top: 0 });
                  review(true);
                  return;
                }
                const f = new FormData(e.currentTarget);
                void run('add', { host, minutes, notify, label: f.get('label'), tags: f.get('tags'), group: f.get('group'), checks });
              }}
            >
              <h1 className="mb-3 text-xl font-semibold">
                {confirming ? (ja ? '監視条件の確認' : 'Review monitor') : ja ? '監視対象を追加' : 'Add monitor'}
              </h1>
              <div aria-hidden className="mb-5 flex gap-1">
                <span className="h-1 flex-1 rounded-full bg-primary" />
                <span className={'h-1 flex-1 rounded-full ' + (confirming ? 'bg-primary' : 'bg-muted')} />
              </div>
              <div hidden={confirming}>
                <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                  <label className="grid min-w-0 gap-2 text-sm font-medium">
                    {ja ? 'ドメイン名' : 'Domain'}
                    <input
                      className={field}
                      required
                      autoCapitalize="off"
                      spellCheck={false}
                      placeholder="example.org"
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                    />
                  </label>
                  <div className="grid gap-2 text-sm font-medium">
                    {ja ? '監視間隔' : 'Interval'}
                    <Interval value={minutes} change={setMinutes} />
                  </div>
                </div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="grid gap-2 text-sm">
                    {ja ? '表示名（任意）' : 'Name (optional)'}
                    <input
                      className={field}
                      maxLength={64}
                      name="label"
                      placeholder={ja ? '公式サイト' : 'Website'}
                      value={details.label}
                      onChange={(e) => setDetails({ ...details, label: e.target.value })}
                    />
                  </label>
                  <label className="grid gap-2 text-sm">
                    {ja ? 'タグ（任意）' : 'Tags (optional)'}
                    <input
                      className={field}
                      maxLength={100}
                      name="tags"
                      placeholder="production"
                      value={details.tags}
                      onChange={(e) => setDetails({ ...details, tags: e.target.value })}
                    />
                  </label>
                </div>
                <label className="grid gap-2 text-sm mt-4">
                  {ja ? 'グループ（任意）' : 'Group (optional)'}
                  <input
                    name="group"
                    className={field}
                    maxLength={40}
                    value={details.group}
                    onChange={(e) => setDetails({ ...details, group: e.target.value })}
                  />
                </label>
                <CheckFields checks={checks} set={setChecks} />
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
              </div>
              {confirming && (
                <>
                  <dl className="space-y-3 rounded-2xl bg-muted p-4 text-sm">
                    {[
                      [ja ? 'ドメイン名' : 'Domain', host],
                      [ja ? '表示名' : 'Name', details.label],
                      [ja ? 'タグ' : 'Tags', details.tags],
                      [ja ? 'グループ' : 'Group', details.group],
                      [ja ? '監視方法' : 'Method', checks.mode.toUpperCase()],
                      [ja ? '監視間隔' : 'Interval', minutes + (ja ? '分' : ' min')],
                    ].map(
                      ([key, value]) =>
                        value && (
                          <div key={key} className="flex justify-between gap-3">
                            <dt className="shrink-0 text-muted-foreground">{key}</dt>
                            <dd className="text-right font-medium">{value}</dd>
                          </div>
                        ),
                    )}
                  </dl>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {checks.mode === 'dns'
                      ? [checks.record, checks.expected].filter(Boolean).join(' · ')
                      : checks.mode === 'tcp'
                        ? 'TCP ' + checks.port
                        : ['http', 'https'].includes(checks.mode)
                          ? [checks.path, checks.keyword, checks.json && checks.json + ' = ' + checks.expected]
                              .filter(Boolean)
                              .join(' · ')
                          : ''}{' '}
                    {checks.mode !== 'heartbeat' && !!checks.threshold && '≤ ' + checks.threshold + ' ms'}
                  </p>
                  <p className="mt-2 text-sm">
                    {ja
                      ? 'DNS・ドメイン期限も確認します。通知先は追加後に変更できます。'
                      : 'Also checks DNS and registration. Edit notification channels after setup.'}
                  </p>
                  <SettingSwitch label={ja ? 'メール通知' : 'Email alerts'} checked={notify} onChange={() => setNotify(!notify)} />
                  <button type="button" className="quiet-action mr-2" onClick={() => review(false)}>
                    {ja ? '編集' : 'Edit'}
                  </button>
                </>
              )}
              <button disabled={busy} className={'primary-action mt-3 ' + (!confirming ? 'w-full' : '')}>
                {confirming ? (ja ? '監視を開始' : 'Start monitoring') : ja ? '次へ' : 'Next'}
              </button>
            </form>
          )}
        </>
      )}
      <Link
        className={
          'inline-flex min-h-11 items-center px-2 text-sm text-primary ' + (data?.email && !current && !adding ? 'lg:hidden' : '')
        }
        href={'/' + locale + '/status'}
      >
        {ja ? 'サービス稼働状況' : 'Service status'} ↗
      </Link>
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
            onClick={async () => {
              if (await askConfirm(ja ? '以前の端末内データを削除しますか？' : 'Clear previous local monitor data?')) {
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
      {(!data?.email || adding || current) && (
        <>
          <More
            label={
              <span className="flex items-center gap-3">
                <Activity aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                {ja ? '回線品質・測定拠点' : 'Connection quality and regions'}
              </span>
            }
          >
            <MonitorQuality />
          </More>
          <More
            label={
              <span className="flex items-center gap-3">
                <CircleHelp aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                {ja ? '監視方法と通知条件' : 'Checks and alerts'}
              </span>
            }
          >
            <div className="space-y-2 text-sm text-muted-foreground">
              {ja ? (
                <>
                  <p>
                    最大{monitorLimit}件まで登録できます。標準の HTTPS 監視では大阪・フェニックス・シンガポールから HTTPS
                    でトップページを確認します。2拠点以上の判定が一致した回だけを集計します。転送先はたどらず、HTTP 200〜399
                    を成功とします。稼働率は測定回数に対する成功の割合です。未測定の時間は含みません。
                  </p>
                  <p>
                    初期設定では2回連続で失敗すると障害、次の成功で復旧を通知します。判定回数や通知時間帯は監視ごとに変更できます。DNS
                    の変更（通知は各通知先に1時間1通まで）と、証明書・ドメインの期限まで30日・7日・1日・当日にも通知します。ドメイン登録情報は1日ごとに確認し、取得できない値は前回の情報を表示します。
                  </p>
                  <p>日別集計は UTC 基準で90日間、イベントは90日以内の最新50件を表示します。</p>
                </>
              ) : (
                <>
                  <p>
                    Add up to {monitorLimit} monitors. Standard HTTPS checks test the root from Osaka, Phoenix and Singapore. Only
                    rounds with two matching votes count. HTTP 200–399 counts as success without following redirects. Uptime is the
                    share of successful checks, excluding gaps.
                  </p>
                  <p>
                    By default, two failures open an incident and one success resolves it. Adjust counts and notification hours in
                    Settings. Alerts also cover DNS changes (one alert per channel per hour) and TLS or domain expiry at 30, 7, 1 and 0
                    days. Registration is checked daily. Missing DNS and expiry values retain the last reading.
                  </p>
                  <p>Daily totals use UTC. View 90 days and the latest 50 events within this period.</p>
                </>
              )}
              <Link href={'/' + locale + '/privacy'}>{ja ? 'プライバシー' : 'Privacy'}</Link>
            </div>
          </More>
        </>
      )}
    </div>
  );
}
