'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { Badge } from './ui';

export default function PlatformHealth() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [state, set] = useState<{ healthy: boolean | null; at: number }>();
  useEffect(() => {
    let active = true;
    async function load() {
      let healthy = null;
      try {
        const response = await fetch('/api/monitor/health', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        if (response.ok) healthy = (await response.json()).healthy === true;
        else if (response.status === 503) healthy = false;
      } catch {
        healthy = null;
      }
      if (active) set({ healthy, at: Date.now() });
    }
    void load();
    const timer = setInterval(load, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">{ja ? '監視基盤の稼働状況' : 'Monitoring platform health'}</h1>
      <section className="space-y-4 rounded-3xl bg-card p-6">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-medium">{ja ? '定期監視とデータベース' : 'Scheduler and database'}</h2>
          <Badge tone={state?.healthy ? 'good' : state?.healthy === false ? 'bad' : 'neutral'}>
            {!state
              ? ja
                ? '確認中'
                : 'Checking'
              : state.healthy
                ? ja
                  ? '正常'
                  : 'Operational'
                : state.healthy === false
                  ? ja
                    ? '要確認'
                    : 'Degraded'
                  : ja
                    ? '取得できません'
                    : 'Unavailable'}
          </Badge>
        </div>
        <p className="text-sm leading-6 text-muted-foreground">
          {ja
            ? '毎分、監視ワーカーの更新が2分以内で、予定時刻を3分以上過ぎた測定がないか確認します。'
            : 'Every minute we check the worker heartbeat (2 minutes) and look for checks overdue by more than 3 minutes.'}
        </p>
        {state && (
          <p className="text-xs text-muted-foreground">
            {ja ? '確認日時 ' : 'Checked '}
            {new Date(state.at).toLocaleString(locale)}
          </p>
        )}
      </section>
    </div>
  );
}
