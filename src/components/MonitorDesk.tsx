'use client';
import MonitorTeam, { Incoming } from './MonitorTeam';
import { useEffect, useState, type ReactNode } from 'react';
import {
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
import { StatusBadge, DailyHistory } from './MonitorStatus';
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

export function CheckFields({ checks: c, set }: { checks: Checks; set: (c: Checks) => void }) {
  const ja = useLocale() === 'ja';
  const modes = ['https', 'http', 'ping', 'tcp', 'heartbeat'];
  const web = c.mode === 'http' || c.mode === 'https';
  const regional = c.mode === 'ping' || (c.mode === 'https' && c.path === '/' && !c.keyword && !c.json);
  return (
    <div className="my-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm font-medium">
        {ja ? '監視方法' : 'Method'}
        <Picker
          label={ja ? '監視方法' : 'Method'}
          items={modes.map((value) => ({ value, label: value.toUpperCase() }))}
          value={c.mode}
          onChange={(mode) =>
            set({ mode: mode as Checks['mode'], path: '/', port: 443, keyword: '', json: '', expected: '', threshold: 0 })
          }
        />
      </div>
      <p className={sub}>
        {c.mode === 'heartbeat'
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
      {c.mode === 'tcp' && (
        <Picker
          label="Port"
          value={String(c.port)}
          items={[80, 443, 465, 587, 853, 993].map((p) => ({ value: String(p), label: 'TCP ' + p }))}
          onChange={(port) => set({ ...c, port: Number(port) })}
        />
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
      {c.mode !== 'heartbeat' && (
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
    <section className={card}>
      <h3 className="font-semibold">{ja ? '応答時間 · 直近の測定' : 'Recent response times'}</h3>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <time>{new Date(samples[index].at).toLocaleString(ja ? 'ja' : 'en')}</time>
        <button className={action} disabled={matched < 0} onClick={() => selectSample('')}>
          {ja ? '最新の測定' : 'Latest'}
        </button>
      </div>
      {regions.map((region, i) => {
        const series = samples.map((s) => ({ at: s.at, ms: region ? s.regions?.find((r) => r.region === region)?.ms : s.ms }));

        return (
          <div key={region}>
            <p className={sub}>
              {region ? (ja ? ['大阪', 'フェニックス', 'シンガポール'] : ['Osaka', 'Phoenix', 'Singapore'])[i] : 'Worker'} ·{' '}
              {series[index]?.ms ?? '—'} ms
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
    </section>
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

const sections = ['monitors', 'incidents', 'status', 'maintenance', 'reports', 'notifications', 'team', 'account'];
export default function Desk({
  data,
  now,
  run,
  open,
  add,
  account,
  workspace,
}: {
  data: Dashboard;
  now: number;
  run: Command;
  open: (id: string, tab: string) => void;
  add: () => void;
  account: ReactNode;
  workspace: (s: string) => void;
}) {
  const ja = useLocale() === 'ja';
  const [page, setPage] = useState(0),
    [query, search] = useState(''),
    [filter, select] = useState(0);
  useEffect(() => {
    const sync = () => {
      const i = sections.indexOf(location.hash.slice(1).split('/')[0]);
      setPage(Math.max(0, i));
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  function navigate(i: number) {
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
    ? ['モニター', '障害対応', 'ステータスページ', 'メンテナンス', 'レポート', '通知先', 'チーム', 'アカウント']
    : ['Monitors', 'Incidents', 'Status pages', 'Maintenance', 'Reports', 'Channels', 'Team', 'Account'];
  const icons = [Activity, TriangleAlert, Monitor, CalendarClock, ChartColumn, Bell, Users, UserRound];
  const pageId = owner || [0, 1, 4].includes(page) ? page : 0;
  const incidents = data.targets
    .flatMap((t) => (t.incidents || []).map((i) => ({ t, i })))
    .sort((a, b) => Number(!!a.i.ended) - Number(!!b.i.ended) || Date.parse(b.i.started) - Date.parse(a.i.started));
  const active = incidents.filter((x) => !x.i.ended);
  const state = (t: Target) => displayState(t, now);
  const group = (t: Target) => (t.paused ? 2 : ['up', 'pending'].includes(state(t)) ? 0 : 1);
  const list = data.targets
    .filter(
      (t) =>
        (!filter || group(t) === filter) &&
        [checkName(t), t.checks?.mode || 'https', t.label, t.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => Number(group(b) === 1) - Number(group(a) === 1));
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
    <div className="grid items-start gap-4 lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-8">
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
              items={names.flatMap((n, i) =>
                owner || [0, 1, 4].includes(i)
                  ? [{ value: String(i), label: n + (i === 1 && active.length ? ' · ' + active.length : '') }]
                  : [],
              )}
            />
          </div>
          {refresh}
          {pageId === 0 && !!data.targets.length && create}
        </div>
        <nav aria-label={ja ? '監視と運用' : 'Operations'} className="hidden gap-1 lg:flex lg:flex-col">
          {names.map((n, j) => {
            const Icon = icons[j];
            return (
              (owner || [0, 1, 4].includes(j)) && (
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
      </div>
      <div className="min-w-0 space-y-3">
        <div className="max-lg:sr-only max-lg:mb-0 flex items-center gap-2">
          <h1 className="mr-auto text-2xl font-semibold tracking-tight">{names[pageId]}</h1>
          <div className="hidden lg:flex lg:gap-2">
            {refresh}
            {pageId === 0 && !!data.targets.length && create}
          </div>
        </div>
        {owner && <Incoming data={data} run={run} />}
        {pageId === 0 && (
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
            {!!active.length && (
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
            {data.targets.length ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {(ja ? ['すべて', '要確認', '停止中'] : ['All', 'Review', 'Paused']).map((n, i) => (
                    <button key={i} className={pill(i === filter, true)} onClick={() => select(i)} aria-pressed={i === filter}>
                      {n} {data.targets.filter((t) => !i || group(t) === i).length}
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
                  <div className="hidden grid-cols-[2fr_1.1fr_2fr_1fr_1.1fr] gap-3 px-4 py-3 text-xs text-muted-foreground md:grid">
                    {(ja
                      ? ['監視対象', '状態', '過去30日', '稼働率', '応答時間']
                      : ['Monitor', 'Status', '30 days', 'Uptime', 'Latency']
                    ).map((n) => (
                      <span key={n}>{n}</span>
                    ))}
                  </div>
                  {list.map((t) => {
                    const s = summary(t, now);
                    return (
                      <button
                        key={t.id}
                        onClick={() => open(t.id, 'summary')}
                        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-3 py-4 text-left text-sm hover:bg-accent md:grid-cols-[2fr_1.1fr_2fr_1fr_1.1fr] md:px-4"
                      >
                        <span>
                          <strong>{t.label || checkName(t)}</strong>
                          <span className={'block ' + sub}>
                            {t.label && checkName(t) + ' · '}
                            {t.checks?.mode?.toUpperCase() || 'HTTPS'} {t.tags}
                          </span>
                        </span>
                        <span className="max-md:text-right">
                          <StatusBadge site={t} now={now} />
                          {t.latest?.ms != null && (
                            <span className="mt-1 block text-right text-xs tabular-nums text-muted-foreground md:hidden">
                              {t.latest.ms} ms
                            </span>
                          )}
                        </span>
                        <span className="flex gap-[2px]" aria-hidden>
                          {s.days.map((d) => (
                            <span
                              key={d.date}
                              title={d.date + ' · ' + d.good + '/' + d.total}
                              className={
                                'h-5 min-w-0 flex-1 rounded-sm ' +
                                (!d.total ? 'bg-border' : d.total === d.good ? 'bg-good' : d.good ? 'bg-warn' : 'bg-bad')
                              }
                            />
                          ))}
                        </span>
                        <span className="tabular-nums max-md:text-right">{s.rate}</span>
                        <span className="hidden items-center justify-between tabular-nums md:flex">
                          {t.latest?.ms != null ? t.latest.ms + ' ms' : '—'}
                          <ChevronRight className="size-4" />
                        </span>
                      </button>
                    );
                  })}
                  {!list.length && (
                    <div className="p-5 text-center text-sm">
                      <p>{ja ? '条件に合う監視対象はありません' : 'No matches'}</p>
                      <button
                        className={action}
                        onClick={() => {
                          select(0);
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
                  <time className={sub}>{date(i.started)}</time>
                </div>
                <button className="text-left font-semibold text-primary hover:underline" onClick={() => open(t.id, 'summary')}>
                  {t.label && <span className="block text-foreground">{t.label}</span>}
                  {checkName(t)} · {t.checks?.mode?.toUpperCase() || 'HTTPS'} →
                </button>
                <p className="text-sm">{i.reason}</p>
                {i.ack ? (
                  <p>
                    {date(i.ack)} · {i.assignee} · {ja ? '対応開始' : 'Acknowledged'}
                  </p>
                ) : (
                  !i.ended &&
                  data.role !== 'viewer' && (
                    <button className="primary-action" onClick={() => void run('ack', { id: i.id })}>
                      {ja ? '対応を開始' : 'Acknowledge'}
                    </button>
                  )
                )}
                {owner && !i.ended && !t.paused && (t.notify || t.channels.length > 0) && (
                  <button
                    className={action + ' ml-3'}
                    onClick={() => {
                      if (
                        confirm(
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
                {i.ended && (
                  <p className="text-good">
                    {date(i.ended)} · {ja ? '復旧' : 'Recovered'}
                  </p>
                )}
                {i.notes.map((n) => (
                  <div key={n.at} className="rounded-xl bg-muted p-3">
                    <p className={sub}>
                      {date(n.at)} · {n.author} · {n.shared ? (ja ? '公開用' : 'Public') : ja ? '内部用' : 'Internal'}
                    </p>
                    <p className="whitespace-pre-wrap">{n.body}</p>
                    {owner && n.shared && (
                      <button className={action} onClick={() => void run('withdraw', { id: i.id, at: n.at })}>
                        {ja ? '掲載を取り下げる' : 'Withdraw update'}
                      </button>
                    )}
                  </div>
                ))}
                {data.role !== 'viewer' && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = e.currentTarget,
                        d = new FormData(f),
                        shared = d.has('shared');
                      if (shared && !confirm((ja ? '公開しますか？' : 'Publish?') + '\n' + d.get('body'))) return;
                      if (await run('note', { id: i.id, body: d.get('body'), shared })) f.reset();
                    }}
                  >
                    <textarea
                      name="body"
                      aria-label={ja ? '対応メモ' : 'Incident note'}
                      required
                      maxLength={800}
                      className={field + ' py-3 text-base'}
                      placeholder={ja ? '対応メモ・原因・復旧報告' : 'Update, cause or resolution'}
                    />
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
                    start: new Date(String(d.get('start'))).toISOString(),
                    end: new Date(String(d.get('end'))).toISOString(),
                  })
                )
                  f.reset();
              }}
            >
              <MonitorName target={t} />
              {t.muted_from && t.muted_until && Date.parse(t.muted_until) > now && (
                <p>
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
              </section>
            );
          })}
        {pageId === 6 && <MonitorTeam data={data} run={run} />}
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
                    onClick={() => {
                      if (confirm(ja ? 'パスキーを削除しますか？' : 'Remove passkey?')) void run('forget', { id: k.id });
                    }}
                  >
                    {ja ? '削除' : 'Remove'}
                  </button>
                </p>
              ))}
              {!!data.keys?.length && (
                <button
                  className="quiet-action"
                  onClick={() => {
                    if (
                      confirm(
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
              <button
                className="quiet-action"
                onClick={() => {
                  if (!data.apiKey || confirm(ja ? '以前のキーを無効にしますか？' : 'Invalidate existing key?'))
                    void run('key', { value: true });
                }}
              >
                {ja ? '読み取りキーを発行' : 'Issue read-only key'}
              </button>{' '}
              {data.apiKey && (
                <button className={action} onClick={() => void run('key', { value: false })}>
                  {ja ? '無効化' : 'Revoke'}
                </button>
              )}
            </section>
            {account}
          </>
        )}
      </div>
    </div>
  );
}
