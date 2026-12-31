'use client';
import { useState, useEffect } from 'react';
import { useLocale } from '@/i18n/useLocale';
import type { PublicSite } from '@/lib/monitor';
import { MonitorStatus } from './MonitorStatus';

export default function PublicStatus({ site }: { site: string }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [retry, refresh] = useState(0);
  const [updating, wait] = useState(false);
  const [state, set] = useState<{ data?: PublicSite | { sites: PublicSite[] }; time: number; missing?: boolean } | null>(null);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const r = await fetch('/api/monitor/status?site=' + encodeURIComponent(site), {
          cache: 'no-store',
          signal: AbortSignal.timeout(12000),
        });
        const data = r.ok ? await r.json() : undefined;
        if (active) set({ data, time: Date.now(), missing: r.status === 404 });
      } catch {
        if (active) set({ time: Date.now() });
      } finally {
        if (active) wait(false);
      }
    };
    void load();
    const timer = setInterval(() => void load(), 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [site, retry]);
  const data = state?.data;
  return (
    <div className="mx-auto max-w-3xl space-y-4 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{ja ? '稼働状況' : 'Service status'}</h1>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {state?.data && (
            <time>
              {ja ? '取得 ' : 'Fetched '}
              {new Date(state.time).toLocaleTimeString(locale)}
            </time>
          )}
          <button
            disabled={!state || updating}
            className="min-h-10 rounded-full bg-card px-4 text-sm font-medium text-primary hover:bg-accent"
            onClick={() => {
              wait(true);
              refresh((n) => n + 1);
            }}
          >
            {ja ? '更新' : 'Refresh'}
          </button>
        </div>
      </div>
      {data && state ? (
        <>
          {('sites' in data ? data.sites : [data]).map((data, index) => (
            <div key={index} className="space-y-3">
              {data.title && (
                <h2
                  className="break-words border-l-4 pl-3 text-xl font-semibold"
                  style={{ borderColor: data.color === 'purple' ? '#a78bfa' : data.color === 'green' ? '#34a853' : '#4285f4' }}
                >
                  {data.title}
                </h2>
              )}
              <MonitorStatus site={data} now={state.time} />
              {data.updates?.map((n) => (
                <article key={n.at} className="rounded-3xl bg-card p-5">
                  <time className="text-xs text-muted-foreground">{new Date(n.at).toLocaleString(locale)}</time>
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{n.body}</p>
                </article>
              ))}
              <section className="rounded-3xl bg-card p-5">
                <h2 className="mb-2 text-lg font-semibold">{ja ? '障害・復旧履歴' : 'Incident history'}</h2>
                {!data.events.length && (
                  <p className="text-sm text-muted-foreground">
                    {ja ? '過去90日間に記録された障害はありません。' : 'No incidents recorded in the last 90 days.'}
                  </p>
                )}
                {data.events.map((e, i) => (
                  <div key={i} className="flex flex-wrap justify-between gap-2 rounded-2xl bg-muted px-4 py-3 text-sm mt-2">
                    <strong className={e.kind === 'down' ? 'text-bad' : 'text-good'}>
                      {e.kind === 'down' ? (ja ? '障害発生' : 'Outage') : ja ? '復旧' : 'Recovered'}
                    </strong>
                    <time>{new Date(e.at).toLocaleString(locale)}</time>
                  </div>
                ))}
              </section>
            </div>
          ))}
          <p className="px-1 text-sm text-muted-foreground">
            {ja
              ? '複数拠点での監視は2拠点以上の判定が一致した測定を集計します。2回連続で失敗した場合に障害として記録します。表示は毎分更新されます。'
              : 'Multi-region checks require two matching votes. Two consecutive failures open an incident. This page refreshes every minute.'}
          </p>
        </>
      ) : (
        <p role="status">
          {!state
            ? ja
              ? '読み込み中…'
              : 'Loading…'
            : state.missing
              ? ja
                ? 'このページは非公開か、リンクが無効です。'
                : 'This page is private or the link has expired.'
              : ja
                ? '稼働状況を取得できません。'
                : 'Status unavailable.'}
        </p>
      )}
    </div>
  );
}
