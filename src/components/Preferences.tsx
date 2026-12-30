'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { useKept } from './useKept';
import type { Region } from '@/lib/agents';
import Picker from './Picker';
import SettingSwitch from './SettingSwitch';
import { Card, PageHeader } from './ui';

export function Runtime() {
  const ja = useLocale() === 'ja';
  const [update, set] = useState<ServiceWorker | null>(null);
  const [offline, mark] = useState(false);
  const [, density] = useKept('compact', false);
  const [, region] = useKept<Region>('default:region', 'jp');
  const [, units] = useKept('speed:unit', 'Mbps');
  useEffect(() => {
    try {
      const r = localStorage.getItem('net.region');
      if (r === 'jp' || r === 'us' || r === 'sg') region(r);
      units(localStorage.getItem('net.units') === 'MB/s' ? 'MB/s' : 'Mbps');
      density(document.documentElement.classList.toggle('compact', localStorage.getItem('net.compact') === '1'));
    } catch {
      /* Storage can be disabled. */
    }
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          if (reg.waiting) set(reg.waiting);
          reg.onupdatefound = () => {
            const w = reg.installing;
            if (w)
              w.onstatechange = () => {
                if (w.state === 'installed' && navigator.serviceWorker.controller) set(w);
              };
          };
        })
        .catch(() => {});
    }
    const sync = () => mark(!navigator.onLine);
    const click = (e: MouseEvent) => {
      const a = (e.target as Element)?.closest('a');
      if (!navigator.onLine && a && a.origin === location.origin && !a.download && !a.hash) {
        e.preventDefault();
        e.stopPropagation();
        location.assign(a.href);
      }
    };
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
      document.removeEventListener('click', click, true);
    };
  }, [region, units, density]);
  if (offline)
    return (
      <div className="p-2 text-center text-sm">
        {ja ? 'オフライン · 保存した計算・解析ツールと履歴が使えます。' : 'Offline · Saved local tools and history only.'}
      </div>
    );
  if (!update) return null;
  return (
    <button
      className="p-2 text-sm text-primary"
      onClick={() => {
        navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
        update.postMessage('activate');
      }}
    >
      {ja ? '新版に更新する' : 'Reload to update'}
    </button>
  );
}
export function Preferences() {
  const ja = useLocale() === 'ja';
  const [compact, density] = useKept('compact', false);
  const [region, set] = useKept<Region>('default:region', 'jp');
  const [unit, units] = useKept('speed:unit', 'Mbps');
  const [busy, wait] = useState(false),
    [status, show] = useState('');
  function save(k: string, v: string) {
    try {
      localStorage.setItem('net.' + k, v);
    } catch {
      show(ja ? '保存できません。' : 'Storage unavailable.');
    }
  }
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={ja ? '設定' : 'Settings'}
        lead={ja ? '変更はこのブラウザに保存されます。' : 'Changes are saved in this browser.'}
      />
      <Card title={ja ? '表示と測定' : 'Display and measurements'}>
        <SettingSwitch
          label={ja ? 'コンパクト表示' : 'Compact layout'}
          hint={ja ? 'カード内とツール一覧の余白を小さくします。' : 'Reduce space inside cards and tool lists.'}
          checked={compact}
          onChange={() => {
            density(!compact);
            document.documentElement.classList.toggle('compact', !compact);
            save('compact', compact ? '0' : '1');
          }}
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          {ja ? '速度・回線品質の既定拠点' : 'Default speed and quality test site'}
          <Picker
            label={ja ? '既定の拠点' : 'Default location'}
            value={region}
            items={['jp', 'us', 'sg'].map((value, i) => ({
              value,
              label: (ja ? ['大阪', 'フェニックス', 'シンガポール'] : ['Osaka', 'Phoenix', 'Singapore'])[i],
            }))}
            onChange={(v) => {
              save('region', v);
              set(v as Region);
            }}
          />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
          {ja ? '回線速度グラフの単位' : 'Speed chart units'}
          <Picker
            label={ja ? '比較グラフの単位' : 'History chart units'}
            value={unit}
            items={['Mbps', 'MB/s'].map((value) => ({ value, label: value }))}
            onChange={(v) => {
              save('units', v);
              units(v);
            }}
          />
        </div>
      </Card>
      <Card title={ja ? 'オフライン利用' : 'Offline access'}>
        <p className="mb-4 text-sm text-muted-foreground">
          {ja
            ? '計算・解析ツールと保存済みの履歴を、通信できないときにも開けます。アプリ更新後はもう一度保存してください。'
            : 'Save calculators, local analysis tools and access to your history for use without a connection. Save again after an update.'}
        </p>
        <button
          className="primary-action"
          disabled={busy}
          onClick={async () => {
            wait(true);
            show('');
            try {
              const w = (await navigator.serviceWorker?.getRegistration())?.active;
              if (!w) throw Error();
              await new Promise<void>((resolve, reject) => {
                const c = new MessageChannel();
                const timer = setTimeout(reject, 90000);
                c.port1.onmessage = (e) => {
                  clearTimeout(timer);
                  c.port1.close();
                  if (e.data) resolve();
                  else reject();
                };
                w.postMessage(ja ? 'ja' : 'en', [c.port2]);
              });
              show(ja ? '保存しました。' : 'Saved.');
            } catch {
              show(ja ? '保存できません。接続を確認して再試行してください。' : 'Could not save. Check connectivity and retry.');
            } finally {
              wait(false);
            }
          }}
        >
          {busy ? '…' : ja ? 'オフライン用に保存' : 'Save for offline use'}
        </button>{' '}
        <span role="status" className="block text-sm empty:hidden mt-2">
          {status}
        </span>
      </Card>
      <Card title={ja ? 'ホーム画面に追加' : 'Add to Home Screen'}>
        <p className="text-sm">
          {ja
            ? 'ブラウザの共有メニューや設定メニューから「ホーム画面に追加」または「アプリをインストール」を選びます。'
            : 'Use Add to Home Screen or Install app from your browser’s share or settings menu.'}
        </p>
      </Card>
    </div>
  );
}
