'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { calendar, day, domainLimit, domainName, expiryStatus, readDates, type CertificateDate } from '@/lib/expiry';
import { fetchTool } from './lookup/tools';
import { Badge, Footnote, Surface, pill } from './ui';
import SearchBox from './SearchBox';

const key = 'net-tools.expiry.v1';
const action = 'min-h-10 text-sm font-medium text-primary disabled:text-muted-foreground';
export default function CertificateDates({ initial }: { initial: string }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [input, setInput] = useState(initial);
  const [items, setItems] = useState<CertificateDate[]>([]);
  const [now, tick] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [blocked, block] = useState(false);
  const live = useRef(false);
  const storageError = ja ? 'ブラウザの保存設定と空き容量を確認してください。' : 'Check browser storage settings and free space.';
  useEffect(() => {
    live.current = true;
    function load() {
      try {
        setItems(readDates(localStorage.getItem(key)));
        block(false);
      } catch {
        block(true);
      }
    }
    load();
    tick(Date.now());
    const timer = setInterval(() => tick(Date.now()), 60000);
    window.addEventListener('storage', load);
    return () => {
      live.current = false;
      clearInterval(timer);
      window.removeEventListener('storage', load);
    };
  }, []);
  function write(update: (rows: CertificateDate[]) => CertificateDate[]) {
    try {
      const rows = update(readDates(localStorage.getItem(key)));
      if (rows.length > domainLimit) {
        setError(ja ? '登録は 20 件までです。' : 'Limit of 20 domains reached.');
        return false;
      }
      if (rows.length) localStorage.setItem(key, JSON.stringify(rows));
      else localStorage.removeItem(key);
      setItems(readDates(localStorage.getItem(key)));
      tick(Date.now());
      return true;
    } catch {
      block(true);
      return false;
    }
  }
  async function check(hosts: string[], add = false) {
    if (busy || blocked) return;
    setError('');
    const failures: string[] = [];
    for (const host of hosts) {
      if (!live.current) break;
      setBusy(host);
      const reply = await fetchTool('ssl', host);
      if (!live.current) return;
      const leaf = reply.ok ? reply.data.chain?.[0] : null;
      const checked = Date.now();
      if (!reply.ok || !leaf || !Number.isFinite(Date.parse(leaf.validTo))) {
        failures.push(host);
        if (!add) write((rows) => rows.map((row) => (row.host === host ? { ...row, failed: checked } : row)));
        continue;
      }
      const record = {
        host,
        checked,
        issuer: leaf.authority || leaf.issuer,
        expires: Date.parse(leaf.validTo),
        problem: !reply.data.authorized || reply.data.revoked === true,
      };
      const saved = write((rows) => {
        if (!add && !rows.some((r) => r.host === host)) return rows;
        return [...rows.filter((r) => r.host !== host), record];
      });
      if (!saved) break;
      if (add) setInput('');
    }
    if (failures.length) setError((ja ? '取得できませんでした · ' : 'Could not check · ') + failures.join(', '));
    setBusy('');
  }
  function submit() {
    const host = domainName(input);
    if (!host) return setError(ja ? 'ドメイン名のみ入力してください。' : 'Enter a domain name only.');
    if (items.some((r) => r.host === host))
      return setError(ja ? '登録済みです。下の一覧から再確認できます。' : 'Already added. Use Recheck below.');
    if (items.length >= domainLimit) return setError(ja ? '登録は 20 件までです。' : 'Limit of 20 domains reached.');
    void check([host], true);
  }
  const date = (at: number) => new Date(at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const urgent = items.filter((r) => r.expires - now <= 30 * day).length;
  return (
    <>
      <SearchBox
        id="expiry-domain"
        value={input}
        onChange={setInput}
        onSubmit={submit}
        placeholder="example.org"
        submit={ja ? '登録' : 'Add'}
        clear={ja ? 'クリア' : 'Clear'}
        busy={!!busy || blocked}
      />
      <Footnote>
        {ja
          ? '自分で管理する公開ドメインをこのブラウザに最大 20 件保存します。登録・再確認時に HTTPS の証明書を取得します。自動監視や通知は行いません。'
          : 'Save up to 20 public domains you manage in this browser. Certificates are fetched only when adding or rechecking. No background checks or notifications.'}
      </Footnote>
      {(blocked || error) && (
        <p role="alert" className="break-all py-2 text-sm text-bad">
          {blocked ? storageError : error}
        </p>
      )}
      {busy && (
        <p role="status" className="break-all py-2 text-sm">
          {ja ? '確認中' : 'Checking'} · {busy}
        </p>
      )}
      {!!items.length && (
        <>
          <div className="my-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-medium">
              {ja ? '期限切れ・30 日以内' : 'Expired or due in 30 days'} · {urgent}/{items.length}
            </h2>
            <button className={pill(false)} disabled={!!busy} onClick={() => void check(items.map((r) => r.host))}>
              {ja ? 'すべて再確認' : 'Recheck all'}
            </button>
          </div>
          <ul className="space-y-3">
            {items.map((row) => {
              const status = expiryStatus(row.expires, now);
              const days = Math.ceil((row.expires - now) / day);
              const label =
                status === 'expired'
                  ? ja
                    ? '期限切れ'
                    : 'Expired'
                  : row.expires - now < day
                    ? ja
                      ? '24 時間未満'
                      : 'Under 24h'
                    : ja
                      ? '残り ' + days + ' 日'
                      : days + ' days left';
              return (
                <li key={row.host}>
                  <Surface className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link className="break-all font-medium" href={'/' + locale + '/lookup/ssl?q=' + encodeURIComponent(row.host)}>
                        {row.host}
                      </Link>
                      <Badge tone={status === 'later' ? 'neutral' : status === 'soon' ? 'warn' : 'bad'}>{label}</Badge>
                    </div>
                    <p className="my-2 text-sm">
                      {ja ? '有効期限' : 'Expires'} · {date(row.expires)}
                    </p>
                    <p className="break-words text-xs text-muted-foreground">
                      {row.issuer} · {ja ? '確認' : 'Checked'} {date(row.checked)}
                    </p>
                    {row.problem && (
                      <p className="mt-2 text-sm text-bad">
                        {ja ? '前回の証明書検証で問題が見つかりました。' : 'Certificate validation issue at last check.'}
                      </p>
                    )}
                    {row.failed && (
                      <p className="mt-2 text-sm text-warn">
                        {date(row.failed)} ·{' '}
                        {ja ? '再確認に失敗したため前回の期限を表示しています。' : 'Recheck failed. Showing the previous expiration.'}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-x-5">
                      <button className={action} disabled={!!busy} onClick={() => void check([row.host])}>
                        {ja ? '再確認' : 'Recheck'}
                      </button>
                      {days > 0 && (
                        <a
                          download={row.host + '.ics'}
                          className="inline-flex min-h-10 items-center text-sm"
                          href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendar(row))}
                        >
                          {ja ? 'カレンダーに追加' : 'Calendar'} (.ics)
                        </a>
                      )}
                      <button
                        className={action + ' ml-auto'}
                        disabled={!!busy}
                        onClick={() => {
                          if (confirm(row.host + (ja ? ' を一覧から削除しますか？' : ' — remove from list?'))) {
                            setError('');
                            write((rows) => rows.filter((r) => r.host !== row.host));
                          }
                        }}
                      >
                        {ja ? '削除' : 'Remove'}
                      </button>
                    </div>
                  </Surface>
                </li>
              );
            })}
          </ul>
          <Footnote>
            {ja
              ? '再確認には最大 1 分前の結果を使う場合があります。カレンダーは期限の 7 日前にリマインダーを設定したファイルです。更新後は再登録してください。'
              : 'Rechecks may reuse results for one minute. Calendar files include a seven-day reminder. Import again after renewal.'}
          </Footnote>
        </>
      )}
    </>
  );
}
