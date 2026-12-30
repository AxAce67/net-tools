'use client';
import { useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { methods, quota, apiUrl, type Method } from '@/lib/publicApi';
import { Card, CopyButton, pill } from './ui';
import Picker from './Picker';
export default function Developers() {
  const ja = useLocale() === 'ja';
  const [method, select] = useState<Method>('dns'),
    [q, set] = useState<string>('aki.sh'),
    [asn, origin] = useState(''),
    [result, show] = useState(''),
    [busy, wait] = useState(false),
    [lang, choose] = useState('curl');
  const path = apiUrl(method, q, asn),
    url = 'https://net.aki.sh' + path.replaceAll("'", '%27');
  const code =
    lang === 'curl'
      ? "curl -sS '" + url + "'"
      : lang === 'Python'
        ? 'import requests\nprint(requests.get("' + url + '", timeout=30).json())'
        : 'const response = await fetch("' + url + '");\nconsole.log(await response.json());';
  return (
    <div className="mx-auto max-w-3xl space-y-4 [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-semibold">{ja ? '開発者向け' : 'Developers'}</h1>
      <p>
        {ja ? 'API キー不要。診断結果を JSON で取得できます。' : 'JSON diagnostics without an API key.'}{' '}
        <a href="/api/v1/openapi.json">OpenAPI 3.1 ↗</a>
      </p>
      <Card title="API Playground">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            show('');
            try {
              const r = await fetch(path, { signal: AbortSignal.timeout(30000) });
              show(
                'HTTP ' +
                  r.status +
                  ' · ' +
                  (ja ? '残り ' : 'Remaining ') +
                  r.headers.get('X-RateLimit-Remaining') +
                  '\n' +
                  JSON.stringify(await r.json(), null, 2),
              );
            } catch {
              show(ja ? '通信に失敗しました。再実行してください。' : 'Request failed. Try again.');
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset disabled={busy} className="flex min-w-0 flex-wrap gap-2">
            <Picker
              label="API"
              value={method}
              items={Object.keys(methods).map((value) => ({ value, label: 'GET /' + value }))}
              onChange={(v) => {
                if (busy) return;
                const m = v as Method;
                select(m);
                set(methods[m][1]);
                origin('');
                show('');
              }}
            />
            {method !== 'ip' && (
              <input
                required
                aria-label="q"
                className="min-w-32 flex-1 rounded-xl border bg-background px-3 py-2"
                placeholder={methods[method][0]}
                value={q}
                onChange={(e) => {
                  set(e.target.value);
                  show('');
                }}
              />
            )}
            {method === 'rpki' && (
              <input
                aria-label="ASN"
                placeholder="ASN"
                className="w-24 rounded-xl border bg-background px-2"
                value={asn}
                onChange={(e) => {
                  origin(e.target.value);
                  show('');
                }}
              />
            )}
            <button className={pill(true)}>{busy ? '…' : ja ? '実行' : 'Run'}</button>
          </fieldset>
          <div className="flex flex-wrap items-center gap-1">
            {['curl', 'JavaScript', 'Python'].map((v) => (
              <button type="button" className={pill(v === lang)} key={v} onClick={() => choose(v)}>
                {v}
              </button>
            ))}
          </div>
          <pre className="rounded-2xl bg-background p-4 text-sm whitespace-pre-wrap">{code}</pre>
          <CopyButton text={code} labels={{ copy: ja ? 'コピー' : 'Copy', copied: ja ? 'コピー済み' : 'Copied' }} />
          {result && (
            <pre tabIndex={0} className="max-h-96 overflow-auto rounded-xl bg-background p-3 text-xs">
              {result}
            </pre>
          )}
        </form>
      </Card>
      <Card title={ja ? 'API リファレンス' : 'API reference'}>
        {Object.entries(methods).map(([k, [title, ex]]) => (
          <div key={k} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
            <code>/api/v1/{k}</code>
            <span>
              {title} {ex && ' · q=' + ex}
            </span>
          </div>
        ))}
        <p className="my-3 text-sm">
          {ja
            ? 'RPKI でプレフィックスを指定する場合は asn も指定してください。成功時は ok と data、失敗時は ok と error を返します。'
            : 'Supply asn for RPKI prefixes. Responses contain ok and either data or error.'}
        </p>
        <p className="text-sm">
          {quota}
          {ja
            ? ' 回 / 分（IP・プロセス単位）。DNSSEC は 12 回 / 分。既存の診断上限も適用。残数は X-RateLimit-Remaining。400 は入力を確認、429 は 1 分待って再実行してください。'
            : ' calls/min per IP per process. DNSSEC 12/min. Underlying limits also apply. Check X-RateLimit-Remaining. For 400 check parameters, for 429 wait a minute.'}
        </p>
      </Card>
      <Card title="CLI">
        <pre className="text-sm whitespace-pre-wrap">{'curl https://net.aki.sh/help\ncurl https://net.aki.sh/dns/aki.sh'}</pre>
      </Card>
      <p className="text-sm text-muted-foreground">
        {ja ? '変更履歴 · v1.0　9 種類の照会と OpenAPI を公開' : 'Changelog · v1.0　Nine endpoints and OpenAPI'}
      </p>
    </div>
  );
}
