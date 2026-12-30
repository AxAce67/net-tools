'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { domainName, day, readDates } from '@/lib/expiry';
import { sample, report, watches, type Sample, type Watch } from '@/lib/watch';
import { useHistory } from './lookup/HistoryPanel';
import { fetchTool } from './lookup/tools';
import { Card, pill } from './ui';
import { Preferences } from './Preferences';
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
function Trends() {
  const [unit] = useKept('speed:unit', 'Mbps');
  const ja = useLocale() === 'ja';
  const { entries } = useHistory();
  const [preferred] = useKept('default:region', 'jp');
  const [selection, choose] = useState('');
  const region = selection || preferred;
  const [field, select] = useState('down');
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
      <div className="flex flex-wrap gap-1">
        {['jp', 'us', 'sg'].map((r, i) => (
          <button key={r} className={pill(r === region)} onClick={() => choose(r)}>
            {(ja ? ['大阪', 'フェニックス', 'シンガポール'] : ['Osaka', 'Phoenix', 'Singapore'])[i]}
          </button>
        ))}
      </div>
      <div className="my-2 flex flex-wrap gap-2">
        {['down', 'up', 'median'].map((k, i) => (
          <button key={k} className={pill(field === k)} onClick={() => select(k)}>
            {['↓ ' + unit, '↑ ' + unit, 'RTT'][i]}
          </button>
        ))}
      </div>
      {points.length ? (
        <Trend
          key={region + field}
          title={region.toUpperCase() + ' · ' + points.length}
          points={points}
          unit={field === 'median' ? 'ms' : unit}
        />
      ) : (
        <p className="py-2 text-sm">
          {ja ? '測定後に「診断履歴に保存」を押すと、ここで比較できます。' : 'Save results after a test to compare them here.'}
        </p>
      )}
    </Card>
  );
}
export default function Monitor() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const list = watches(useSyncExternalStore(subscribe, read, () => null));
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
    const refresh = () => clock(Date.now());
    const timer = setInterval(refresh, 60000);
    queueMicrotask(refresh);
    fetch('/api/regions')
      .then((r) => r.json())
      .then((r) => {
        if (!r.results) throw Error();
        regions(r);
      })
      .catch(() => fail(true));
    return () => {
      clearInterval(timer);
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
      set('');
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
  function date(value: string | null, time: number) {
    if (!value || !Number.isFinite(Date.parse(value))) return '—';
    const d = Math.ceil((Date.parse(value) - (today ?? time)) / day);
    return (
      <span className={d <= 30 ? 'font-semibold text-primary' : ''}>
        {new Date(value).toLocaleDateString(locale)} · {d}
        {ja ? ' 日' : ' d'}
      </span>
    );
  }
  return (
    <div className="mx-auto max-w-3xl space-y-4 [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-semibold">{ja ? 'モニター' : 'Monitor'}</h1>
      <div className="flex flex-wrap gap-2">
        {['me/quality', 'me/speed', 'tools/expiry'].map((path, i) => (
          <Link className={pill(false)} key={path} href={'/' + locale + '/' + path}>
            {(ja ? ['回線安定性', '速度測定', '証明書期限'] : ['Quality', 'Speed', 'Certificates'])[i]} →
          </Link>
        ))}
      </div>
      <Card title={ja ? 'ドメイン期限・証明書・DNS 変更履歴' : 'Registration, certificates and DNS changes'}>
        <p className="mb-3 text-sm text-muted-foreground">
          {ja
            ? '自分の公開ドメインを最大 5 件、各 12 回までこのブラウザに保存します。照会時にドメインを送信します。定期確認はこの画面を開いている間のみ 15 分ごとに実行します。'
            : 'Up to 5 public domains you own and 12 readings each, stored locally. Checks send the domain to the server. Scheduling runs every 15 minutes only while this page is open.'}
        </p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const host = domainName(input);
            if (!host || (list.length >= 5 && !list.some((w) => w.host === host)))
              return say(ja ? 'ドメイン名と登録上限をご確認ください。' : 'Check name and domain limit.');
            void run([host]);
          }}
        >
          <input
            className="min-w-0 flex-1 rounded-full border bg-background px-4"
            aria-label="Domain"
            required
            placeholder="example.org"
            value={input}
            disabled={busy}
            onChange={(e) => set(e.target.value)}
          />
          <button className={pill(true)} disabled={busy}>
            {busy ? '…' : ja ? '登録・確認' : 'Check'}
          </button>
        </form>
        <div className="my-3 flex flex-wrap gap-2">
          <button className={pill(false)} disabled={busy || !list.length} onClick={() => run(list.map((w) => w.host))}>
            {ja ? '一括確認' : 'Check all'}
          </button>
          <button
            className={pill(auto)}
            disabled={!list.length}
            aria-pressed={auto}
            onClick={() => {
              active.current = !auto;
              start(!auto);
            }}
          >
            {ja ? '定期確認' : 'Schedule'} {auto ? 'ON' : 'OFF'}
          </button>
          <button
            className={pill(notify)}
            aria-pressed={notify}
            onClick={async () => {
              if (notify) return enable(false);
              if ('Notification' in window && (await Notification.requestPermission()) === 'granted') enable(true);
              else say(ja ? '通知を利用できません。' : 'Notifications unavailable.');
            }}
          >
            {ja ? '変更・期限通知' : 'Alerts'} {notify ? 'ON' : 'OFF'}
          </button>
        </div>
        <button
          className="text-sm text-primary"
          onClick={() => {
            try {
              const names = readDates(localStorage.getItem('net-tools.expiry.v1'))
                .map((r) => r.host)
                .filter((h) => !list.some((w) => w.host === h))
                .slice(0, 5 - list.length);
              if (names.length) void run(names);
              else say(ja ? '追加できる証明書はありません。' : 'No certificates to add.');
            } catch {
              say('Storage unavailable');
            }
          }}
          disabled={busy}
        >
          {ja ? '証明書期限管理から追加して確認' : 'Import and check saved certificate hosts'}
        </button>
        <p role="status">{status}</p>
      </Card>
      {list.map(({ host, log }) => {
        const s = log[0];
        if (!s) return null;
        return (
          <Card
            key={host}
            title={host}
            aside={
              <button
                disabled={busy}
                className="text-sm text-primary"
                onClick={() => {
                  if (confirm(host + (ja ? ' を削除しますか？' : ' · Remove?'))) {
                    save(list.filter((w) => w.host !== host));
                    if (list.length === 1) {
                      active.current = false;
                      start(false);
                    }
                  }
                }}
              >
                {ja ? '削除' : 'Remove'}
              </button>
            }
          >
            <p>WHOIS · {date(s.domain, s.time)}</p>
            <p>TLS · {date(s.tls, s.time)}</p>
            {s.errors.length > 0 && (
              <p className="text-sm">
                ⚠ {s.errors.join(' / ')} ·{' '}
                {ja
                  ? '未確認または検証エラー。未取得項目は前回値を表示します。'
                  : 'Unavailable or invalid. Prior values retained on failure.'}
              </p>
            )}
            {log.map((entry, i) => {
              const changes = report(log[i + 1], entry);
              return (
                <details className="py-2 text-sm" key={entry.time}>
                  <summary className="cursor-pointer">
                    {new Date(entry.time).toLocaleString(locale)} ·{' '}
                    {changes.length
                      ? changes.length + (ja ? ' 件の変化・注意' : ' events')
                      : i === log.length - 1
                        ? 'DNS'
                        : ja
                          ? '変更なし'
                          : 'Unchanged'}
                  </summary>
                  <pre className="my-2 whitespace-pre-wrap text-primary">{changes.join('\n')}</pre>
                  <pre className="whitespace-pre-wrap">{entry.dns.join('\n')}</pre>
                </details>
              );
            })}
          </Card>
        );
      })}
      <Trends />
      <Card title={ja ? '測定拠点' : 'Measurement sites'}>
        {health
          ? health.results.map((r) => (
              <p key={r.region}>
                {r.region.toUpperCase()} · HTTP {r.publicPing.ok ? '✓' : '×'} · DNS {r.measurement?.ok ? '✓' : '×'}
              </p>
            ))
          : failed
            ? '—'
            : '…'}
      </Card>
      <Preferences />
    </div>
  );
}
