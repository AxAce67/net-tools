'use client';
import { useRef, useState } from 'react';
import { ChevronDown, EllipsisVertical, X } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import { type Dashboard, type Target, checkName, summary } from '@/lib/monitor';
import { downloadConfig, readConfig, validateDefinition, definition } from '@/lib/monitorOps';
import { askConfirm } from './askConfirm';
import { StatusBadge } from './MonitorStatus';
import { Spark } from './MonitorInsights';
import Picker from './Picker';

type Command = (action: string, params?: Record<string, unknown>) => Promise<boolean>;
type Props = { data: Dashboard; run: Command };
const field = 'h-11 min-w-0 w-full rounded-xl border border-input px-3 text-base bg-background';
const card = 'space-y-3 rounded-3xl bg-card p-4 sm:p-6';
const hint = 'text-sm text-muted-foreground leading-6';
function Actions({ t, run, open }: { t: Target; run: Command; open: (tab: string) => void }) {
  const ja = useLocale() === 'ja',
    ref = useRef<HTMLDialogElement>(null);
  const name = t.label || checkName(t);
  return (
    <>
      <button
        className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent"
        aria-label={(ja ? '操作 ' : 'Actions ') + name}
        onClick={() => ref.current?.showModal()}
      >
        <EllipsisVertical className="size-5" />
      </button>
      <dialog
        ref={ref}
        aria-label={name}
        className="mx-auto mt-auto w-full max-w-full rounded-t-3xl bg-card p-5 text-foreground shadow-xl backdrop:bg-black/50 sm:my-auto sm:max-w-sm sm:rounded-3xl"
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close();
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <strong className="break-all">{name}</strong>
          <button className="quiet-action" aria-label={ja ? '閉じる' : 'Close'} onClick={() => ref.current?.close()}>
            <X className="size-4" />
          </button>
        </div>
        {['summary', 'events', 'settings', 'recheck', 'pause'].map((key, i) => (
          <button
            key={key}
            className="block w-full rounded-xl p-3 text-left hover:bg-muted disabled:opacity-50"
            disabled={key === 'recheck' && t.paused}
            onClick={() => {
              ref.current?.close();
              if (i < 3) open(key);
              else void run(key, { id: t.id, value: !t.paused });
            }}
          >
            {
              (ja
                ? [
                    '概要を見る',
                    '履歴を見る',
                    '設定を編集',
                    ['heartbeat', 'browser'].includes(t.checks?.mode || '') ? '受信を再確認' : '今すぐ再測定',
                    t.paused ? '監視を再開' : '監視を停止',
                  ]
                : ['Overview', 'History', 'Settings', 'Check now', t.paused ? 'Resume' : 'Pause'])[i]
            }
          </button>
        ))}
      </dialog>
    </>
  );
}
export function Rows({
  filterControl,
  list,
  run,
  open,
  now,
  owner,
}: {
  filterControl: React.ReactNode;
  list: Target[];
  run: Command;
  open: (id: string, tab: string) => void;
  now: number;
  owner: boolean;
}) {
  const ja = useLocale() === 'ja';
  const [sort, order] = useState('0'),
    [editing, edit] = useState(false),
    [selected, pick] = useState<string[]>([]),
    [op, operation] = useState('pause'),
    [group, rename] = useState('');
  const ids = list.filter((t) => selected.includes(t.id)).map((t) => t.id);
  const groups = [...new Set(list.map((t) => t.group_name || ''))];
  const uptime = (t: Target) => {
    const s = summary(t, now);
    return s.total ? s.good / s.total : 2;
  };
  async function apply() {
    if (
      !ids.length ||
      !(await askConfirm(
        ja
          ? ids.length + '件の' + { pause: '監視を停止', resume: '監視を再開', group: 'グループを変更' }[op] + 'しますか？'
          : op + ' · ' + ids.length + ' monitors?',
      ))
    )
      return;
    if (await run('bulk', { ids, operation: op, group })) {
      edit(false);
      pick([]);
    }
  }
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 px-1 py-2">
        {filterControl}
        <Picker
          label={ja ? '並び順' : 'Sort'}
          value={sort}
          onChange={order}
          items={(ja
            ? ['要確認を優先', '名前順', '稼働率が低い順', '応答が遅い順']
            : ['Needs attention', 'Name', 'Lowest uptime', 'Slowest response']
          ).map((label, i) => ({ label, value: String(i) }))}
        />
        {owner && (
          <button
            className="quiet-action ml-auto"
            onClick={() => {
              edit(!editing);
              pick([]);
            }}
          >
            {editing ? (ja ? 'キャンセル' : 'Cancel') : ja ? '一括操作' : 'Bulk actions'}
          </button>
        )}
      </div>
      {editing && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-muted p-3 text-sm">
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={ids.length > 0 && ids.length === list.length}
              onChange={(e) => pick(e.target.checked ? list.map((t) => t.id) : [])}
            />
            {ja ? '表示中すべて' : 'All visible'} ({ids.length})
          </label>
          <Picker
            label={ja ? '操作' : 'Action'}
            value={op}
            onChange={operation}
            items={['pause', 'resume', 'group'].map((value, i) => ({
              value,
              label: (ja ? ['停止', '再開', 'グループ変更'] : ['Pause', 'Resume', 'Move to group'])[i],
            }))}
          />
          {op === 'group' && (
            <input
              aria-label={ja ? 'グループ' : 'Group'}
              className={field + ' sm:max-w-44'}
              placeholder={ja ? '空欄で解除' : 'Blank to clear'}
              value={group}
              onChange={(e) => rename(e.target.value)}
              maxLength={40}
            />
          )}
          <button className="primary-action" disabled={!ids.length} onClick={() => void apply()}>
            {ja ? '適用' : 'Apply'}
          </button>
        </div>
      )}
      {groups.map((g) => {
        const rows = list
          .filter((t) => (t.group_name || '') === g)
          .sort((a, b) =>
            sort === '1'
              ? (a.label || a.host).localeCompare(b.label || b.host)
              : sort === '2'
                ? uptime(a) - uptime(b)
                : sort === '3'
                  ? (b.latest?.ms ?? -1) - (a.latest?.ms ?? -1)
                  : 0,
          );
        return (
          <details key={g} open className="group">
            <summary
              className={
                'flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-muted ' +
                (!g && groups.length === 1 ? 'hidden' : '')
              }
            >
              <ChevronDown className="size-4 shrink-0 -rotate-90 group-open:rotate-0" />
              <span className="break-all">{g || (ja ? '未分類' : 'Ungrouped')}</span>
              <span className={hint}>{rows.length}</span>
            </summary>
            <div
              aria-hidden
              className={
                'hidden md:grid grid-cols-[minmax(0,2fr)_1.2fr_1.6fr_1fr_1fr] px-3 py-2 text-xs text-muted-foreground gap-2 ' +
                (editing ? 'ml-11' : owner ? 'mr-11' : '')
              }
            >
              {(ja
                ? ['監視対象', '状態', '過去30日', '稼働率', '応答時間']
                : ['Monitor', 'Status', '30 days', 'Uptime', 'Latency']
              ).map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            {rows.map((t) => {
              const s = summary(t, now);
              return (
                <div key={t.id} className="flex items-center rounded-2xl hover:bg-accent">
                  {editing && (
                    <label className="grid size-11 shrink-0 place-items-center">
                      <input
                        type="checkbox"
                        aria-label={t.label || checkName(t)}
                        className="size-4"
                        checked={ids.includes(t.id)}
                        onChange={(e) => pick(e.target.checked ? [...ids, t.id] : ids.filter((x) => x !== t.id))}
                      />
                    </label>
                  )}
                  <button
                    onClick={() => open(t.id, 'summary')}
                    className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2 py-4 text-left text-sm sm:px-3 md:grid-cols-[minmax(0,2fr)_1.2fr_1.6fr_1fr_1fr]"
                  >
                    <span className="min-w-0 break-words">
                      <strong>{t.label || checkName(t)}</strong>
                      <span className="mt-1 block break-all text-xs text-muted-foreground">
                        {t.label && checkName(t) + ' · '}
                        {t.checks?.mode?.toUpperCase() || 'HTTPS'} {t.tags}
                      </span>
                    </span>
                    <span className="max-md:text-right">
                      <StatusBadge site={t} now={now} />
                    </span>
                    <span className="flex min-w-0 gap-[2px]" aria-label={ja ? '過去30日の稼働状況' : '30 day history'}>
                      {s.days.map((d) => (
                        <span
                          key={d.date}
                          title={d.date + ' · ' + d.good + '/' + d.total}
                          className={
                            'h-4 min-w-0 flex-1 rounded-sm ' +
                            (!d.total ? 'bg-border' : d.total === d.good ? 'bg-good' : d.good ? 'bg-warn' : 'bg-bad')
                          }
                        />
                      ))}
                    </span>
                    <span className="tabular-nums max-md:text-right">{s.rate}</span>
                    <span className="min-w-0 tabular-nums max-md:col-span-2 max-md:flex max-md:items-center max-md:justify-between">
                      <span className="max-md:order-last">{t.latest?.ms != null ? t.latest.ms + ' ms' : '—'}</span>
                      <Spark t={t} />
                    </span>
                  </button>
                  {owner && !editing && <Actions t={t} run={run} open={(tab) => open(t.id, tab)} />}
                </div>
              );
            })}
          </details>
        );
      })}
    </>
  );
}
export function Transfer({ data, run }: Props) {
  const ja = useLocale() === 'ja';
  const [error, fail] = useState(''),
    [preview, set] = useState<ReturnType<typeof definition>[]>([]);
  function download(csv: boolean) {
    const url = URL.createObjectURL(new Blob([downloadConfig(data.targets, csv)], { type: csv ? 'text/csv' : 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'monitors.' + (csv ? 'csv' : 'json');
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <details className={card}>
      <summary className="cursor-pointer font-medium">
        {ja ? '監視設定のインポート・エクスポート' : 'Import and export monitors'}
      </summary>
      <p className={hint}>
        {ja
          ? '通知先、依存関係、履歴、キーは含みません。パスや照合条件を含むため、ファイルは安全に保管してください。'
          : 'Includes paths and assertions. Store securely. Destinations, dependencies, history and keys are omitted.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {['JSON', 'CSV'].map((kind, i) => (
          <button className="quiet-action" key={kind} onClick={() => download(!!i)}>
            ↓ {kind}
          </button>
        ))}
      </div>
      <label className="grid gap-2 text-sm">
        {ja ? '設定ファイルを選択' : 'Choose configuration'}
        <input
          className="min-w-0 max-w-full"
          type="file"
          accept=".json,.csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.currentTarget.value = '';
            set([]);
            fail('');
            if (!file) return;
            try {
              if (file.size > 60000) throw Error();
              const rows = readConfig(await file.text());
              if (!Array.isArray(rows) || !rows.length || rows.length + data.targets.length > 25 || !rows.every(validateDefinition))
                throw Error();
              set(rows.map((r) => definition(r as Target)));
            } catch {
              fail(
                ja
                  ? '形式、上限25件、ファイルサイズ（60 KB）を確認してください。'
                  : 'Check the format, 25-monitor limit and 60 KB size limit.',
              );
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
      {!!preview.length && (
        <>
          <ul className={hint}>
            {preview.map((r, i) => (
              <li key={i}>
                {r.host} · {r.checks.mode} · {r.minutes} min
              </li>
            ))}
          </ul>
          <button
            className="primary-action"
            onClick={async () => {
              if (await run('import', { rows: preview })) set([]);
            }}
          >
            {ja ? '停止状態で追加' : 'Import paused'} ({preview.length})
          </button>
        </>
      )}
    </details>
  );
}
export function Operations({ data, run }: Props) {
  const locale = useLocale(),
    ja = locale === 'ja',
    operators = data.members?.filter((m) => m.role === 'operator') || [];
  const date = (s: string) => new Date(s).toLocaleString(locale);
  return (
    <>
      <section className={card}>
        <h2 className="font-semibold">{ja ? 'オンコール当番' : 'On-call shifts'}</h2>
        <p className={hint}>
          {ja
            ? '最初のメールは所有者に、当番中の再通知メールは運用担当者に届きます。自動再通知は「通知先」で設定します。時刻は端末の現地時間です。'
            : 'Initial email goes to the owner. Reminders go to the active operator. Configure automatic reminders in Channels. Times are local.'}
        </p>
        {data.shifts?.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              {s.member}
              <br />
              {date(s.starts)} – {date(s.ends)}
            </span>
            <button
              className="quiet-action"
              onClick={async () => {
                if (await askConfirm(ja ? '当番を解除しますか？' : 'Remove shift?')) void run('unshift', { id: s.id });
              }}
            >
              {ja ? '解除' : 'Remove'}
            </button>
          </div>
        ))}
        {operators.length ? (
          <form
            className="grid gap-3 text-sm sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                f = new FormData(form);
              if (
                await run('shift', {
                  member: f.get('member'),
                  starts: new Date(String(f.get('starts'))).toISOString(),
                  ends: new Date(String(f.get('ends'))).toISOString(),
                })
              )
                form.reset();
            }}
          >
            <label className="grid min-w-0 gap-2 sm:col-span-2">
              {ja ? '運用担当者' : 'Operator'}
              <select name="member" className={field}>
                {operators.map((m) => (
                  <option key={m.email}>{m.email}</option>
                ))}
              </select>
            </label>
            {['starts', 'ends'].map((k, i) => (
              <label key={k} className="grid min-w-0 gap-2">
                {(ja ? ['開始', '終了'] : ['Starts', 'Ends'])[i]}
                <input type="datetime-local" className={field} name={k} required />
              </label>
            ))}
            <button className="quiet-action">{ja ? '当番を追加' : 'Add shift'}</button>
          </form>
        ) : (
          <p className={hint}>{ja ? '運用担当者が参加すると当番を登録できます。' : 'Add an operator to schedule shifts.'}</p>
        )}
      </section>
      <details className={card}>
        <summary className="cursor-pointer font-semibold">{ja ? '監視設定の変更履歴' : 'Monitor audit log'}</summary>
        <p className={hint}>{ja ? '90日以内の直近100件' : 'Latest 100 changes in 90 days'}</p>
        {data.audit?.map((log, i) => (
          <div key={i} className="break-words rounded-xl bg-muted p-3 text-sm">
            <strong>{log.subject}</strong> · {log.action}
            <p className={hint}>
              {log.actor} · {date(log.at)}
            </p>
          </div>
        ))}
      </details>
    </>
  );
}
