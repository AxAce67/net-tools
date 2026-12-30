'use client';
import PageTabs from './PageTabs';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { domainName, day, readDates } from '@/lib/expiry';
import { sample, report, watches, type Sample, type Watch } from '@/lib/watch';
import { useHistory } from './lookup/HistoryPanel';
import { fetchTool } from './lookup/tools';
import { Card, pill } from './ui';
import SettingSwitch from './SettingSwitch';
import { Plus, Globe, Activity, CheckCircle2, CircleAlert, ChevronRight, RefreshCw, History, Trash2 } from 'lucide-react';
import { useKept } from './useKept';
import { Trend } from './me/MonitorView';
import type { RegionStatus } from '@/lib/server/agents';
const key = 'net.watch.1';
function read() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function subscribe(fn: () => void) {
  window.addEventListener('storage', fn);
  window.addEventListener(key, fn);
  return () => {
    window.removeEventListener('storage', fn);
    window.removeEventListener(key, fn);
  };
}
function save(rows: Watch[]) {
  localStorage.setItem(key, JSON.stringify(rows));
  window.dispatchEvent(new Event(key));
}
async function measure(host: string, last?: Sample) {
  const [dns, whois, ssl] = await Promise.all([fetchTool('dns', host), fetchTool('whois', host), fetchTool('ssl', host)]);
  return sample(dns.ok ? dns.data : null, whois.ok ? whois.data : null, ssl.ok ? ssl.data : null, last);
}
function siteName(id: string, ja: boolean) {
  return id === 'jp' ? (ja ? '大阪' : 'Osaka') : id === 'us' ? (ja ? 'フェニックス' : 'Phoenix') : ja ? 'シンガポール' : 'Singapore';
}
function Trends() {
  const [unit] = useKept('speed:unit', 'Mbps');
  const ja = useLocale() === 'ja';
  const { entries } = useHistory();
  const [preferred] = useKept('default:region', 'jp');
  const [selection, choose] = useState('');
  const saved = entries.filter((e) => {
    if (e.tool !== 'speed' && e.tool !== 'quality') return false;
    const data = e.data as Record<string, unknown>;
    return (e.tool === 'speed' ? ['down', 'up'] : ['median']).some((field) => Number.isFinite(data[field]));
  });
  const sites = ['jp', 'us', 'sg'].filter((id) => saved.some((e) => e.query === id));
  const region = [selection, preferred].find((r) => sites.includes(r)) || sites[0];
  const [chosen, select] = useState('down');
  const fields = ['down', 'up', 'median'].filter((k) =>
    saved.some((e) => e.query === region && typeof (e.data as Record<string, unknown>)[k] === 'number'),
  );
  const field = fields.includes(chosen) ? chosen : fields[0];
  const locale = ja ? 'ja' : 'en';
  const links = (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
      <Link href={'/' + locale + '/me/speed'}>{ja ? '速度を測る' : 'Test speed'} →</Link>
      <Link href={'/' + locale + '/me/quality'}>{ja ? '回線安定性を測る' : 'Test stability'} →</Link>
    </div>
  );
  if (!sites.length)
    return (
      <Card title={ja ? '回線品質' : 'Connection quality'}>
        <div className="flex gap-4">
          <Activity className="mt-0.5 size-6 shrink-0 text-primary" />
          <div>
            <p className="mb-3 text-sm text-muted-foreground">
              {ja
                ? '測定結果を診断履歴に保存すると、速度と遅延の推移を比較できます。'
                : 'Save a test to your history to compare speed and latency over time.'}
            </p>
            {links}
          </div>
        </div>
      </Card>
    );
  const points = entries
    .filter((e) => e.tool === (field === 'median' ? 'quality' : 'speed') && e.query === region)
    .map((e) => {
      const n = (e.data as Record<string, unknown>)[field];
      return {
        at: Date.parse(e.receivedAt),
        value: typeof n === 'number' ? n / (unit === 'MB/s' && field !== 'median' ? 8 : 1) : null,
      };
    })
    .sort((a, b) => a.at - b.at);
  return (
    <Card title={ja ? '保存した回線測定' : 'Saved connection tests'}>
      {sites.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-1">
          {sites.map((r) => (
            <button key={r} aria-pressed={r === region} className={pill(r === region, true)} onClick={() => choose(r)}>
              {siteName(r, ja)}
            </button>
          ))}
        </div>
      )}
      {fields.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {fields.map((k) => (
            <button key={k} aria-pressed={field === k} className={pill(field === k, true)} onClick={() => select(k)}>
              {k === 'median' ? 'RTT' : (k === 'down' ? '↓ ' : '↑ ') + unit}
            </button>
          ))}
        </div>
      )}
      {points.length ? (
        <Trend
          key={region + field}
          title={[
            siteName(region, ja),
            field === 'median' ? 'RTT' : field === 'down' ? (ja ? '下り' : 'Download') : ja ? '上り' : 'Upload',
            points.length + (ja ? ' 件' : ' tests'),
          ].join(' · ')}
          points={points}
          unit={field === 'median' ? 'ms' : unit}
        />
      ) : (
        <p className="py-2 text-sm">
          {ja ? '測定後に「診断履歴に保存」を押すと、ここで比較できます。' : 'Save results after a test to compare them here.'}
        </p>
      )}
      <div className="mt-4">{links}</div>
    </Card>
  );
}
export default function Monitor() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const list = watches(useSyncExternalStore(subscribe, read, () => null));
  const [tab, selectTab] = useState('overview');
  const [adding, add] = useState(false);
  const [input, set] = useState(''),
    [busy, wait] = useState(false),
    [status, say] = useState(''),
    [auto, start] = useState(false),
    [notify, enable] = useState(false);
  const [today, clock] = useState<number | null>(null);
  const [health, regions] = useState<RegionStatus | null>(null),
    [failed, fail] = useState(false);
  const lock = useRef(false),
    alive = useRef(true),
    active = useRef(false);
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    function refresh() {
      clock(Date.now());
      if (document.hidden) return;
      fetch('/api/regions', { signal: controller.signal })
        .then((r) => r.json())
        .then((r) => {
          if (!r.results) throw Error();
          fail(false);
          regions(r);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            regions(null);
            fail(true);
          }
        });
    }
    const timer = setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    queueMicrotask(refresh);
    return () => {
      clearInterval(timer);
      controller.abort();
      document.removeEventListener('visibilitychange', refresh);
      alive.current = false;
      active.current = false;
    };
  }, []);
  async function run(targets: string[], scheduled = false) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    say('');
    try {
      for (const host of targets) {
        const before = watches(read()).find((w) => w.host === host)?.log[0];
        if (scheduled && (!active.current || !before)) break;
        const now = await measure(host, before);
        if (!alive.current || (scheduled && !active.current)) break;
        const others = watches(read()).filter((w) => w.host !== host);
        if (others.length >= 5) throw Error();
        const prev = watches(read()).find((w) => w.host === host);
        if (before && !prev) continue;
        const events = report(prev?.log[0], now);
        save([{ host, log: [now, ...(prev?.log ?? [])].slice(0, 12) }, ...others]);
        if (
          (!scheduled || active.current) &&
          notify &&
          events.length &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          const reg = await navigator.serviceWorker?.getRegistration();
          const body = (ja ? 'DNS・期限・取得状態の変更 ' : 'DNS, expiry or status changes · ') + events.length;
          if (reg) await reg.showNotification(host, { body, tag: host });
          else new Notification(host, { body });
        }
      }
      if (!scheduled) {
        set('');
        add(false);
      }
    } catch {
      say(ja ? '確認または保存に失敗しました。' : 'Check or storage failed.');
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  const tick = useRef<() => void>(() => {});
  useEffect(() => {
    tick.current = () =>
      void run(
        watches(read()).map((w) => w.host),
        true,
      );
  });
  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => tick.current(), 900000);
    return () => clearInterval(t);
  }, [auto]);
  function expiry(value: string | null, time: number) {
    if (!value || !Number.isFinite(Date.parse(value))) return '—';
    const days = Math.ceil((Date.parse(value) - (today ?? time)) / day);
    return (
      <span className={days <= 0 ? 'text-bad' : days <= 30 ? 'text-warn' : ''} title={new Date(value).toLocaleDateString(locale)}>
        {days < 0 ? (ja ? '期限切れ' : 'Expired') : ja ? '残り ' + days + ' 日' : days + ' days left'}
      </span>
    );
  }
  function importSaved() {
    try {
      const names = readDates(localStorage.getItem('net-tools.expiry.v1'))
        .map((r) => r.host)
        .filter((h) => !list.some((w) => w.host === h))
        .slice(0, 5 - list.length);
      if (names.length) void run(names);
      else say(ja ? '追加できる証明書はありません。' : 'No certificates to add.');
    } catch {
      say(ja ? '保存データを読み取れません。' : 'Storage unavailable.');
    }
  }
  const overview = tab === 'overview';
  const domains = overview || tab === 'domains';
  const timeline = list
    .flatMap((w) =>
      w.log.map((entry, i) => ({ host: w.host, entry, changes: report(w.log[i + 1], entry), first: i === w.log.length - 1 })),
    )
    .sort((a, b) => b.entry.time - a.entry.time);
  const addButton = (
    <button
      disabled={busy || list.length >= 5}
      className="primary-action"
      onClick={() => {
        selectTab('domains');
        add(true);
        say('');
      }}
    >
      <Plus className="size-4" />
      {ja ? 'ドメインを追加' : 'Add domain'}
    </button>
  );
  return (
    <div className="mx-auto max-w-4xl [overflow-wrap:anywhere]">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{ja ? 'モニター' : 'Monitor'}</h1>
        {!!list.length && domains && !adding && list.length < 5 && addButton}
      </div>
      <PageTabs
        className="mt-2 mb-4"
        label={ja ? '表示項目' : 'View'}
        items={[
          { id: 'overview', name: ja ? '概要' : 'Overview' },
          { id: 'domains', name: ja ? 'ドメイン' : 'Domains' },
          { id: 'quality', name: ja ? '回線品質' : 'Quality' },
          { id: 'log', name: ja ? '履歴' : 'History' },
        ]}
        value={tab}
        onChange={(id) => {
          selectTab(id);
          add(false);
          say('');
        }}
      />
      {overview && (
        <Link href={`/${locale}/monitor/server`} className="mb-3 flex items-center gap-3 rounded-3xl bg-secondary px-5 py-4 text-secondary-foreground hover:no-underline sm:px-6">
          <Activity className="size-5 shrink-0" />
          <div className="flex-1">
            <strong className="font-semibold">{ja ? '常時監視' : 'Continuous monitoring'}</strong>
            <p className="text-sm">{ja ? 'ブラウザを閉じても監視を続け、障害や復旧をメールで通知します。' : 'Keep checking while you’re away and receive outage and recovery emails.'}</p>
          </div>
          <ChevronRight className="size-5 shrink-0" />
        </Link>
      )}
      {domains && adding && (
        <Card title={ja ? 'ドメインを追加' : 'Add a domain'}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const host = domainName(input);
              if (!host || list.length >= 5) return say(ja ? 'ドメイン名と登録上限をご確認ください。' : 'Check the name and limit.');
              void run([host]);
            }}
          >
            <p className="mb-4 text-sm text-muted-foreground">
              {ja
                ? '自分の公開ドメインを最大5件登録できます。照会時にドメインを送信し、直近12回の結果をこのブラウザに保存します。'
                : 'Add up to five public domains you own. We send the domain for each check and store the latest 12 results in this browser.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                className="h-11 min-w-36 flex-1 rounded-full border border-input bg-background px-4 text-base"
                aria-label={ja ? 'ドメイン名' : 'Domain'}
                placeholder="example.org"
                spellCheck={false}
                autoCorrect="off"
                autoFocus
                required
                autoCapitalize="off"
                value={input}
                onChange={(e) => set(e.target.value)}
                disabled={busy}
              />
              <button className="primary-action" disabled={busy}>
                {busy ? (ja ? '確認中…' : 'Checking…') : ja ? '登録・確認' : 'Check'}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-sm text-primary">
              <button type="button" className="min-h-10" disabled={busy} onClick={importSaved}>
                {ja ? '証明書期限管理から取り込む' : 'Import tracked certificates'}
              </button>
              <button
                type="button"
                className="min-h-10 text-muted-foreground"
                disabled={busy}
                onClick={() => {
                  add(false);
                  say('');
                }}
              >
                {ja ? 'キャンセル' : 'Cancel'}
              </button>
            </div>
          </form>
        </Card>
      )}
      {status && (
        <p role="status" className="my-3 px-1 text-sm text-warn">
          {status}
        </p>
      )}
      {domains && !list.length && !adding && (
        <section className="rounded-3xl bg-card px-6 py-8 text-center sm:py-10">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-secondary text-primary">
            <Globe className="size-7" strokeWidth={1.7} />
          </div>
          <h2 className="text-xl font-semibold tracking-tight">{ja ? 'ドメインの状態をまとめて確認' : 'Track your domains'}</h2>
          <p className="mx-auto mt-2 mb-5 max-w-md text-sm text-muted-foreground">
            {ja
              ? '登録期限、TLS 証明書の有効期限、DNS レコードの変更を確認できます。'
              : 'Track registration dates, TLS expiration and DNS changes in one place.'}
          </p>
          {addButton}
        </section>
      )}
      {domains && !!list.length && (
        <>
          <div className="mt-4 mb-2 flex items-center justify-between gap-2 px-1">
            <h2 className="text-lg font-semibold">
              {ja ? '登録済み' : 'Domains'} <span className="text-sm font-normal text-muted-foreground">{list.length} / 5</span>
            </h2>
            <button
              className="inline-flex min-h-10 items-center gap-2 text-sm text-primary"
              disabled={busy}
              onClick={() => run(list.map((w) => w.host))}
            >
              <RefreshCw className={'size-4 ' + (busy ? 'animate-spin' : '')} />
              {ja ? '一括確認' : 'Check all'}
            </button>
          </div>
          <div className="space-y-3">
            {list.map(({ host, log }) => {
              const s = log[0];
              if (!s) return null;
              const changes = report(log[1], s).filter((c) => /^[+−]/.test(c));
              const dns = s.errors.includes('DNS')
                ? ja
                  ? '未確認'
                  : 'Unavailable'
                : !log[1]
                  ? ja
                    ? '初回取得'
                    : 'Baseline'
                  : changes.length
                    ? ja
                      ? '変更あり'
                      : 'Changed'
                    : ja
                      ? '変更なし'
                      : 'Unchanged';
              return (
                <section key={host} className="rounded-3xl bg-card p-5 sm:px-6">
                  <div className="mb-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
                    <Globe className="size-5 shrink-0 text-primary" />
                    <h3 className="font-semibold">{host}</h3>
                    <span className="text-xs text-muted-foreground max-sm:col-start-2 max-sm:row-start-2">
                      {new Date(s.time).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {tab === 'domains' && (
                      <button
                        className="grid size-10 shrink-0 place-items-center max-sm:col-start-3 max-sm:row-start-1 max-sm:row-end-3 rounded-full text-muted-foreground hover:bg-muted"
                        disabled={busy}
                        aria-label={(ja ? '削除 ' : 'Remove ') + host}
                        onClick={() => {
                          if (confirm(host + (ja ? ' を削除しますか？' : ' · Remove?'))) {
                            try {
                              save(list.filter((w) => w.host !== host));
                              if (list.length === 1) {
                                active.current = false;
                                start(false);
                                enable(false);
                              }
                            } catch {
                              say(ja ? '削除できませんでした。' : 'Could not remove.');
                            }
                          }
                        }}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                  <dl className="grid gap-2 sm:grid-cols-3">
                    {[expiry(s.domain, s.time), expiry(s.tls, s.time), dns].map((v, i) => (
                      <div key={i} className="flex justify-between gap-3 sm:block">
                        <dt className="text-sm text-muted-foreground">
                          {(ja ? ['登録期限', 'TLS 証明書', 'DNS レコード'] : ['Registration', 'TLS certificate', 'DNS records'])[i]}
                        </dt>
                        <dd className="font-medium sm:mt-1">{v}</dd>
                      </div>
                    ))}
                  </dl>
                  {!!s.errors.length && (
                    <p className="mt-3 text-sm text-warn">
                      {s.errors.join(' / ')} ·{' '}
                      {ja
                        ? '未取得または検証エラー。未取得項目は前回値を表示します。'
                        : 'Unavailable or invalid. Previous values retained on failure.'}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
          <Card title={ja ? '確認と通知' : 'Checks and alerts'}>
            <SettingSwitch
              label={ja ? '定期確認' : 'Scheduled checks'}
              hint={ja ? 'モニターを開いている間、15分ごとに確認します。' : 'Every 15 minutes while Monitor is open.'}
              checked={auto}
              onChange={() => {
                active.current = !auto;
                start(!auto);
              }}
            />
            <SettingSwitch
              label={ja ? '変更・期限通知' : 'Change and expiry alerts'}
              hint={
                ja
                  ? '確認時に変更や期限の接近を通知します。画面を離れると停止します。'
                  : 'Notify on changes and upcoming expiry during checks. Stops when you leave.'
              }
              checked={notify}
              onChange={async () => {
                if (notify) return enable(false);
                try {
                  if ('Notification' in window && (await Notification.requestPermission()) === 'granted') return enable(true);
                } catch {
                  /* denied */
                }
                say(ja ? '通知を利用できません。' : 'Notifications unavailable.');
              }}
            />
          </Card>
        </>
      )}
      {tab === 'domains' && !adding && (
        <Link className="mt-4 inline-flex items-center gap-1 px-1 text-sm" href={'/' + locale + '/tools/expiry'}>
          {ja ? '証明書期限管理' : 'Certificate expiry'}
          <ChevronRight className="size-4" />
        </Link>
      )}
      {(overview || tab === 'quality') && <Trends />}
      {(overview || tab === 'quality') && (
        <Card
          title={ja ? '測定拠点' : 'Measurement sites'}
          aside={
            health && (
              <time dateTime={health.checkedAt}>
                {new Date(health.checkedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
              </time>
            )
          }
        >
          {health ? (
            <div className="grid gap-4 sm:grid-cols-3">
              {health.results.map((r) => {
                const ok = r.publicPing.ok && r.measurement?.ok,
                  Icon = ok ? CheckCircle2 : CircleAlert;
                return (
                  <div key={r.region} className="flex items-center gap-3">
                    <Icon className={ok ? 'size-5 text-good' : 'size-5 text-warn'} />
                    <div className="flex flex-1 items-center justify-between gap-2 sm:block">
                      <strong className="text-sm font-medium">{siteName(r.region, ja)}</strong>
                      <p className="text-[13px] text-muted-foreground">
                        {ok
                          ? ja
                            ? '正常稼働'
                            : 'Operational'
                          : 'HTTP ' + (r.publicPing.ok ? '✓' : '×') + ' · DNS ' + (r.measurement?.ok ? '✓' : '×')}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : failed ? (
            ja ? (
              '稼働状況を取得できません。'
            ) : (
              'Status unavailable.'
            )
          ) : ja ? (
            '確認中…'
          ) : (
            'Checking…'
          )}
        </Card>
      )}
      {tab === 'log' && (
        <Card title={ja ? '確認履歴' : 'Check history'}>
          {!timeline.length && (
            <div className="flex items-center gap-3 py-2 text-sm text-muted-foreground">
              <History className="size-5" />
              {ja ? 'ドメインを追加すると、ここに確認結果が表示されます。' : 'Add a domain to start your check history.'}
            </div>
          )}
          {timeline.map(({ host, entry, changes, first }) => (
            <details key={host + entry.time} className="py-2 text-sm">
              <summary className="cursor-pointer py-1">
                <strong>{host}</strong> · {new Date(entry.time).toLocaleString(locale)} ·{' '}
                {changes.length
                  ? changes.length + (ja ? ' 件の変化・注意' : ' events')
                  : first
                    ? ja
                      ? '初回取得'
                      : 'Baseline'
                    : ja
                      ? '変更なし'
                      : 'No change'}
              </summary>
              <div className="my-2 rounded-2xl bg-background p-4">
                <p>WHOIS · {entry.domain || '—'}</p>
                <p>TLS · {entry.tls || '—'}</p>
                <pre className="my-2 whitespace-pre-wrap text-primary">{changes.join('\n')}</pre>
                <pre className="whitespace-pre-wrap">{entry.dns.join('\n')}</pre>
              </div>
            </details>
          ))}
        </Card>
      )}
    </div>
  );
}
