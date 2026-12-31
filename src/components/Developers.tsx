'use client';
import PageTabs from './PageTabs';
import { useState } from 'react';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { methods, quota, apiUrl, type Method } from '@/lib/publicApi';
import { docs } from '@/lib/apiDocs';
import { Card, PageHeader } from './ui';
import { CodeSample } from './CodeSample';
import Picker from './Picker';
import { ChevronRight, BookOpen, Terminal, Play, Clock, History, FileJson } from 'lucide-react';
const keys = Object.keys(methods) as Method[];
function Playground({ endpoint }: { endpoint?: Method }) {
  const ja = useLocale() === 'ja';
  const [method, choose] = useState<Method>(endpoint ?? 'dns');
  const [q, set] = useState<string>(methods[method][1]),
    [asn, origin] = useState('');
  const [result, show] = useState<{ status: string; body?: unknown } | null>(null),
    [busy, wait] = useState(false),
    [lang, language] = useState('curl');
  const path = apiUrl(method, q, asn),
    url = 'https://net.aki.sh' + path;
  const code =
    lang === 'curl'
      ? "curl -sS '" + url + "'"
      : lang === 'Go'
        ? `package main
import (
 "io"
 "log"
 "net/http"
 "os"
 "time"
)
func main() {
 client := http.Client{Timeout: 30 * time.Second}
 res, err := client.Get("${url}")
 if err != nil { log.Fatal(err) }
 defer res.Body.Close()
 io.Copy(os.Stdout, res.Body)
}`
        : lang === 'Python'
          ? 'import requests\nresponse = requests.get("' + url + '", timeout=30)\nprint(response.json())'
          : 'const response = await fetch("' + url + '");\nconsole.log(await response.json());';
  const prefix = method === 'rpki' && q.includes('/');
  const field = 'h-11 min-w-0 rounded-xl border border-input bg-background px-3 text-base';
  return (
    <section id="playground">
      <h2 className="section-heading">{ja ? 'API を試す' : 'API Playground'}</h2>
      <div className="rounded-3xl bg-card p-4 sm:p-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            wait(true);
            show(null);
            try {
              const r = await fetch(path, { signal: AbortSignal.timeout(30000) });
              const remaining = r.headers.get('X-RateLimit-Remaining');
              show({
                status: 'HTTP ' + r.status + (remaining === null ? '' : (ja ? ' · 残り ' : ' · Remaining ') + remaining),
                body: await r.json(),
              });
            } catch {
              show({ status: ja ? '通信に失敗しました。再実行してください。' : 'Request failed. Try again.' });
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset disabled={busy} className="flex min-w-0 flex-wrap items-center gap-2">
            {endpoint ? (
              <code className="flex h-11 items-center gap-2 text-sm">
                <span className="font-semibold text-good">GET</span>/api/v1/{method}
              </code>
            ) : (
              <Picker
                label="API"
                value={method}
                items={keys.map((value) => ({ value, label: 'GET /' + value }))}
                onChange={(v) => {
                  if (busy) return;
                  const m = v as Method;
                  choose(m);
                  set(methods[m][1]);
                  origin('');
                  show(null);
                }}
              />
            )}
            {method !== 'ip' && (
              <input
                className={field + ' min-w-32 flex-1' + (prefix || endpoint ? ' max-sm:basis-full' : '')}
                required
                value={q}
                aria-label={'q · ' + docs[method][ja ? 4 : 5]}
                placeholder={docs[method][ja ? 4 : 5]}
                onChange={(e) => {
                  set(e.target.value);
                  if (!e.target.value.includes('/')) origin('');
                  show(null);
                }}
                spellCheck={false}
                autoCapitalize="off"
              />
            )}
            {prefix && (
              <input
                className={field + ' w-28 shrink-0 max-sm:w-full'}
                value={asn}
                placeholder="ASN"
                required
                aria-label="ASN"
                onChange={(e) => {
                  origin(e.target.value);
                  show(null);
                }}
              />
            )}
            <button className={'primary-action ml-auto' + (method === 'ip' ? '' : ' max-sm:w-full')} disabled={busy}>
              <Play className="size-4" />
              {busy ? (ja ? '実行中' : 'Running') : ja ? '実行' : 'Run'}
            </button>
          </fieldset>
        </form>
        {method === 'rpki' && (
          <p className="mt-2 text-sm text-muted-foreground">
            {ja ? 'CIDR を入力すると起点 AS の入力欄が表示されます。' : 'Enter a CIDR to specify the origin AS.'}
          </p>
        )}
        <PageTabs
          className="my-3"
          label={ja ? 'コード例' : 'Examples'}
          items={['curl', 'JavaScript', 'Python', 'Go'].map((id) => ({ id, name: id }))}
          value={lang}
          onChange={language}
        />
        <CodeSample title={ja ? 'リクエスト' : 'Request'} code={code} />
        <div aria-live="polite">
          {result && (
            <div className="mt-3">
              {result.body === undefined ? (
                <p className="text-bad">{result.status}</p>
              ) : (
                <CodeSample title={result.status} code={JSON.stringify(result.body, null, 2)} json={result.body} />
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
export default function Developers({ method }: { method?: Method }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const root = '/' + locale + '/developers';
  const reference = ja ? 'API リファレンス' : 'API reference';
  const intro = ja ? 'はじめに' : 'Introduction';
  const limits = ja ? '利用制限とエラー' : 'Limits and errors';
  const history = ja ? '変更履歴' : 'Changelog';
  const title = ja ? '開発者向け' : 'Developers';
  const link =
    'flex min-h-10 items-center gap-3 rounded-2xl px-3 text-sm text-foreground hover:bg-accent hover:no-underline aria-[current=page]:bg-secondary aria-[current=page]:font-medium aria-[current=page]:text-secondary-foreground';
  const destinations = [
    { id: 'cli', name: 'CLI', icon: Terminal },
    { id: 'limits', name: limits, icon: Clock },
    { id: 'changelog', name: history, icon: History },
  ];
  const [term,filter]=useState('')
  const shown=keys.filter(k=>('/api/v1/'+k+' '+docs[k].join(' ')).toLowerCase().includes(term.normalize('NFKC').trim().toLowerCase()))
  const info = method ? docs[method] : null;
  return (
    <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
      <nav
        aria-label={title}
        className="sticky top-20 -ml-3 max-h-[calc(100dvh-6rem)] self-start overflow-y-auto pb-3 [scrollbar-width:thin] max-lg:hidden"
      >
        <Link className={link} href={root} aria-current={!method ? 'page' : undefined}>
          <BookOpen className="size-4" />
          {intro}
        </Link>
        <Link className={link} href="#playground">
          <Play className="size-4" />
          {ja ? 'API を試す' : 'API Playground'}
        </Link>
        <p className="mt-4 mb-1 px-3 text-[13px] font-medium text-muted-foreground">{reference}</p>
        {keys.map((k) => (
          <Link key={k} href={root + '/' + k} aria-current={k === method ? 'page' : undefined} className={link}>
            <span className="text-[11px] font-semibold text-good">GET</span>
            {docs[k][ja ? 0 : 1]}
          </Link>
        ))}
        <div className="mt-3">
          {destinations.map(({ id, name, icon: Icon }) => (
            <Link className={link} key={id} href={root + '#' + id}>
              <Icon className="size-4" />
              {name}
            </Link>
          ))}
        </div>
      </nav>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {method && (
          <Link className="mb-2 inline-block text-sm" href={root}>
            {title} / {reference}
          </Link>
        )}
        <PageHeader
          title={info ? info[ja ? 0 : 1] + ' API' : title}
          lead={
            info
              ? info[ja ? 2 : 3]
              : ja
                ? 'API キー不要。診断結果は JSON で返ります。'
                : 'JSON responses. No API key required.'
          }
        />
        <details className="group mb-4 rounded-2xl bg-card px-3 py-2.5 text-sm lg:hidden">
          <summary className="cursor-pointer list-none px-1 font-medium flex items-center justify-between [&::-webkit-details-marker]:hidden">
            {ja ? 'API 一覧と目次' : 'API index'}
            <ChevronRight className="size-4 rotate-90 text-muted-foreground group-open:rotate-270" />
          </summary>
          <div
            onClick={(e) => {
              if ((e.target as Element).closest('a')) e.currentTarget.closest('details')?.removeAttribute('open');
            }}
            className="mt-2 grid grid-cols-2"
          >
            <Link className={link} href={root}>
              {intro}
            </Link>
            <Link className={link} href="#playground">
              Playground
            </Link>
            {keys.map((k) => (
              <Link key={k} href={root + '/' + k} className={link} aria-current={method === k ? 'page' : undefined}>
                {docs[k][ja ? 0 : 1]}
              </Link>
            ))}
            {destinations.map((x) => (
              <Link className={link} key={x.id} href={root + '#' + x.id}>
                {x.name}
              </Link>
            ))}
          </div>
        </details>
        {method && info && (
          <div className="mb-5 rounded-3xl bg-card p-5 sm:p-6">
            <h2 className="mb-2 font-semibold">{ja ? 'パラメーター' : 'Parameters'}</h2>
            {method === 'ip' ? (
              <p>{ja ? 'パラメーターは不要です。' : 'No parameters required.'}</p>
            ) : (
              <p>
                <code className="mr-2 font-semibold text-primary">q</code>
                {info[ja ? 4 : 5]} <span className="text-sm text-muted-foreground">({ja ? '必須' : 'required'})</span> ·{' '}
                <code>{methods[method][1]}</code>
              </p>
            )}
            {method === 'rpki' && (
              <p className="mt-2">
                <code className="mr-2 font-semibold text-primary">asn</code>
                {ja ? 'CIDR のときのみ必須。例 13335' : 'Required only with a CIDR, e.g. 13335'}
              </p>
            )}
          </div>
        )}
        <Playground key={method ?? 'index'} endpoint={method} />
        {!method && (
          <section className="mt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <h2 className="text-lg font-semibold">{reference}</h2>
              <a className="inline-flex items-center gap-2 text-sm" href="/api/v1/openapi.json">
                <FileJson className="size-4" />
                OpenAPI 3.1
              </a>
            </div>
            <div className="rounded-3xl bg-card p-2">
              <label className="m-2 flex items-center gap-3 rounded-full bg-background px-4 text-sm focus-within:ring-2 focus-within:ring-primary">
                <input className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm" type="search" autoCapitalize="off" autoComplete="off" value={term} onChange={e=>filter(e.target.value)} aria-label={reference} placeholder={ja?'パス・機能で検索':'Filter by path or feature'}/>
                <span role="status" className="tabular-nums text-muted-foreground">{shown.length} / {keys.length}</span>
              </label>
              {!shown.length&&<p className="p-4 text-sm text-muted-foreground">{ja?'一致する API がありません。':'No matching endpoints.'}</p>}
              {shown.map((k) => (
                <Link
                  key={k}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 rounded-2xl px-3 py-3 text-sm hover:bg-accent hover:no-underline sm:grid-cols-[10rem_1fr_auto] sm:px-4"
                  href={root + '/' + k}
                >
                  <code className="text-foreground">/api/v1/{k}</code>
                  <span className="mt-1 text-muted-foreground sm:mt-0">{docs[k][ja ? 2 : 3]}</span>
                  <ChevronRight className="col-start-2 row-start-1 row-end-3 size-4 sm:col-start-3 sm:row-end-2" />
                </Link>
              ))}
            </div>
          </section>
        )}
        {info && (
          <Card title={ja ? 'レスポンス例' : 'Example response'}>
            <CodeSample
              title={ja ? 'HTTP 200 · 抜粋' : 'HTTP 200 · excerpt'}
              code={JSON.stringify({ ok: true, data: info[6] }, null, 2)}
            />
          </Card>
        )}
        {!method && (
          <section id="cli" className="mt-6">
            <Card title="CLI">
              <p className="mb-3 text-sm">
                {ja ? 'ターミナルからテキスト形式で結果を確認できます。' : 'Get plain text results in your terminal.'}
              </p>
              <a href="/net-tools.mjs" download className="text-sm font-semibold text-primary">
                ↓ net-tools.mjs · Node.js 20+
              </a>
              <CodeSample
                title="Node.js"
                code={'node net-tools.mjs dns aki.sh\nnode net-tools.mjs observations\nnode net-tools.mjs summary  # NET_MONITOR_KEY'}
              />
              <CodeSample title="curl" code={'curl https://net.aki.sh/help\ncurl https://net.aki.sh/dns/aki.sh'} />
            </Card>
          </section>
        )}
        <section id="limits" className="mt-6">
          <Card title={limits}>
            <p className="text-sm">
              {ja
                ? 'IP ごとに 1 プロセスあたり毎分 ' + quota + ' 回まで。DNSSEC は毎分 12 回までです。各診断の上限も適用されます。'
                : 'Up to ' +
                  quota +
                  ' calls per minute per IP per process. DNSSEC allows 12 per minute. Underlying limits also apply.'}
            </p>
            <p className="my-3 text-sm">
              {ja ? '共通枠の残り回数は ' : 'Read the remaining shared quota from '}
              <code>X-RateLimit-Remaining</code>
              {ja
                ? ' で確認できます。エラー時は ok が false になり、error に理由が入ります。'
                : '. Errors return ok=false and a reason in error.'}
            </p>
            {['400', '404', '422', '429', '500'].map((k, i) => (
              <p className="flex gap-4 py-1 text-sm" key={k}>
                <code>{k}</code>
                {
                  (ja
                    ? [
                        '入力値と必須項目を確認してください。',
                        '対象または API が見つかりません。',
                        '名前解決や接続などの診断に失敗しました。',
                        '上限に達しました。1 分待って再試行してください。',
                        'サーバーエラーです。時間をおいて再試行してください。',
                      ]
                    : [
                        'Check input and required parameters.',
                        'Target or API not found.',
                        'DNS, connection or other diagnostic failure.',
                        'Limit reached. Wait one minute before retrying.',
                        'Server error. Try again later.',
                      ])[i]
                }
              </p>
            ))}
          </Card>
        </section>
        {!method && (
          <section id="changelog" className="mt-6">
            <h2 className="section-heading">{history}</h2>
            <p className="px-1 text-sm text-muted-foreground">
              {ja ? 'v1.0　9 種類の照会と OpenAPI を公開' : 'v1.0 · Nine endpoints and OpenAPI'}
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
