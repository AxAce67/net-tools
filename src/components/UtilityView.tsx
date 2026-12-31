'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import LabView from './LabView';
import { LABS, type Lab } from './lookup/tools';
import CertificateDates from './CertificateDates';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { aggregate, range, overlap, ipv6Forms, international, macPrefix, inspectUrl, harRows } from '@/lib/utilities';
import type { DnsData } from '@/lib/server/dnsCheck';
import type { Insights } from '@/lib/server/insights';
import type { Utility } from './lookup/tools';
import { SaveResult } from './lookup/SavedResults';
import { ResultActions } from './ResultActions';
import SearchBox from './SearchBox';
import { Card, Row, CopyButton, Footnote, Hero, More, Waiting, ErrorBox, pill } from './ui';

const samples = {
  aggregate: '192.0.2.0/25\n192.0.2.128/25',
  range: '192.0.2.5 - 192.0.2.17',
  overlap: '2001:db8::/32\n2001:db8:1::/48',
  ipv6format: '2001:db8::1',
  mac: '00:1B:63:00:00:01',
  idn: '例え.テスト',
  url: 'https://example.org/docs?q=%E6%97%A5%E6%9C%AC&lang=ja',
};
type Local = keyof typeof samples;
function calculate(tool: Local, value: string, ja: boolean, vendors: Record<string, string> | null) {
  switch (tool) {
    case 'aggregate':
      return aggregate(value);
    case 'range':
      return range(value);
    case 'overlap': {
      const r = overlap(value);
      return r ? [r.relation, r.network, r.count + ' IP'] : [ja ? '重複なし' : 'No overlap'];
    }
    case 'ipv6format':
      return ipv6Forms(value);
    case 'idn':
      return international(value);
    case 'url':
      return inspectUrl(value).map((row) => row.join('  ·  '));
    case 'mac': {
      const { prefix, group, local } = macPrefix(value);
      return [
        prefix,
        group
          ? ja
            ? 'グループアドレス'
            : 'Group address'
          : local
            ? ja
              ? 'ローカル管理アドレス（メーカー判定不可）'
              : 'Locally administered address'
            : (vendors?.[prefix] ?? (ja ? '登録なし' : 'No assignment')),
      ];
    }
  }
}
const field = 'w-full rounded-2xl border border-input bg-background px-4 py-3 font-mono text-base';
function Calculator({ tool, initial }: { tool: Local; initial: string }) {
  const ja = useLocale() === 'ja';
  const [input, set] = useState(initial);
  const [vendors, load] = useState<Record<string, string> | null>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (tool === 'mac')
      void fetch('/oui.json')
        .then((r) => r.json())
        .then(load)
        .catch(() => fail(true));
  }, [tool]);
  const example = samples[tool];
  const label = {
    aggregate: ja ? 'CIDR または IP（1 行に 1 件、最大 2,048 件）' : 'CIDRs or IPs (one per line, up to 2,048)',
    overlap: ja ? 'CIDR A と B（1 行ずつ）' : 'CIDRs A and B (one per line)',
    range: ja ? '開始 IP – 終了 IP または CIDR' : 'First IP – last IP or CIDR',
    mac: 'MAC / OUI',
    ipv6format: 'IPv6',
    idn: 'Unicode / Punycode',
    url: 'URL',
  }[tool];
  let rows: string[] = [];
  const text = input.trim();
  try {
    if (text) rows = calculate(tool, text, ja, vendors);
  } catch {
    rows = [];
  }
  return (
    <>
      <Card>
        <label className="block text-sm font-medium">
          {label}
          <textarea
            className={field + ' mt-2 resize-y'}
            rows={tool === 'aggregate' ? 5 : 2}
            maxLength={100000}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder={example}
            value={input}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap justify-between gap-2 pt-2">
          <button className={pill(false, true)} onClick={() => set(example)}>
            {ja ? '入力例を使う' : 'Try example'}
          </button>
          <button className="px-3 text-sm text-primary" onClick={() => set('')}>
            {ja ? 'クリア' : 'Clear'}
          </button>
        </div>
      </Card>
      {tool === 'mac' && !vendors ? (
        failed ? (
          <ErrorBox message={ja ? '登録データを取得できませんでした。' : 'Could not load registry.'} />
        ) : (
          <Waiting label={ja ? '読み込み中' : 'Loading'} />
        )
      ) : (
        text &&
        (rows.length ? (
          <Card
            title={ja ? '結果' : 'Result'}
            aside={
              <CopyButton
                text={() => rows.join('\n')}
                labels={{ copy: ja ? 'コピー' : 'Copy', copied: ja ? 'コピーしました' : 'Copied' }}
              />
            }
          >
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all py-2 text-sm leading-7" dir="ltr">
              {rows.join('\n')}
            </pre>
          </Card>
        ) : (
          <ErrorBox message={ja ? '入力形式と範囲を確認してください。' : 'Check the format and range.'} />
        ))
      )}
      <Footnote>
        {ja ? '入力内容はこのブラウザ内で処理します。' : 'Input stays in this browser.'}{' '}
        {tool === 'mac' && <a href="https://standards-oui.ieee.org/oui/oui.csv">IEEE MA-L (24 bit)</a>}
      </Footnote>
    </>
  );
}

type Requests = ReturnType<typeof harRows>;
function Har() {
  const ja = useLocale() === 'ja';
  const [rows, set] = useState<Requests | null>(null);
  const [error, fail] = useState(false);
  const [filter, search] = useState('');
  const [limit, show] = useState(50);
  const [timeline, order] = useState(false);
  const seq = useRef(0);
  async function read(file: File) {
    const id = ++seq.current;
    set(null);
    fail(false);
    show(50);
    order(false);
    search('');
    try {
      if (file.size > 20 * 1024 * 1024) throw Error();
      const data = harRows(await file.text());
      if (id === seq.current) set(data.sort((a, b) => b.ms - a.ms));
    } catch {
      if (id === seq.current) fail(true);
    }
  }
  const list = rows?.filter((r) => (r.method + ' ' + r.status + ' ' + r.path).toLowerCase().includes(filter.toLowerCase()));
  if (timeline) list?.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const start = timeline ? (list?.[0]?.at ?? 0) : 0;
  const duration = list?.reduce((end, r) => Math.max(end, (timeline ? (r.at ?? start) - start : 0) + r.ms), 1) ?? 1;
  return (
    <>
      <Card>
        <label className="block text-sm">
          HAR · 20 MiB / 50,000 {ja ? '件まで' : 'requests max'}
          <input
            type="file"
            accept=".har,.json"
            className="peer sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void read(file);
              e.target.value = '';
            }}
          />
          <span className="mt-2 flex min-h-11 w-fit cursor-pointer items-center rounded-full bg-secondary px-4 font-medium text-secondary-foreground peer-focus-visible:ring-2">
            {ja ? 'HAR ファイルを選択' : 'Choose HAR file'}
          </span>
        </label>
        <Footnote>
          {ja
            ? '外部に送信しません。ヘッダー、本文、クエリは表示しません。'
            : 'Processed locally. Headers, bodies and query strings are omitted.'}
        </Footnote>
      </Card>
      {error && <ErrorBox message={ja ? 'HAR の形式または容量を確認してください。' : 'Check the HAR format and size.'} />}
      {rows && list && (
        <Card
          title={rows.length + (ja ? ' 件 · HTTP エラー ' : ' requests · HTTP errors ') + rows.filter((r) => r.status >= 400).length}
          aside={
            <button className="text-sm text-primary" onClick={() => set(null)}>
              {ja ? '閉じる' : 'Close'}
            </button>
          }
        >
          <input
            type="search"
            className={field}
            placeholder="URL / HTTP"
            aria-label="URL / HTTP"
            value={filter}
            onChange={(e) => {
              search(e.target.value);
              show(50);
            }}
          />
          <p className="py-2 text-sm text-muted-foreground">
            {list.length} ·{' '}
            <button className={pill(!timeline, true)} aria-pressed={!timeline} onClick={() => order(false)}>
              {ja ? '遅い順' : 'Slowest'}
            </button>{' '}
            <button
              className={pill(timeline, true)}
              disabled={!rows.some((r) => r.at != null)}
              aria-pressed={timeline}
              onClick={() => order(true)}
            >
              {ja ? '開始順' : 'Timeline'}
            </button>
          </p>
          {list.slice(0, limit).map((r, i) => (
            <div key={i} className="py-2 text-sm">
              <div className="flex justify-between">
                <b className={r.status >= 400 ? 'text-warn' : ''}>
                  {r.method} {r.status}
                </b>
                {timeline && r.at != null ? '+' + (r.at - start) + ' ms · ' : ''}
                {r.ms} ms
              </div>
              <div className="break-all text-muted-foreground">{r.path}</div>
              <div
                className="mt-1 h-1 rounded-full bg-primary"
                style={{
                  marginLeft: timeline ? (100 * ((r.at ?? start) - start)) / duration + '%' : 0,
                  width: timeline && r.at == null ? 0 : (100 * r.ms) / duration + '%',
                }}
              />
              {r.phases?.length ? <p className="mt-1 text-xs text-muted-foreground">{r.phases.join(' · ')}</p> : null}
            </div>
          ))}
          {limit < list.length && (
            <button className={pill(false, true)} onClick={() => show(limit + 50)}>
              {ja ? 'さらに表示' : 'Show more'}
            </button>
          )}
        </Card>
      )}
    </>
  );
}

type Delegation = Extract<DnsData, { kind: 'domain' }>['delegation'];
type Report = Delegation | { results: Insights['dns'] };
function DnsUtility({ tool, q }: { tool: 'delegation' | 'resolvers'; q: string }) {
  const locale = useLocale(),
    ja = locale === 'ja',
    router = useRouter(),
    path = usePathname();
  const [input, set] = useState(q);
  const [attempt, retry] = useState(0);
  const [result, update] = useState<{ data: Report; receivedAt: string; elapsedMs: number } | 'failed' | null>(null);
  const api = (tool === 'resolvers' ? '/api/insights?kind=dns&' : '/api/dns?') + new URLSearchParams({ q });
  const same = !!q && input.trim() === q;
  useEffect(() => {
    if (!q) return;
    const ctl = new AbortController();
    const start = performance.now();
    void fetch(api, { signal: ctl.signal, cache: 'no-store' })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok || !(tool === 'resolvers' ? Array.isArray(body) : body.delegation)) throw Error();
        if (ctl.signal.aborted) return;
        update({
          data: tool === 'resolvers' ? { results: body } : body.delegation,
          receivedAt: new Date().toISOString(),
          elapsedMs: Math.round(performance.now() - start),
        });
      })
      .catch(() => {
        if (!ctl.signal.aborted) update('failed');
      });
    return () => ctl.abort();
  }, [api, q, tool, attempt]);
  function submit(value: string) {
    if (!value) return;
    if (value === q) {
      update(null);
      retry((v) => v + 1);
    } else router.push(path + '?q=' + encodeURIComponent(value));
  }
  return (
    <>
      <SearchBox
        id="domain"
        value={input}
        onChange={set}
        onSubmit={() => submit(input.trim())}
        placeholder="example.org"
        busy={same && !result}
        submit={same && result && result !== 'failed' ? (ja ? '再取得' : 'Refresh') : ja ? '調べる' : 'Check'}
        clear={ja ? 'クリア' : 'Clear'}
      />
      {!q ? (
        <button className="tool-action my-1 text-primary" onClick={() => submit('aki.sh')}>
          aki.sh
        </button>
      ) : !result ? (
        <Waiting label={ja ? '照会中' : 'Checking'} />
      ) : result === 'failed' ? (
        <div className="mt-4">
          <ErrorBox
            message={ja ? '照会できません。ドメインを確認してください。' : 'Could not complete the lookup. Check the domain.'}
          />
        </div>
      ) : (
        <>
          <div className="my-1 flex flex-wrap items-center">
            <SaveResult compact tool={tool} query={q} data={result.data} />
            <ResultActions
              api={api}
              command={`curl 'https://net.aki.sh${api}'`}
              receivedAt={result.receivedAt}
              elapsedMs={result.elapsedMs}
              json={() => JSON.stringify({ query: q, ...result }, null, 2)}
            />
          </div>
          {'steps' in result.data ? <DelegationView data={result.data} /> : <ResolverView rows={result.data.results} />}
          <Link className="tool-action mt-2 text-primary" href={'/' + locale + '/lookup/dns?q=' + encodeURIComponent(q)}>
            {ja ? 'DNS レコードを開く' : 'View DNS records'} →
          </Link>
        </>
      )}
    </>
  );
}
function DelegationView({ data }: { data: Delegation }) {
  const ja = useLocale() === 'ja';
  const levels = data.steps.filter((s) => s.parent);
  const mismatch = levels.some((s) => s.agrees === false);
  const complete = levels.length > 0 && !data.truncated && levels.every((s) => s.agrees);
  return (
    <>
      <Hero
        note={data.steps.map((step) => (step.name === '.' ? (ja ? 'ルート' : 'Root') : step.name)).join(' → ')}
        tone={mismatch ? 'warn' : complete ? 'good' : 'neutral'}
      >
        {mismatch
          ? ja
            ? '委任先に差があります'
            : 'Delegation differs'
          : complete
            ? ja
              ? 'すべて一致'
              : 'All levels match'
            : ja
              ? '未確認の階層があります'
              : 'Verification incomplete'}
      </Hero>
      {data.steps.map((step, index) => {
        const root = step.name === '.';
        const verdict =
          step.agrees === null ? (ja ? '未確認' : 'Unverified') : step.agrees ? (ja ? '一致' : 'Match') : ja ? '不一致' : 'Mismatch';
        const matched = step.agrees === true;
        return (
          <More
            key={step.name}
            label={root ? (ja ? 'ルート (.)' : 'Root (.)') : step.name}
            aside={
              root ? (
                step.servers.length ? (
                  `NS · ${step.servers.length}`
                ) : (
                  step.status
                )
              ) : (
                <span className={matched ? 'text-good' : step.agrees === false ? 'text-warn' : undefined}>{verdict}</span>
              )
            }
            open={index === data.steps.length - 1 || (!root && !matched) || (root && !step.servers.length)}
          >
            {step.parent && (
              <Row label={ja ? '委任元' : 'Parent'}>
                {step.server ?? (step.parent === '.' ? (ja ? 'ルート (.)' : 'Root (.)') : step.parent)}
              </Row>
            )}
            {step.parent && !matched && (
              <Row label={ja ? '親からの委任先' : 'Parent referral'}>
                {step.delegated?.length
                  ? step.delegated.map((name) => <div key={name}>{name}</div>)
                  : ja
                    ? '取得できませんでした'
                    : 'Unavailable'}
              </Row>
            )}
            <Row label={matched ? (ja ? '委任先・NS レコード' : 'Referral and NS records') : 'NS · ' + step.status}>
              {step.servers.length
                ? step.servers.map((name) => <div key={name}>{name}</div>)
                : step.status === 'NOERROR'
                  ? ja
                    ? 'NS レコードなし'
                    : 'No NS records'
                  : '—'}
            </Row>
          </More>
        );
      })}
      <Footnote>
        {ja
          ? '親の代表 1 台から得た委任先と、リゾルバー経由の NS を比較しています。'
          : 'Compares one parent server’s referral with resolver NS records.'}{' '}
        {data.truncated && (ja ? '下位のラベルを省略しています。' : 'Deeper labels omitted.')}
      </Footnote>
    </>
  );
}
function ResolverView({ rows }: { rows: Insights['dns'] }) {
  const ja = useLocale() === 'ja';
  const answers = new Set(rows.flatMap((r) => (r.last ? [r.last.status + ' ' + r.last.addresses.slice().sort().join(',')] : [])));
  const sorted = [...rows].sort((a, b) => (a.median ?? Infinity) - (b.median ?? Infinity));
  const max = Math.max(1, ...rows.map((r) => r.median ?? 0));
  return (
    <>
      <div>
        <Card title={ja ? '応答時間の中央値' : 'Median response time'}>
          <p className="text-sm text-muted-foreground">
            {ja ? '応答パターン（状態と A レコード）' : 'Distinct status and A sets'} · {answers.size} /{' '}
            {rows.filter((r) => r.last).length} {ja ? '応答' : 'responses'}
          </p>
          {sorted.map((r) => (
            <div className="py-3" key={r.resolver}>
              <div className="flex justify-between">
                <b>{r.resolver}</b>
                {r.median === null ? '—' : r.median + ' ms'}
              </div>
              <div className="my-2 h-2 rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: (100 * (r.median ?? 0)) / max + '%' }} />
              </div>
              <div className="break-all text-sm">
                {r.last ? (
                  <>
                    {r.last.status} · AD={Number(r.last.ad)}
                    <div className="flex flex-wrap gap-x-3 font-mono">
                      {r.last.addresses.map((ip, i) => (
                        <span key={i}>
                          {ip} <small>TTL {r.last?.ttls?.[i] ?? '—'} s</small>
                        </span>
                      ))}
                    </div>
                  </>
                ) : ja ? (
                  '応答なし'
                ) : (
                  'Unavailable'
                )}
              </div>
              {r.samples.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {r.samples.length}/3 · {r.samples.join(' / ')} ms
                </p>
              )}
            </div>
          ))}
        </Card>
      </div>
      <Footnote>
        {ja
          ? '最大 3 回の中央値。DoT は毎回 TLS 接続を含み、DoH は接続を再利用します。結果は最大 30 秒間再利用します。'
          : 'Median of up to 3 samples. DoT includes each TLS handshake, DoH can reuse connections. Cached for 30 seconds.'}
      </Footnote>
    </>
  );
}
export default function UtilityView({ tool }: { tool: Utility }) {
  const q = useSearchParams().get('q') ?? '';
  if ((LABS as readonly string[]).includes(tool)) return <LabView key={tool} tool={tool as Lab} />;
  if (tool === 'expiry') return <CertificateDates key={q} initial={q} />;
  if (tool === 'har') return <Har />;
  if (tool === 'resolvers' || tool === 'delegation') return <DnsUtility key={q} tool={tool} q={q} />;
  return <Calculator key={q} tool={tool as Local} initial={q} />;
}
