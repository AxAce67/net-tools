'use client';
import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { useHistory } from './lookup/HistoryPanel';
import { Card, pill } from './ui';
import { Activity, CheckCircle2, CircleAlert } from 'lucide-react';
import { useKept } from './useKept';
import { Trend } from './me/MonitorView';
import type { RegionStatus } from '@/lib/server/agents';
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
export default function MonitorQuality() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [health, regions] = useState<RegionStatus | null>(null),
    [failed, fail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    function refresh() {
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
    };
  }, []);
  return (
    <>
      <Trends />{' '}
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
    </>
  );
}
