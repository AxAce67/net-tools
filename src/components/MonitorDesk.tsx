'use client';
import { useKept } from './useKept';
import { askConfirm } from './askConfirm';
import MonitorPersonal, { AlertPreferences } from './MonitorPersonal';
import Link from 'next/link';
import MonitorTeam, { Incoming } from './MonitorTeam';
import { useEffect, useState, type ReactNode } from 'react';
import {
  LayoutGrid,
  Activity,
  Search,
  RefreshCw,
  CircleCheck,
  Fingerprint,
  TriangleAlert,
  Monitor,
  Bell,
  Users,
  UserRound,
  CalendarClock,
  ChartColumn,
  ChevronRight,
  Plus,
} from 'lucide-react';
import {
  dnsTypes,
  reachable,
  checkName,
  monitorLimit,
  displayState,
  monthlyReport,
  summary,
  type Dashboard,
  type Target,
  type Checks,
} from '@/lib/monitor';
import { useLocale } from '@/i18n/useLocale';
import { Rows, Operations, Transfer } from './MonitorOperations';
import { baseCheck } from '@/lib/monitorOps';
import { MonthlyGoal } from './MonitorInsights';
import { DailyHistory, StatusBadge } from './MonitorStatus';
import Picker from './Picker';
import { pill } from './ui';

type Command = (action: string, params?: Record<string, unknown>) => Promise<boolean>;
const field = 'min-h-11 min-w-0 w-full bg-background border border-input rounded-xl px-3';
const card = 'rounded-3xl bg-card p-4 sm:p-6 space-y-3';
const sub = 'text-sm text-muted-foreground';
const action = 'min-h-11 text-sm font-medium text-primary hover:underline';
export function SignInOptions({ data, run, onBusy }: { data: Dashboard; run: Command; onBusy?: (busy: boolean) => void }) {
  const ja = useLocale() === 'ja';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function authenticate(register: boolean) {
    setError('');
    onBusy?.(true);
    setBusy(true);
    try {
      const lib = await import('@simplewebauthn/browser');
      async function request(response?: unknown) {
        const r = await fetch('/api/monitor/passkey', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ register, response }),
        });
        const v = await r.json();
        if (!r.ok) throw Error(v.error);
        return v;
      }
      const optionsJSON = await request();
      await request(register ? await lib.startRegistration({ optionsJSON }) : await lib.startAuthentication({ optionsJSON }));
      location.assign(location.pathname);
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'second'
          ? ja
            ? '先にメールか連携済みのアカウントでログインしてください。'
            : 'Sign in with email or OAuth first.'
          : e instanceof Error && e.message === 'fresh'
            ? ja
              ? '再ログインしてください'
              : 'Sign in again'
            : ja
              ? 'パスキーを確認できませんでした'
              : 'Passkey verification failed',
      );
    } finally {
      onBusy?.(false);
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <div className={data.email ? 'flex flex-wrap gap-2' : 'grid gap-2'}>
        <button
          className={data.email ? 'quiet-action' : 'quiet-action border border-input bg-transparent text-primary'}
          disabled={busy}
          onClick={() => void authenticate(!!data.email)}
        >
          {!data.email && <Fingerprint className="size-5" aria-hidden />}
          {busy
            ? ja
              ? '確認中…'
              : 'Verifying…'
            : data.email
              ? ja
                ? 'パスキーを追加'
                : 'Add passkey'
              : ja
                ? 'パスキーを使う'
                : 'Use passkey'}
        </button>
        {data.pending ? (
          <button disabled={busy} className={action} onClick={() => void run('logout')}>
            {ja ? 'キャンセル' : 'Cancel'}
          </button>
        ) : (
          data.providers?.map((p) =>
            data.linked?.includes(p) ? (
              <button key={p} className={action} onClick={() => void run('unlink', { provider: p })}>
                {p} · {ja ? '解除' : 'Disconnect'}
              </button>
            ) : (
              <a key={p} className="quiet-action" href={'/api/monitor/oauth?provider=' + p + '&locale=' + (ja ? 'ja' : 'en')}>
                {p === 'google' ? 'Google' : 'GitHub'}
                {data.email ? (ja ? ' と連携' : ' · Link') : ''}
              </a>
            ),
          )
        )}
      </div>
      {!!data.providers?.length && !data.email && !data.pending && (
        <p className={sub}>
          {ja
            ? '初回はメールで登録し、アカウント画面から連携してください。'
            : 'First sign in by email and link your provider in Account.'}
        </p>
      )}
      {error && (
        <p className="text-sm text-bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function CheckFields({ checks: c, set, locked }: { locked?: boolean; checks: Checks; set: (c: Checks) => void }) {
  const ja = useLocale() === 'ja';
  const categories = [
    ['Web', ['https', 'http', 'browser']],
    ['API', ['api', 'websocket']],
    [ja ? 'ネットワーク' : 'Network', ['ping', 'tcp', 'udp', 'bgp']],
    [ja ? 'ドメインと DNS' : 'Domain and DNS', ['dns', 'dnssec', 'propagation', 'domain']],
    ['TLS', ['tls']],
    [ja ? 'サービス' : 'Services', ['smtp', 'imap', 'ntp', 'minecraft']],
    [ja ? '定期処理' : 'Scheduled jobs', ['heartbeat']],
  ] as const;
  const modes = categories.flatMap(([group, values]) =>
    values.map((value) => ({
      group,
      value,
      label:
        (
          {
            browser: ja ? 'ブラウザ' : 'Browser',
            propagation: ja ? 'DNS 伝播' : 'DNS propagation',
            domain: ja ? 'ドメイン期限' : 'Domain expiry',
            udp: 'UDP (DNS)',
            smtp: 'SMTP (TLS)',
            imap: 'IMAP (TLS)',
            minecraft: 'Minecraft Java',
            websocket: 'WebSocket',
            heartbeat: 'Heartbeat',
          } as Record<string, string>
        )[value] || value.toUpperCase(),
    })),
  );
  const web = c.mode === 'api' || c.mode === 'http' || c.mode === 'https';
  const regional = c.mode === 'propagation' || c.mode === 'ping' || (c.mode === 'https' && c.path === '/' && !c.keyword && !c.json);
  return (
    <div className="my-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
        {!locked && (
          <div className="flex w-full flex-wrap items-center gap-2">
            <span className={sub}>{ja ? 'テンプレート' : 'Templates'}</span>
            {(['https', 'api', 'smtp'] as const).map((mode, i) => (
              <button
                type="button"
                key={mode}
                className="rounded-full bg-muted px-4 py-2.5 text-sm hover:bg-accent"
                onClick={async () => {
                  if (
                    (c.keyword || c.header || c.json || c.expected || c.path !== '/' || c.threshold || c.code) &&
                    !(await askConfirm(ja ? '現在の監視条件を置き換えますか？' : 'Replace current conditions?'))
                  )
                    return;
                  set({
                    ...baseCheck,
                    mode,
                    ...(mode === 'api' ? { code: 200, path: '/health' } : mode === 'https' ? { threshold: 5000 } : {}),
                  });
                }}
              >
                {(ja ? ['Web サイト', 'API /health', 'メールサーバー'] : ['Website', 'API /health', 'Mail server'])[i]}
              </button>
            ))}
          </div>
        )}
        {ja ? '監視方法' : 'Method'}
        {locked ? (
          <strong>{c.mode.toUpperCase()}</strong>
        ) : (
          <Picker
            label={ja ? '監視方法' : 'Method'}
            items={modes}
            value={c.mode}
            onChange={(mode) =>
              set({
                mode: mode as Checks['mode'],
                record: mode === 'dns' ? 'A' : undefined,
                path: '/',
                port: 443,
                keyword: '',
                json: '',
                expected: '',
                threshold: 0,
              })
            }
          />
        )}
      </div>
      <p className={sub}>
        {c.mode === 'browser'
          ? ja
            ? '外部の Playwright からページの読み込み時間を送信します。'
            : 'Report page load times from an external Playwright runner.'
          : c.mode === 'heartbeat'
            ? ja
              ? '追加後、設定で送信用キーを発行してください。'
              : 'Create a heartbeat key in Settings after adding.'
            : regional
              ? ja
                ? '大阪・フェニックス・シンガポールから測定'
                : 'Osaka, Phoenix and Singapore'
              : ja
                ? '監視ワーカーから測定（1拠点）'
                : 'Single worker check'}
      </p>
      {c.mode === 'dns' && (
        <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <div className="grid gap-2 text-sm">
            {ja ? 'レコード' : 'Record'}
            <Picker
              label={ja ? 'レコード' : 'Record'}
              value={c.record || 'A'}
              items={dnsTypes.map((value) => ({ value, label: value }))}
              onChange={(record) => set({ ...c, record: record as Checks['record'], expected: '' })}
            />
          </div>
          <label className="grid gap-2 text-sm">
            {ja ? '期待する値（任意）' : 'Expected value (optional)'}
            <input
              className={field + ' text-base'}
              value={c.expected}
              onChange={(e) => set({ ...c, expected: e.target.value })}
              maxLength={120}
              placeholder={ja ? '空欄ならレコードの存在を確認' : 'Leave blank to check presence'}
            />
          </label>
        </div>
      )}
      {c.mode === 'dnssec' && (
        <p className={sub}>
          {ja
            ? 'A レコードの応答で検証リゾルバーの AD フラグを確認します。'
            : 'Require a signed A answer with the validating resolver’s AD flag.'}
        </p>
      )}
      {c.mode === 'tls' && (
        <p className={sub}>
          {ja ? '443 番ポートで証明書の信頼性、ホスト名、有効期限を確認します。' : 'Check TLS trust, hostname and expiry on port 443.'}
        </p>
      )}
      {c.mode === 'tcp' && (
        <Picker
          label="Port"
          value={String(c.port)}
          items={[80, 443, 465, 587, 853, 993].map((p) => ({ value: String(p), label: 'TCP ' + p }))}
          onChange={(port) => set({ ...c, port: Number(port) })}
        />
      )}
      <p className={sub}>
        {
          (
            {
              smtp: 'SMTP · TLS 465 · 220',
              imap: 'IMAP · TLS 993 · OK',
              ntp: 'NTP · UDP 123 · Stratum 1–15',
              udp: 'DNS · UDP 53 · ' + (ja ? '応答の有無を確認' : 'Any DNS response'),
              minecraft: 'Minecraft Java · TCP 25565',
              domain: ja ? '登録期限を毎日確認します。' : 'Checks registration expiry daily.',
              propagation: ja
                ? '3拠点で A レコードの存在または指定値を確認します。'
                : 'Check A records or a specific address in all three regions.',
              bgp: ja ? '先頭の解決先 IP の経路と起点 AS を確認します。' : 'Check the route and origin of the first resolved IP.',
            } as Record<string, string>
          )[c.mode]
        }
      </p>
      {['websocket', 'propagation', 'bgp'].includes(c.mode) && (
        <label className="grid gap-2 text-sm">
          {c.mode === 'websocket'
            ? 'WSS · Path'
            : c.mode === 'bgp'
              ? 'ASN (AS13335)'
              : ja
                ? '期待する IPv4（任意）'
                : 'Expected IPv4 (optional)'}
          <input
            className={field}
            value={c.mode === 'websocket' ? c.path : c.expected}
            onChange={(e) => set({ ...c, [c.mode === 'websocket' ? 'path' : 'expected']: e.target.value })}
          />
        </label>
      )}
      {c.mode === 'api' && (
        <div className="grid gap-3 sm:grid-cols-3">
          {(['code', 'header', 'headerValue'] as const).map((k, i) => (
            <label key={k} className="grid min-w-0 gap-2 text-sm">
              {(ja ? ['期待する HTTP コード', 'ヘッダー名', '完全一致する値'] : ['Status code', 'Header', 'Exact value'])[i]}
              <input
                type={i ? 'text' : 'number'}
                min={100}
                max={599}
                placeholder={['2xx / 3xx', 'Content-Type', 'application/json'][i]}
                className={field + ' min-w-0'}
                value={c[k] || ''}
                onChange={(e) => set({ ...c, [k]: i ? e.target.value : Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
      )}
      {web && (
        <details>
          <summary className="cursor-pointer py-3 text-sm font-medium text-primary">
            {ja ? 'パス・本文・JSON の条件' : 'Path, keyword and JSON checks'}
          </summary>
          <p className={sub}>
            {ja ? '本文の先頭64 KiBを照合します。秘密情報は入力しないでください。' : 'Checks the first 64 KiB. Do not enter secrets.'}
          </p>
          {(['path', 'keyword', 'json', 'expected'] as const).map((k, i) => (
            <label key={k} className="mt-2 block text-sm">
              {
                (ja
                  ? ['パス', '含まれる文字列', 'JSON の項目（例 data.status）', '期待値']
                  : ['Path', 'Keyword', 'JSON field (data.status)', 'Expected value'])[i]
              }
              <input
                className={field + ' mt-2 text-base'}
                value={c[k]}
                required={k === 'path'}
                maxLength={k === 'path' ? 200 : 120}
                onChange={(e) => set({ ...c, [k]: e.target.value })}
              />
            </label>
          ))}
        </details>
      )}
      {!['heartbeat', 'domain'].includes(c.mode) && (
        <label className="block text-sm">
          {ja ? '応答時間の上限（ms、0 で無効）' : 'Latency limit (ms, 0 disables)'}
          <input
            className={field + ' mt-2 text-base'}
            type="number"
            min="0"
            max="60000"
            value={c.threshold || ''}
            placeholder="0"
            onChange={(e) => set({ ...c, threshold: Number(e.target.value) })}
          />
        </label>
      )}
    </div>
  );
}

export function Samples({ t }: { t: Target }) {
  const ja = useLocale() === 'ja';
  const [chosen, selectSample] = useState('');
  const samples = t.samples?.slice().reverse() || [];
  if (!samples.length || t.checks?.mode === 'heartbeat') return null;
  const matched = samples.findIndex((s) => s.at === chosen);
  const index = matched < 0 ? samples.length - 1 : matched;
  const max = Math.max(1, ...samples.flatMap((s) => s.regions?.map((r) => r.ms ?? 0) ?? [s.ms ?? 0]));
  const regions = samples.some((s) => s.regions) ? ['jp', 'us', 'sg'] : [''];
  return (
    <details className={card}>
      <summary className="cursor-pointer font-semibold">
        {ja ? '直近の測定を詳しく見る' : 'Recent sample details'} · {samples.length}
      </summary>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <time>{new Date(samples[index].at).toLocaleString(ja ? 'ja' : 'en')}</time>
        <button className={action} disabled={matched < 0} onClick={() => selectSample('')}>
          {ja ? '最新の測定' : 'Latest'}
        </button>
      </div>
      {regions.map((region, i) => {
        const series = samples.map((s) => ({ at: s.at, ms: region ? s.regions?.find((r) => r.region === region)?.ms : s.ms }));

        const observed = samples.flatMap((s) => s.regions?.filter((r) => r.region === region && r.available) ?? []);
        const good = observed.filter((r) => reachable(r.status)).length;
        return (
          <div key={region}>
            <p className={sub}>
              {region
                ? (ja ? ['大阪', 'フェニックス', 'シンガポール'] : ['Osaka', 'Phoenix', 'Singapore'])[i]
                : ja
                  ? '測定ワーカー'
                  : 'Worker'}{' '}
              · {series[index]?.ms ?? '—'} ms
              {!!observed.length && (
                <span className="float-right text-xs tabular-nums">
                  {ja ? '成功率 ' : 'Success '}
                  {((100 * good) / observed.length).toFixed(1)}% · {good}/{observed.length}
                </span>
              )}
            </p>
            <div className="mt-2 flex h-14 items-end gap-px">
              {series.map((s, j) => (
                <span
                  key={s.at}
                  onPointerEnter={() => selectSample(s.at)}
                  onClick={() => selectSample(s.at)}
                  className={
                    'flex-1 rounded-sm cursor-pointer ' + (s.ms == null ? 'bg-border' : j === index ? 'bg-primary' : 'bg-primary/45')
                  }
                  style={{ height: Math.max(5, ((s.ms ?? 0) * 100) / max) + '%' }}
                  title={new Date(s.at).toLocaleString() + ' · ' + (s.ms ?? '—') + ' ms'}
                />
              ))}
            </div>
          </div>
        );
      })}
      <input
        type="range"
        className="w-full accent-primary"
        aria-label={ja ? '測定時刻' : 'Sample time'}
        min={0}
        max={samples.length - 1}
        value={index}
        onChange={(e) => selectSample(samples[Number(e.target.value)].at)}
      />
      <div className="flex justify-between gap-2 text-xs text-muted-foreground">
        {[samples[0], samples.at(-1)!].map((s, i) => (
          <time key={i}>{new Date(s.at).toLocaleTimeString(ja ? 'ja' : 'en')}</time>
        ))}
      </div>
    </details>
  );
}

function MonitorName({ target: t }: { target: Target }) {
  return (
    <span className="block min-w-0 text-left">
      <strong>{t.label || checkName(t)}</strong>
      <span className={'block ' + sub}>
        {t.label && checkName(t) + ' · '}
        {t.checks?.mode?.toUpperCase() || 'HTTPS'}
      </span>
    </span>
  );
}

const sections = ['monitors', 'incidents', 'status', 'maintenance', 'reports', 'notifications', 'team', 'account', 'dashboard'];
const navigation = [8, 0, 1, 2, 3, 4, 5, 6, 7];
export default function Desk({
  data,
  now,
  run,
  open,
  add,
  accountOnly,
  account,
  workspace,
}: {
  data: Dashboard;
  now: number;
  run: Command;
  open: (id: string, tab: string) => void;
  add: () => void;
  accountOnly?: boolean;
  account: ReactNode;
  workspace: (s: string) => void;
}) {
  const ja = useLocale() === 'ja';
  const [page, setPage] = useState(8),
    [query, search] = useKept('desk:search:' + (data.workspace ?? data.email), ''),
    [filter, select] = useKept('desk:state:' + (data.workspace ?? data.email), 0);
  useEffect(() => {
    const sync = () => {
      const i = sections.indexOf(location.hash.slice(1).split('/')[0]);
      setPage(i < 0 ? 8 : i);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  function navigate(i: number) {
    if (i === 7) {
      location.assign('/' + (ja ? 'ja' : 'en') + '/account');
      return;
    }
    location.hash = sections[i];
    setPage(i);
    window.scrollTo({ top: 0 });
  }
  const refresh = (
    <button
      type="button"
      aria-label={ja ? '表示を更新' : 'Refresh'}
      title={ja ? '表示を更新' : 'Refresh'}
      className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent"
      onClick={() => void run('refresh')}
    >
      <RefreshCw className="size-[18px]" />
    </button>
  );
  const [month, setMonth] = useState('0');
  const owner = !data.role || data.role === 'owner';
  const names = ja
    ? ['監視対象', '障害対応', 'ステータスページ', 'メンテナンス', 'レポート', '通知先', 'チーム', 'アカウント', 'ダッシュボード']
    : ['Monitors', 'Incidents', 'Status pages', 'Maintenance', 'Reports', 'Channels', 'Team', 'Account', 'Dashboard'];
  const icons = [Activity, TriangleAlert, Monitor, CalendarClock, ChartColumn, Bell, Users, UserRound, LayoutGrid];
  const pageId = accountOnly ? 7 : owner || [0, 1, 4, 8].includes(page) ? page : 0;
  const incidents = data.targets
    .flatMap((t) => (t.incidents || []).map((i) => ({ t, i })))
    .sort((a, b) => Number(!!a.i.ended) - Number(!!b.i.ended) || Date.parse(b.i.started) - Date.parse(a.i.started));
  const active = incidents.filter((x) => !x.i.ended);
  const state = (t: Target) => displayState(t, now);
  const group = (t: Target) => (t.paused ? 2 : ['up', 'pending'].includes(state(t)) ? 0 : 1);
  const [folder, choose] = useKept('desk:folder:' + (data.workspace ?? data.email), '');
  const folders = [...new Set(data.targets.flatMap((t) => (t.group_name ? [t.group_name] : [])))];
  const list = data.targets
    .filter((t) => !folders.includes(folder) || folder === t.group_name)
    .filter(
      (t) =>
        (!filter || (filter === 3 ? !t.paused && state(t) === 'up' : group(t) === filter)) &&
        [checkName(t), t.checks?.mode || 'https', t.label, t.group_name, t.tags]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => Number(group(b) === 1) - Number(group(a) === 1));
  const checked = data.targets.filter((t) => !t.paused);
  const counts = checked
    .map((t) => summary(t, now))
    .reduce((a, b) => ({ good: a.good + b.good, total: a.total + b.total }), { good: 0, total: 0 });
  const date = (s: string) => new Date(s).toLocaleString(ja ? 'ja' : 'en');
  const create = owner && data.targets.length < monitorLimit && (
    <button
      aria-label={ja ? '監視を追加' : 'Add monitor'}
      className={'primary-action ' + (data.targets.length ? 'max-[380px]:size-11 max-[380px]:px-0' : '')}
      onClick={add}
    >
      <Plus className="size-5 shrink-0" />
      <span className={data.targets.length ? 'max-[380px]:sr-only' : ''}>{ja ? '監視を追加' : 'Add monitor'}</span>
    </button>
  );
  const empty = (
    <section className={card + ' text-center sm:py-12'}>
      <Activity className="mx-auto size-9 text-primary" />
      <h2 className="text-lg font-semibold">{ja ? '監視対象がありません' : 'No monitors yet'}</h2>
      {owner && (
        <>
          <p className={sub}>
            {ja ? 'ドメインと監視方法を選んで、最初の監視を始めましょう。' : 'Choose a domain and a check type to start monitoring.'}
          </p>
          {create}
        </>
      )}
    </section>
  );
  return (
    <div
      className={accountOnly ? 'mx-auto max-w-3xl space-y-4' : 'grid items-start gap-4 lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-8'}
    >
      {accountOnly ? (
        <Link className="text-primary" href={'/' + (ja ? 'ja' : 'en') + '/monitor'}>
          ← {ja ? 'モニター' : 'Monitor'}
        </Link>
      ) : (
        <div className="min-w-0 space-y-3 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
          {!!data.teams?.length && (
            <Picker
              label={ja ? 'ワークスペース' : 'Workspace'}
              value={data.workspace || data.email!}
              items={[
                { value: data.email!, label: ja ? '個人' : 'Personal' },
                ...data.teams.map((t) => ({ value: t.owner, label: t.owner })),
              ]}
              onChange={workspace}
            />
          )}
          <div className="flex flex-wrap items-center gap-2 lg:hidden">
            <div className="mr-auto">
              {' '}
              <Picker
                label={ja ? '監視メニュー' : 'Navigation'}
                value={String(pageId)}
                onChange={(v) => navigate(Number(v))}
                items={navigation.flatMap((i) =>
                  owner || [0, 1, 4, 8].includes(i)
                    ? [{ value: String(i), label: names[i] + (i === 1 && active.length ? ' · ' + active.length : '') }]
                    : [],
                )}
              />
            </div>
            {refresh}
            {[0, 8].includes(pageId) && !!data.targets.length && create}
          </div>
          <nav aria-label={ja ? '監視と運用' : 'Operations'} className="hidden gap-1 lg:flex lg:flex-col">
            {navigation.map((j) => {
              const n = names[j];
              const Icon = icons[j];
              return (
                (owner || [0, 1, 4, 8].includes(j)) && (
                  <button
                    key={n}
                    aria-current={pageId === j ? 'page' : undefined}
                    className="flex min-h-11 shrink-0 items-center gap-3 rounded-full px-4 text-sm font-medium hover:bg-accent aria-[current=page]:bg-secondary aria-[current=page]:text-secondary-foreground"
                    onClick={() => navigate(j)}
                  >
                    <Icon className="hidden size-4 lg:block" />
                    {n}
                    {j === 1 && !!active.length && (
                      <span className="ml-auto rounded-full bg-bad-soft px-2 text-xs leading-5 text-bad">{active.length}</span>
                    )}
                  </button>
                )
              );
            })}
          </nav>
          <Link className="hidden px-4 text-sm text-primary lg:block" href={'/' + (ja ? 'ja' : 'en') + '/status'}>
            {ja ? 'サービス稼働状況' : 'Service status'} ↗
          </Link>
        </div>
      )}
      <div className="min-w-0 space-y-3">
        <div className={(accountOnly ? '' : 'max-lg:sr-only max-lg:mb-0 ') + 'flex items-center gap-2'}>
          <h1 className="page-title mr-auto">{names[pageId]}</h1>
          <div className="hidden lg:flex lg:gap-2">
            {refresh}
            {[0, 8].includes(pageId) && !!data.targets.length && create}
          </div>
        </div>
        {owner && <Incoming data={data} run={run} />}
        {[0, 8].includes(pageId) && (
          <>
            <div className="flex flex-wrap justify-between gap-2 px-1 text-xs text-muted-foreground">
              <span>
                {data.targets.length}
                {owner ? ' / ' + monitorLimit : ''} {ja ? '件' : 'monitors'} · {ja ? '更新 ' : 'Updated '}
                {new Date(now).toLocaleTimeString(ja ? 'ja' : 'en')}
              </span>
              {data.standby && (
                <span className={now - Date.parse(data.standby) > 120000 ? 'text-warn' : ''}>
                  {ja ? '予備拠点' : 'Standby'} ·{' '}
                  {now - Date.parse(data.standby) > 120000 ? (ja ? '同期遅延' : 'Delayed') : ja ? '同期済み' : 'Synced'}
                </span>
              )}
            </div>
            {(!data.worker || now - Date.parse(data.worker) > 120000) && (
              <p role="status" className="rounded-2xl bg-muted p-4 text-sm">
                {ja ? '監視ワーカーの更新を確認できません。' : 'Waiting for worker heartbeat.'}
              </p>
            )}
            {pageId === 8 && !!data.targets.length && (
              <dl className="grid grid-cols-2 rounded-3xl bg-card p-2 sm:grid-cols-4 sm:p-3">
                {[
                  [ja ? '正常' : 'Operational', checked.filter((t) => state(t) === 'up').length, 'text-good'],
                  [
                    ja ? '要確認' : 'Review',
                    checked.filter((t) => group(t) === 1).length,
                    checked.some((t) => group(t) === 1) ? 'text-warn' : '',
                  ],
                  [ja ? '未復旧の障害' : 'Open incidents', active.length, active.length ? 'text-bad' : ''],
                  [
                    ja ? '稼働率 · 30日' : '30-day uptime',
                    counts.total ? ((counts.good * 100) / counts.total).toFixed(2) + '%' : '—',
                    '',
                  ],
                ].map(([label, value, tone], index) => (
                  <div key={label} className="relative min-w-0 rounded-2xl p-3 hover:bg-accent">
                    <dt className="text-xs text-muted-foreground">
                      <button
                        className="text-left after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                        aria-label={label + ' ' + value}
                        onClick={() => {
                          if (index === 2 || index === 3) {
                            navigate(index === 2 ? 1 : 4);
                            return;
                          }
                          search('');
                          choose('');
                          select(index === 0 ? 3 : 1);
                          navigate(0);
                        }}
                      >
                        {label} <span aria-hidden>›</span>
                      </button>
                    </dt>
                    <dd className={'mt-1 text-xl sm:text-2xl font-medium tabular-nums ' + tone}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {pageId === 8 && !!active.length && (
              <button
                onClick={() => navigate(1)}
                className="flex w-full items-center gap-3 rounded-2xl bg-bad-soft p-4 text-left hover:brightness-95"
              >
                <TriangleAlert className="size-5 shrink-0 text-bad" />
                <span className="flex-1">
                  <strong>
                    {active[0].t.label || checkName(active[0].t)} · {active[0].i.reason}
                  </strong>
                  <span className="block text-xs leading-5 text-muted-foreground sm:text-sm">
                    {new Date(active[0].i.started).toLocaleString(ja ? 'ja' : 'en', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {active.length}
                    {ja ? ' 件の障害' : ' active'}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-medium text-primary">{ja ? '確認 →' : 'Review →'}</span>
              </button>
            )}
            {pageId === 8 && data.targets.length ? (
              <>
                <section className="rounded-3xl bg-card p-2 sm:p-4">
                  <div className="flex items-center justify-between px-2">
                    <h2 className="text-base font-semibold">{names[0]}</h2>
                    <button
                      className="min-h-11 text-sm text-primary"
                      onClick={() => {
                        select(0);
                        choose('');
                        search('');
                        navigate(0);
                      }}
                    >
                      {ja ? 'すべて表示' : 'View all'} →
                    </button>
                  </div>
                  {[...data.targets]
                    .sort((a, b) => Number(group(b) === 1) - Number(group(a) === 1) || Number(a.paused) - Number(b.paused))
                    .slice(0, 5)
                    .map((t) => (
                      <button
                        key={t.id}
                        onClick={() => open(t.id, 'summary')}
                        className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left text-sm hover:bg-accent"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{t.label || checkName(t)}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {t.label ? checkName(t) : t.checks?.mode || 'HTTPS'}
                          </span>
                        </span>
                        <span className="hidden tabular-nums text-muted-foreground sm:block">
                          {ja ? '30日' : '30d'} · {summary(t, now).rate}
                        </span>
                        <StatusBadge site={t} now={now} />
                      </button>
                    ))}
                </section>
                {incidents.length > active.length && (
                  <section className="rounded-3xl bg-card p-2 sm:p-4">
                    <div className="flex items-center justify-between px-2">
                      <h2 className="text-base font-semibold">{ja ? '最近の復旧' : 'Recently resolved'}</h2>
                      <button className="min-h-11 text-sm text-primary" onClick={() => navigate(1)}>
                        {names[1]} →
                      </button>
                    </div>
                    {incidents
                      .filter(({ i }) => i.ended)
                      .sort((a, b) => Date.parse(b.i.ended!) - Date.parse(a.i.ended!))
                      .slice(0, 3)
                      .map(({ t, i }) => (
                        <button
                          key={t.id + i.started}
                          onClick={() => navigate(1)}
                          className="block w-full rounded-xl p-2 text-left text-sm hover:bg-accent"
                        >
                          <span className="block truncate">
                            {t.label || checkName(t)} · {i.reason}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {date(i.started)} – {i.ended && date(i.ended)}
                          </span>
                        </button>
                      ))}
                  </section>
                )}
              </>
            ) : data.targets.length ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {(ja ? ['すべて', '要確認', '停止中', '正常'] : ['All', 'Review', 'Paused', 'Up']).map((n, i) => (
                    <button key={i} className={pill(i === filter, true)} onClick={() => select(i)} aria-pressed={i === filter}>
                      {n} {data.targets.filter((t) => !i || (i === 3 ? !t.paused && state(t) === 'up' : group(t) === i)).length}
                    </button>
                  ))}
                  <div className="relative min-w-0 flex-1 sm:ml-auto sm:max-w-64 max-sm:basis-full">
                    <Search aria-hidden className="pointer-events-none absolute left-4 top-3.5 size-4 text-muted-foreground" />
                    <input
                      type="search"
                      className="h-11 w-full rounded-full bg-muted pl-10 pr-4 text-base sm:text-sm"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                      placeholder={ja ? '名前・ドメイン・タグを検索' : 'Search name, domain, tag'}
                      aria-label={ja ? '検索' : 'Search'}
                    />
                  </div>
                </div>
                <div className="rounded-3xl bg-card p-2">
                  {(query.trim() || filter !== 0 || folders.includes(folder)) && list.length > 0 && (
                    <div className="flex items-center justify-between px-3 text-sm">
                      <span role="status">
                        {list.length} / {data.targets.length} {ja ? '件' : 'monitors'}
                      </span>
                      <button
                        className="min-h-10 text-primary"
                        onClick={() => {
                          select(0);
                          choose('');
                          search('');
                        }}
                      >
                        {ja ? '条件をクリア' : 'Clear filters'}
                      </button>
                    </div>
                  )}
                  <Rows
                    key={data.workspace}
                    filterControl={
                      <>
                        {folders.length > 0 && (
                          <Picker
                            label={ja ? 'グループ' : 'Group'}
                            value={'g' + (folders.includes(folder) ? folder : '')}
                            items={['', ...folders].map((value) => ({
                              value: 'g' + value,
                              label: value || (ja ? '全グループ' : 'All groups'),
                            }))}
                            onChange={(v) => choose(v.slice(1))}
                          />
                        )}
                      </>
                    }
                    list={list}
                    owner={owner}
                    now={now}
                    run={run}
                    open={open}
                  />
                  {!list.length && (
                    <div className="p-5 text-center text-sm">
                      <p>{ja ? '条件に合う監視対象はありません' : 'No matches'}</p>
                      <button
                        className={action}
                        onClick={() => {
                          select(0);
                          choose('');
                          search('');
                        }}
                      >
                        {ja ? '条件をクリア' : 'Clear filters'}
                      </button>
                    </div>
                  )}
                </div>
                <p className="px-1 text-xs text-muted-foreground">
                  {ja ? '過去30日間の稼働率。グレーは測定なし。' : '30-day uptime. Gray indicates missing data.'}
                </p>
              </>
            ) : (
              empty
            )}
          </>
        )}
        {pageId === 0 && owner && <Transfer data={data} run={run} />}
        {pageId === 1 &&
          (!incidents.length ? (
            <p className="flex items-center gap-3 rounded-3xl bg-card p-6">
              <CircleCheck className="size-5 text-good" />
              {ja ? '障害の記録はありません' : 'No incidents'}
            </p>
          ) : (
            incidents.map(({ i, t }) => (
              <section key={i.id} className={card}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={
                      'rounded-full px-3 py-1 text-xs font-medium ' +
                      (i.ended ? 'bg-good-soft text-good' : i.ack ? 'bg-muted' : 'bg-bad-soft text-bad')
                    }
                  >
                    {i.ended ? (ja ? '復旧済み' : 'Resolved') : i.ack ? (ja ? '対応中' : 'In progress') : ja ? '未対応' : 'Open'}
                  </span>
                  <span className={sub}>
                    {ja ? '継続時間 ' : 'Duration '}
                    {Math.max(0, Math.floor(((i.ended ? Date.parse(i.ended) : now) - Date.parse(i.started)) / 60000))}
                    {ja ? ' 分' : ' min'}
                  </span>
                </div>
                <button className="text-left font-semibold text-primary hover:underline" onClick={() => open(t.id, 'summary')}>
                  {t.label && <span className="block text-foreground">{t.label}</span>}
                  {checkName(t)} · {t.checks?.mode?.toUpperCase() || 'HTTPS'} →
                </button>
                <ol className="space-y-4 border-l border-border pl-4 ml-1">
                  {[
                    { at: i.started, title: (ja ? '障害発生' : 'Outage') + ' · ' + i.reason, tone: 'text-bad', note: null },
                    ...(i.ack
                      ? [
                          {
                            at: i.ack,
                            title: (ja ? '対応開始' : 'Acknowledged') + ' · ' + i.assignee,
                            tone: 'text-primary',
                            note: null,
                          },
                        ]
                      : []),
                    ...(i.escalated
                      ? [{ at: i.escalated, title: ja ? '再通知を予約' : 'Reminder queued', tone: 'text-warn', note: null }]
                      : []),
                    ...(i.ended ? [{ at: i.ended, title: ja ? '復旧' : 'Recovered', tone: 'text-good', note: null }] : []),
                    ...i.notes.map((n) => ({
                      at: n.at,
                      title: n.author + ' · ' + (n.shared ? (ja ? '公開用' : 'Public') : ja ? '内部用' : 'Internal'),
                      tone: 'text-muted-foreground',
                      note: n,
                    })),
                  ]
                    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
                    .map(({ at, title, tone, note }) => (
                      <li key={at + title} className="relative text-sm">
                        <span aria-hidden className={'absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-current ' + tone} />
                        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                          <span className={'font-medium ' + tone}>{title}</span>
                          <time className="text-xs text-muted-foreground">{date(at)}</time>
                        </div>
                        {note && <p className="mt-2 whitespace-pre-wrap rounded-xl bg-muted p-3">{note.body}</p>}
                        {owner && note?.shared && (
                          <button className={action} onClick={() => void run('withdraw', { id: i.id, at })}>
                            {ja ? '掲載を取り下げる' : 'Withdraw update'}
                          </button>
                        )}
                      </li>
                    ))}
                </ol>
                {!i.ack && !i.ended && data.role !== 'viewer' && (
                  <button className="primary-action" onClick={() => void run('ack', { id: i.id })}>
                    {ja ? '対応を開始' : 'Acknowledge'}
                  </button>
                )}
                {owner && !i.ended && !t.paused && (t.notify || t.channels.length > 0) && (
                  <button
                    className={action + ' ml-3'}
                    onClick={async () => {
                      if (
                        await askConfirm(
                          ja
                            ? '設定済みの通知先に再送しますか？（15分に1回）'
                            : 'Send a reminder to configured channels? Once per 15 minutes.',
                        )
                      )
                        void run('remind', { id: i.id });
                    }}
                  >
                    {ja ? '再通知' : 'Send reminder'}
                  </button>
                )}
                {data.role !== 'viewer' && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = e.currentTarget,
                        d = new FormData(f),
                        shared = d.has('shared');
                      if (shared && !(await askConfirm((ja ? '公開しますか？' : 'Publish?') + '\n' + d.get('body')))) return;
                      if (await run('note', { id: i.id, body: d.get('body'), shared })) f.reset();
                    }}
                  >
                    <label className="block text-sm font-medium">
                      {i.ended ? (ja ? '事後報告' : 'Postmortem') : ja ? '対応メモ' : 'Update'}
                      <textarea
                        name="body"
                        required
                        maxLength={800}
                        className={field + ' mt-2 py-3 text-base font-normal'}
                        placeholder={
                          i.ended
                            ? ja
                              ? '原因・影響範囲・復旧作業・再発防止策'
                              : 'Cause, impact, resolution and prevention'
                            : ja
                              ? '対応メモ・調査状況'
                              : 'Investigation update'
                        }
                      />
                    </label>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {owner && t.publication && (
                        <label className="text-sm">
                          <input name="shared" type="checkbox" /> {ja ? 'ステータスページに掲載' : 'Publish on status page'}
                        </label>
                      )}
                      <button className="quiet-action">{ja ? '記録' : 'Save'}</button>
                    </div>
                  </form>
                )}
              </section>
            ))
          ))}
        {pageId === 5 && <AlertPreferences data={data} run={run} />}
        {pageId === 2 && (
          <form
            className={card + ' flex flex-wrap items-end gap-3'}
            onSubmit={(e) => {
              e.preventDefault();
              void run('branding', Object.fromEntries(new FormData(e.currentTarget)));
            }}
          >
            <label className="grid flex-1 gap-2 text-sm">
              {ja ? '公開ページのタイトル' : 'Public page title'}
              <input className={field} name="title" maxLength={60} defaultValue={data.status_title} />
            </label>
            <select aria-label={ja ? 'テーマ色' : 'Accent'} name="color" className={field} defaultValue={data.status_color}>
              <option value="blue">Blue</option>
              <option value="green">Green</option>
              <option value="purple">Purple</option>
            </select>
            <button className="quiet-action">{ja ? '保存' : 'Save'}</button>
          </form>
        )}
        {pageId === 2 && data.targets.filter((t) => t.publication).length > 1 && (
          <section className={card}>
            <h2 className="font-semibold">{ja ? '公開中のサービスをまとめて表示' : 'All public services'}</h2>
            <p className={sub}>
              {ja
                ? '現在公開中の監視対象を1つのリンクにまとめます。追加公開した場合はリンクを再取得してください。'
                : 'This link includes currently published monitors. Get a new link after publishing additional monitors.'}
            </p>
            <Link
              className="quiet-action"
              target="_blank"
              rel="noreferrer"
              href={
                '/' +
                (ja ? 'ja' : 'en') +
                '/status?site=' +
                data.targets.flatMap((t) => (t.publication ? [t.publication] : [])).join(',')
              }
            >
              {ja ? 'まとめて開く ↗' : 'Open combined page ↗'}
            </Link>
          </section>
        )}
        {[2, 3, 4, 5].includes(pageId) && !data.targets.length && empty}
        {[2, 5].includes(pageId) && !!data.targets.length && (
          <p className={sub}>
            {pageId === 2
              ? ja
                ? '監視対象を選択して、公開範囲と共有リンクを管理します。'
                : 'Choose a monitor to manage visibility and sharing.'
              : ja
                ? '監視対象ごとにメール、Discord、Webhook を設定できます。'
                : 'Configure email, Discord and webhooks for each monitor.'}
          </p>
        )}
        {[2, 5].includes(pageId) &&
          data.targets.map((t) => (
            <button
              className="flex w-full items-center justify-between gap-2 rounded-2xl bg-card p-5 text-left hover:bg-accent"
              key={t.id}
              onClick={() => open(t.id, pageId === 2 ? 'settings' : 'alerts')}
            >
              <MonitorName target={t} />
              <span className="ml-auto max-w-[45%] shrink-0 text-right text-sm text-muted-foreground">
                {pageId === 2
                  ? t.publication
                    ? ja
                      ? '公開中'
                      : 'Shared'
                    : ja
                      ? '非公開'
                      : 'Private'
                  : [t.notify ? (ja ? 'メール' : 'Email') : '', ...t.channels].filter(Boolean).join(' · ') ||
                    (ja ? '未設定' : 'Not configured')}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        {pageId === 3 && !!data.targets.length && (
          <p className={sub}>
            {ja
              ? '指定期間中も測定を継続し、新しい通知を停止します。時刻は端末の現地時間です。'
              : 'Continue checks and mute new notifications during this window. Local time.'}
          </p>
        )}
        {pageId === 3 &&
          data.targets.map((t) => (
            <form
              key={t.id}
              className={card}
              onChange={(e) => {
                (e.currentTarget.elements.namedItem('end') as HTMLInputElement).setCustomValidity('');
              }}
              onSubmit={async (e) => {
                e.preventDefault();
                const f = e.currentTarget;
                const d = new FormData(f);
                const end = f.elements.namedItem('end') as HTMLInputElement;
                if (new Date(end.value).getTime() <= Math.max(Date.now(), new Date(String(d.get('start'))).getTime())) {
                  end.setCustomValidity(
                    ja ? '現在時刻と開始時刻より後を指定してください。' : 'Choose a time after both now and the start.',
                  );
                  end.reportValidity();
                  return;
                }
                if (
                  await run('maintenance', {
                    id: t.id,
                    days: Number(d.get('days')),
                    start: new Date(String(d.get('start'))).toISOString(),
                    end: new Date(String(d.get('end'))).toISOString(),
                  })
                )
                  f.reset();
              }}
            >
              <MonitorName target={t} />
              {t.muted_from && t.muted_until && (!!t.repeat_days || Date.parse(t.muted_until) > now) && (
                <p>
                  {t.repeat_days === 1 ? (ja ? '毎日 ' : 'Daily ') : t.repeat_days === 7 ? (ja ? '毎週 ' : 'Weekly ') : ''}
                  {date(t.muted_from)} – {date(t.muted_until)}{' '}
                  <button type="button" className={action} onClick={() => void run('maintenance', { id: t.id, start: null })}>
                    {ja ? '解除' : 'Clear'}
                  </button>
                </p>
              )}
              <details className="group">
                <summary className="cursor-pointer py-2 text-sm font-medium text-primary">
                  {ja ? '通知の停止期間を設定' : 'Schedule a mute window'}
                </summary>
                <div className="my-3 grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-2 text-sm sm:col-span-2">
                    {ja ? '繰り返し（UTC 基準）' : 'Repeat (UTC)'}
                    <select name="days" className={field}>
                      <option value="0">{ja ? '一度だけ' : 'Once'}</option>
                      <option value="1">{ja ? '毎日' : 'Daily'}</option>
                      <option value="7">{ja ? '毎週' : 'Weekly'}</option>
                    </select>
                  </label>
                  {['start', 'end'].map((n, i) => (
                    <label key={n} className="grid min-w-0 gap-2 text-sm">
                      {ja ? ['開始', '終了'][i] : n}
                      <input type="datetime-local" name={n} required className={field + ' text-base'} />
                    </label>
                  ))}
                </div>
                <button className="primary-action">{ja ? '予約する' : 'Schedule'}</button>
              </details>
            </form>
          ))}
        {pageId === 4 && !!data.targets.length && (
          <Picker
            label={ja ? '集計月' : 'Month'}
            value={month}
            onChange={setMonth}
            items={['0', '1'].map((v) => {
              const d = new Date(now);
              d.setUTCDate(1);
              d.setUTCMonth(d.getUTCMonth() - Number(v));
              return { label: d.toISOString().slice(0, 7) + ' UTC', value: v };
            })}
          />
        )}
        {pageId === 4 &&
          data.targets.map((t) => {
            const { monthly, downtime, incidents } = monthlyReport(t, now, month === '0' ? 0 : 1);
            return (
              <section key={t.id} className={card}>
                <button
                  className="flex w-full items-center justify-between gap-3 hover:text-primary"
                  onClick={() => open(t.id, 'summary')}
                >
                  <MonitorName target={t} />
                  <ChevronRight className="size-4 shrink-0" />
                </button>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    [ja ? '稼働率' : 'Uptime', monthly.rate],
                    [ja ? '成功 / 測定' : 'Up / checks', monthly.good + ' / ' + monthly.total],
                    [ja ? '障害件数' : 'Incidents', incidents.length],
                    [
                      ja ? '障害時間' : 'Downtime',
                      (downtime > 0 && downtime < 60000 ? '<1' : Math.round(downtime / 60000)) + (ja ? ' 分' : ' min'),
                    ],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="mt-1 font-semibold tabular-nums">{v}</dd>
                    </div>
                  ))}
                </dl>
                <DailyHistory days={monthly.days} />
                <MonthlyGoal t={t} good={monthly.good} total={monthly.total} now={now} previous={month !== '0'} />
              </section>
            );
          })}
        {pageId === 6 && (
          <>
            <MonitorTeam data={data} run={run} />
            <Operations data={data} run={run} />
          </>
        )}
        {pageId === 7 && (
          <>
            <section className={card}>
              <h2 className="font-semibold">{ja ? 'プロフィール' : 'Profile'}</h2>
              <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
                <span>{data.email}</span>
                <button className={action} onClick={() => void run('logout')}>
                  {ja ? 'ログアウト' : 'Sign out'}
                </button>
              </div>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run('profile', { name: new FormData(e.currentTarget).get('name') });
                }}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
                  {Array.from(data.name || data.email!)[0]?.toUpperCase()}
                </span>
                <input
                  className={field + ' text-base'}
                  name="name"
                  aria-label={ja ? '表示名' : 'Display name'}
                  maxLength={50}
                  defaultValue={data.name}
                  placeholder={ja ? '表示名' : 'Display name'}
                />
                <button className="quiet-action shrink-0">{ja ? '保存' : 'Save'}</button>
              </form>
              <button
                className={action}
                onClick={() => {
                  const a = document.createElement('a');
                  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
                  a.download = 'monitor.json';
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                }}
              >
                {ja ? '表示中の監視データを保存' : 'Export dashboard'} · JSON
              </button>
            </section>
            <section className={card}>
              <h3 className="font-semibold">{ja ? 'ログインと認証' : 'Sign-in and security'}</h3>
              <p className={sub}>
                {data.mfa
                  ? ja
                    ? '二段階認証は有効です。'
                    : 'Two-step verification is on.'
                  : !data.keys?.length
                    ? ja
                      ? 'パスキーを追加すると、指紋や顔認証などでログインできます。'
                      : 'Add a passkey to sign in with your device.'
                    : ja
                      ? '二段階認証は無効です。'
                      : 'Two-step verification is off.'}
              </p>
              <SignInOptions data={data} run={run} />
              {data.keys?.map((k) => (
                <p key={k.id}>
                  Passkey · {date(k.created)}{' '}
                  <button
                    className={action}
                    disabled={data.mfa && data.keys?.length === 1}
                    onClick={async () => {
                      if (await askConfirm(ja ? 'パスキーを削除しますか？' : 'Remove passkey?')) void run('forget', { id: k.id });
                    }}
                  >
                    {ja ? '削除' : 'Remove'}
                  </button>
                </p>
              ))}
              {!!data.keys?.length && (
                <button
                  className="quiet-action"
                  onClick={async () => {
                    if (
                      await askConfirm(
                        ja
                          ? 'ログインにメールまたは外部認証とパスキーの両方が必要になります。変更すると他の端末からログアウトします。'
                          : 'Two-step sign-in requires a passkey plus email or OAuth. Changing this signs out other devices.',
                      )
                    )
                      void run('mfa', { value: !data.mfa });
                  }}
                >
                  {data.mfa ? (ja ? '二段階認証を解除' : 'Disable two-step') : ja ? '二段階認証を有効化' : 'Enable two-step'}
                </button>
              )}
              <h3 className="font-semibold">{ja ? 'ログイン端末' : 'Sessions'}</h3>
              {data.devices?.map((d) => (
                <div key={d.id} className={sub + ' rounded-2xl bg-muted px-4 py-2'}>
                  <details>
                    <summary className="cursor-pointer py-2 text-foreground">
                      {/iPhone|iPad/.test(d.device)
                        ? 'iOS'
                        : /Android/.test(d.device)
                          ? 'Android'
                          : /Windows/.test(d.device)
                            ? 'Windows'
                            : /Macintosh/.test(d.device)
                              ? 'macOS'
                              : /Linux/.test(d.device)
                                ? 'Linux'
                                : ja
                                  ? '端末'
                                  : 'Device'}{' '}
                      ·{' '}
                      {/Edg/.test(d.device)
                        ? 'Edge'
                        : /Chrome|CriOS/.test(d.device)
                          ? 'Chrome'
                          : /Firefox/.test(d.device)
                            ? 'Firefox'
                            : /Safari/.test(d.device)
                              ? 'Safari'
                              : 'Browser'}{' '}
                      {d.current && <span className="ml-2 text-xs text-good">{ja ? 'この端末' : 'Current'}</span>}
                    </summary>
                    <p className="pb-2 text-xs">{d.device}</p>
                  </details>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                    <span>
                      {ja ? '期限 ' : 'Expires '}
                      {date(d.expires)}
                    </span>
                    {!d.current && (
                      <button className={action} onClick={() => void run('device', { id: d.id })}>
                        {ja ? 'ログアウト' : 'Sign out'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </section>
            <section className={card}>
              <h3 className="font-semibold">{ja ? '読み取り専用 API' : 'Read-only API'}</h3>
              <code className="block text-sm">GET /api/monitor/summary</code>
              <p className={sub}>Authorization: Bearer &lt;key&gt;</p>
              {data.usage?.map((k) => (
                <div key={k.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-muted p-3 text-sm">
                  <div className="min-w-0 flex-1 break-words">
                    <strong>{k.label}</strong> · {k.scope}
                    <p className={sub}>
                      {k.calls} {ja ? '回 · 最終利用' : 'requests · Last used'} {k.last ? date(k.last) : '—'}
                    </p>
                  </div>
                  <button
                    className={action}
                    onClick={async () => {
                      if (await askConfirm(k.label + (ja ? ' を無効にしますか？' : ' — revoke?')))
                        void run('key', { id: k.id, value: false });
                    }}
                  >
                    {ja ? '無効化' : 'Revoke'}
                  </button>
                </div>
              ))}
              <form
                className="grid gap-3 sm:grid-cols-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run('key', { value: true, ...Object.fromEntries(new FormData(e.currentTarget)) });
                }}
              >
                <input
                  required
                  name="label"
                  maxLength={40}
                  aria-label={ja ? 'キー名' : 'Key name'}
                  placeholder={ja ? 'キー名（最大10件）' : 'Key name (up to 10)'}
                  className={field}
                />
                <select className={field} name="scope" aria-label={ja ? '権限' : 'Scope'}>
                  <option value="availability">{ja ? '稼働状態のみ' : 'Availability'}</option>
                  <option value="summary">{ja ? '稼働状態と応答時間' : 'Summary with latency'}</option>
                </select>
                <button className="quiet-action">{ja ? '読み取りキーを発行' : 'Issue read-only key'}</button>
              </form>
            </section>
            <MonitorPersonal data={data} run={run} />
            {account}
          </>
        )}
      </div>
    </div>
  );
}
