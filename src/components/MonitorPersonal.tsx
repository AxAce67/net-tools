'use client';
import { askConfirm } from './askConfirm';
import { useEffect, useState } from 'react';
import type { Dashboard } from '@/lib/monitor';
import { useLocale } from '@/i18n/useLocale';
import { favorites } from './lookup/finder';
import { readHistory } from './lookup/history';
import Picker from './Picker';
import SettingSwitch from './SettingSwitch';

const card = 'space-y-3 rounded-3xl bg-card p-5 sm:p-6';
const muted = 'text-sm leading-6 text-muted-foreground';
const fav = 'net-tools.favorites.v1',
  historyKey = 'net-tools.history.v1';
async function personal(action: string, values: Record<string, unknown> = {}) {
  const r = await fetch('/api/monitor/personal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...values }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw Error();
  return r.json();
}

function BrowserAlerts({ vapid }: { vapid?: string }) {
  const ja = useLocale() === 'ja';
  const [active, set] = useState(false),
    [busy, wait] = useState(false),
    [failed, error] = useState(false);
  useEffect(() => {
    let live = true;
    if ('serviceWorker' in navigator && 'PushManager' in window)
      void navigator.serviceWorker
        .getRegistration()
        .then((w) => w?.pushManager.getSubscription())
        .then(async (subscription) => {
          if (subscription) {
            const info = await personal('state', { subscription });
            if (live) set(info.enabled);
          }
        })
        .catch(() => {
          if (live) error(true);
        });
    return () => {
      live = false;
    };
  }, []);
  async function toggle() {
    wait(true);
    error(false);
    try {
      if (!vapid || !('PushManager' in window) || !('Notification' in window)) throw Error();
      if (!active && (await Notification.requestPermission()) !== 'granted') throw Error();
      await navigator.serviceWorker.register('/sw.js');
      const worker = await navigator.serviceWorker.ready;
      const subscription =
        (await worker.pushManager.getSubscription()) ||
        (!active && (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapid })));
      if (subscription) await personal(active ? 'disable' : 'enable', { subscription });
      if (active && subscription) await subscription.unsubscribe();
      set(!active);
    } catch {
      error(true);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <SettingSwitch
        label={ja ? 'このブラウザに通知' : 'Push notifications'}
        checked={active}
        disabled={busy || !vapid}
        onChange={() => void toggle()}
        hint={
          ja
            ? 'ログイン中、全モニターの障害・復旧をドメイン名付きで通知します。'
            : 'Show domain names for outages and recoveries across all monitors while signed in.'
        }
      />
      {failed && (
        <p className="text-sm text-bad" role="alert">
          {ja ? 'ブラウザの対応状況と通知の許可を確認してください。' : 'Check browser support and notification permissions.'}
        </p>
      )}
    </div>
  );
}

type Props = { data: Dashboard; run: (action: string, params?: Record<string, unknown>) => Promise<boolean> };
export function AlertPreferences({ data, run }: Props) {
  const ja = useLocale() === 'ja';
  return (
    <section className={card}>
      <h2 className="font-semibold">{ja ? 'アカウント共通の通知' : 'Account notifications'}</h2>
      <SettingSwitch
        label={ja ? '週次レポートをメールで受信' : 'Weekly email report'}
        hint={
          ja
            ? '設定から7日ごとに前日までの7日間（UTC）の稼働率を送ります。'
            : 'Every seven days, receive uptime for the previous seven full UTC days.'
        }
        checked={!!data.weekly}
        onChange={() => void run('preferences', { weekly: !data.weekly, escalation: data.escalation || 0 })}
      />
      <BrowserAlerts vapid={data.vapid} />
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm font-medium">
        {ja ? '未対応時の再通知' : 'Unacknowledged incidents'}
        <Picker
          label={ja ? '再通知までの時間' : 'Reminder delay'}
          value={String(data.escalation || 0)}
          items={[0, 15, 30, 60].map((n) => ({ value: String(n), label: n ? n + (ja ? '分後' : ' min') : ja ? 'オフ' : 'Off' }))}
          onChange={(v) => void run('preferences', { weekly: !!data.weekly, escalation: Number(v) })}
        />
      </div>
      <p className={muted}>
        {ja
          ? '障害発生から指定時間が過ぎると、設定済みの通知先に一度だけ再通知します。'
          : 'Send one reminder to configured channels if nobody has acknowledged the incident.'}
      </p>
    </section>
  );
}

export default function MonitorPersonal({ data, run }: Props) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [busy, wait] = useState(false),
    [message, tell] = useState('');
  async function sync(action: 'store' | 'restore' | 'clear') {
    const prompt =
      action === 'store'
        ? ja
          ? 'お気に入りと診断履歴（入力・結果を含む）でサーバーの保存内容を上書きしますか？'
          : 'Replace the server copy with favorites and history, including queries and results?'
        : action === 'restore'
          ? ja
            ? 'このブラウザのお気に入りと診断履歴を上書きしますか？'
            : 'Replace favorites and history in this browser?'
          : ja
            ? 'サーバーの保存内容を削除しますか？'
            : 'Delete the server copy?';
    if (!(await askConfirm(prompt))) return;
    wait(true);
    tell('');
    try {
      const localFav = localStorage.getItem(fav),
        localHistory = localStorage.getItem(historyKey);
      const result = await personal(
        action,
        action === 'store' ? { favorites: favorites(localFav), history: readHistory(localHistory) } : {},
      );
      if (action === 'restore') {
        localStorage.setItem(historyKey, JSON.stringify(readHistory(JSON.stringify(result.history))));
        localStorage.setItem(fav, JSON.stringify(favorites(JSON.stringify(result.favorites))));
        for (const k of [fav, historyKey]) window.dispatchEvent(new Event(k));
      }
      tell(ja ? '完了しました。' : 'Done.');
      if (action !== 'restore') await run('refresh');
    } catch {
      tell(ja ? '保存容量または接続を確認してください。' : 'Check storage and connection.');
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {data.admin && (
        <section className={card}>
          <h2 className="font-semibold">{ja ? '運営管理' : 'Administration'}</h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {Object.values([
              data.admin.accounts,
              data.admin.monitors,
              data.admin.incidents,
              data.admin.overdue,
              data.admin.queued,
            ]).map((v, i) => (
              <div key={i}>
                <dt className={muted}>
                  {
                    (ja
                      ? ['アカウント', '監視数', '障害', '測定遅延', 'メール待ち']
                      : ['Accounts', 'Monitors', 'Incidents', 'Overdue', 'Queued email'])[i]
                  }
                </dt>
                <dd className="text-xl font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <section className={card}>
        <h2 className="font-semibold">{ja ? 'お気に入りと診断履歴' : 'Favorites and history'}</h2>
        <p className={muted}>
          {ja
            ? '端末間で手動で同期できます。診断の入力と結果を含む最新20件までを暗号化してサーバーに保存します。'
            : 'Manually sync favorites and up to 20 saved lookups, including queries and results. The server copy is encrypted.'}
        </p>
        {data.backup && (
          <p className={muted}>
            {ja ? '最終保存 ' : 'Last saved '}
            {new Date(data.backup).toLocaleString(locale)}
          </p>
        )}
        <fieldset disabled={busy} className="flex min-w-0 flex-wrap gap-2">
          <button className="quiet-action" onClick={() => void sync('store')}>
            {ja ? 'サーバーに保存' : 'Save to server'}
          </button>
          {data.backup && (
            <>
              <button className="quiet-action" onClick={() => void sync('restore')}>
                {ja ? 'この端末に取り込む' : 'Restore here'}
              </button>
              <button className="min-h-11 px-3 text-sm text-bad" onClick={() => void sync('clear')}>
                {ja ? 'サーバーから削除' : 'Delete backup'}
              </button>
            </>
          )}
        </fieldset>
        <p role="status" className={muted}>
          {message}
        </p>
      </section>
      {!!data.logins?.length && (
        <details className={card}>
          <summary className="cursor-pointer font-semibold">{ja ? 'ログイン履歴' : 'Login history'}</summary>
          {data.logins.map((l) => (
            <div key={l.at}>
              <time className="text-sm">{new Date(l.at).toLocaleString(locale)}</time>
              <p className="text-xs text-muted-foreground">{l.device}</p>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
