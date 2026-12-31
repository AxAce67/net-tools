'use client';

import { SaveResult } from './lookup/SavedResults';
import { Suspense, useState, useEffect } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import Link from 'next/link';
import type { Chain } from '@/lib/server/dnssec';
import type { OriginReport } from '@/lib/server/bgp';
import { useLocale } from '@/i18n/useLocale';
import { Hero, Footnote, More, Table, Loading, ErrorBox } from './ui';
import SearchBox from './SearchBox';
import { ResultActions } from './ResultActions';

type Kind = 'dnssec' | 'rpki';
export default function TrustLookup({ kind }: { kind: Kind }) {
  return (
    <Suspense>
      <Form kind={kind} />
    </Suspense>
  );
}

function Form({ kind }: { kind: Kind }) {
  const params = useSearchParams();
  const q = params.get('q') ?? '',
    asn = kind === 'rpki' ? (params.get('asn') ?? '') : '';
  return <Query key={JSON.stringify([q, asn])} kind={kind} q={q} asn={asn} />;
}
function Query({ kind, q, asn }: { kind: Kind; q: string; asn: string }) {
  const ja = useLocale() === 'ja',
    dns = kind === 'dnssec';
  const router = useRouter(),
    path = usePathname();
  const [input, setInput] = useState(q);
  const [origin, setOrigin] = useState(asn);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Chain | OriginReport | { error: string } | null>(null);
  const [timing, setTiming] = useState<{receivedAt:string;elapsedMs:number}>();
  const api = '/api/' + kind + '?' + new URLSearchParams({ q, ...(asn ? { asn } : {}) });
  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const start = performance.now();
    fetch(api, { signal: controller.signal, cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (controller.signal.aborted) return;
        setTiming({receivedAt:new Date().toISOString(),elapsedMs:Math.round(performance.now()-start)});
        setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ error: 'failed' });
      });
    return () => controller.abort();
  }, [api, q, attempt]);
  const cidr = !dns && input.includes('/');
  const same = !!q && input.trim() === q && (cidr ? origin.trim() : '') === asn;
  function submit() {
    const value = input.trim(),
      source = cidr ? origin.trim() : '';
    if (!value) return;
    if (value === q && source === asn) {
      setResult(null);
      setAttempt((n) => n + 1);
    } else router.push(path + '?' + new URLSearchParams({ q: value, ...(source ? { asn: source } : {}) }));
  }
  return (
    <>
      <SearchBox
        id="target"
        value={input}
        onChange={setInput}
        onSubmit={submit}
        busy={same && !result}
        submit={same && result && !('error' in result) ? (ja ? '再取得' : 'Refresh') : ja ? '調べる' : 'Check'}
        clear={ja ? '消去' : 'Clear'}
        placeholder={dns ? 'example.org' : ja ? 'IP アドレスまたは CIDR' : 'IP address or CIDR'}
      />
      {cidr && (
        <label className="mt-3 block px-1 text-sm">
          {ja ? '広告元の AS 番号' : 'Origin AS'}
          <input
            className="ml-3 h-11 w-32 rounded-xl border border-input bg-card px-3 text-base"
            value={origin}
            placeholder="AS13335"
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            onChange={(e) => setOrigin(e.target.value)}
          />
        </label>
      )}
      {(!q || (result && "error" in result)) && <div className="my-1 flex flex-wrap gap-x-1">
        {(dns ? ['cloudflare.com', 'example.org'] : ['1.1.1.1', '1.1.1.0/24']).map((example) => (
          <Link
            className="tool-action text-primary"
            key={example}
            href={path + '?' + new URLSearchParams({ q: example, ...(example.includes('/') ? { asn: 'AS13335' } : {}) })}
          >
            {example}
            {example.includes('/') ? ' · AS13335' : ''}
          </Link>
        ))}
      </div>}
      {q &&
        (!result ? (
          <Loading label={ja ? '照会中' : 'Checking'} />
        ) : 'error' in result ? (
          <ErrorBox
            message={
              result.error === 'invalid'
                ? dns
                  ? ja
                    ? '8 ラベル以内のドメインを入力してください。'
                    : 'Enter a domain with up to 8 labels.'
                  : ja
                    ? 'IP、またはネットワークの先頭アドレスを使った CIDR と AS 番号が必要です。'
                    : 'Enter an IP, or a network-aligned CIDR and origin AS.'
                : ja
                  ? '照会できませんでした。時間をおいて再度お試しください。'
                  : 'Lookup unavailable. Try again later.'
            }
          />
        ) : (
          <>
            <div className="my-1 flex flex-wrap items-center">
              <SaveResult compact tool={kind} query={q} parameters={asn?{asn}:{}} data={result}/>
              {timing && <ResultActions {...timing} command={`curl 'https://net.aki.sh${api}'`} api={api} json={() => JSON.stringify(result, null, 2)} />}
            </div>
            {result.kind === 'dnssec' ? <Dns data={result} /> : <Rpki data={result} />}
          </>
        ))}
    </>
  );
}

function Dns({ data }: { data: Chain }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const labels = {
    validated: ja ? '検証済みの応答です' : 'Authenticated response',
    missing: ja ? '名前が存在しません' : 'Name does not exist',
    suspect: ja ? 'DNSSEC 検証エラーの可能性' : 'Possible DNSSEC failure',
    unverified: ja ? '検証済みの応答ではありません' : 'Response not authenticated',
    unknown: ja ? '判定できません' : 'Indeterminate',
  };
  return (
    <>
      <Hero
        tone={data.status === 'validated' ? 'good' : data.status === 'suspect' ? 'bad' : 'neutral'}
        note={data.domain + ' · A · ' + (data.rcode ?? '—')}
      >
        {labels[data.status]}
      </Hero>
      <Footnote>
        {ja
          ? 'Google Public DNS の検証結果（AD）です。各段を開くと、親に登録された DS とゾーンの公開鍵 DNSKEY を確認できます。'
          : 'Based on Google Public DNS authentication (AD). Expand a zone for its parent’s DS records and its DNSKEY public keys.'}
      </Footnote>
      {data.status === 'suspect' && (
        <Footnote>
          {ja
            ? '検証を有効にすると SERVFAIL、無効にすると応答がありました。DS と DNSKEY の更新状況を確認してください。'
            : 'The resolver returned SERVFAIL only with validation enabled. Check recent DS and DNSKEY changes.'}
        </Footnote>
      )}
      {data.status === 'unverified' && (
        <Footnote>{ja ? '署名がない場合も未検証になります。' : 'Unsigned zones also produce unauthenticated answers.'}</Footnote>
      )}
      <h2 className="mt-5 px-1 text-lg font-semibold">{ja ? '信頼の連鎖' : 'Chain of trust'}</h2>
      <ol>
        {data.chain.map((row, i) => {
          const root = row.name === '.';
          const status = row.missing
            ? ja
              ? '名前なし'
              : 'NXDOMAIN'
            : row.dnskeys === null || (!root && row.digests === null)
              ? ja
                ? '照会失敗'
                : 'Unavailable'
              : !root && !row.digests?.length
                ? ja
                  ? 'DS なし'
                  : 'No DS'
                : row.keyAD && row.dnskeys.length && (root || row.dsAD)
                  ? ja
                    ? '検証済み'
                    : 'Authenticated'
                  : ja
                    ? '未確認'
                    : 'Unverified';
          return (
            <li key={row.name}>
              {i > 0 && <div aria-hidden className="ml-6 -mb-3 h-5 border-l-2 border-primary/50" />}
              <More label={<span className="break-all">{root ? (ja ? 'ルート (.)' : 'Root (.)') : row.name}</span>} aside={status}>
                {(
                  [
                    ['DS', row.digests, row.dsAD],
                    ['DNSKEY', row.dnskeys, row.keyAD],
                  ] as const
                ).map(([type, records, ad]) =>
                  root && type === 'DS' ? null : (
                    <div className="mb-3" key={type}>
                      <p className="text-sm font-semibold">
                        {type} · {records?.length ?? '—'} {ad && ' · AD'}
                      </p>
                      {records?.map((v) => (
                        <p key={v} className="mt-2 break-all font-mono text-xs">
                          {v}
                        </p>
                      ))}
                    </div>
                  ),
                )}
              </More>
            </li>
          );
        })}
      </ol>
      <Link className="mt-4 inline-block text-sm" href={`/${locale}/lookup/dns?q=${encodeURIComponent(data.domain)}`}>
        {ja ? 'DNS レコードを確認' : 'View DNS records'} →
      </Link>
    </>
  );
}
function Rpki({ data }: { data: OriginReport }) {
  const locale = useLocale(),
    ja = locale === 'ja';
  const descriptions: Record<string, string> = {
    valid: ja ? '広告元とプレフィックス長が許可されています' : 'Origin and prefix length authorized',
    invalid_asn: ja ? '広告元の AS が許可されていません' : 'Origin AS not authorized',
    invalid_length: ja ? '許可された長さを超えています' : 'Prefix exceeds the allowed length',
    invalid: ja ? '許可条件に一致しません' : 'Not authorized',
    unknown: ja ? '対象を含む ROA がありません' : 'No covering ROA',
  };
  return (
    <>
      {data.ip && (
        <p className="mb-2 break-all px-1 font-mono text-sm">
          {data.ip} → {data.prefix ?? '—'}
        </p>
      )}
      {!data.origins.length && <Hero>{ja ? '広告元を確認できません' : 'No origin found'}</Hero>}
      {data.origins.map(({ asn, rpki, roas }) => (
        <section key={asn} className="mb-4">
          <Hero
            tone={rpki === 'valid' ? 'good' : rpki?.startsWith('invalid') ? 'bad' : 'neutral'}
            note={`${data.prefix ?? '—'} · AS${asn} · ${rpki ?? '—'}`}
          >
            {descriptions[rpki ?? ''] ?? (ja ? '判定できません' : 'Indeterminate')}
          </Hero>
          {!!roas.length && (
            <Table
              stack
              columns={['ROA', ja ? '広告元' : 'Origin', 'maxLength', ja ? '判定' : 'Status']}
              rows={roas.map((r) => [r.prefix, 'AS' + String(r.origin).replace(/^AS/i, ''), r.max_length, r.validity])}
            />
          )}
          <Link className="mt-3 inline-block text-sm" href={`/${locale}/lookup/bgp?q=AS${asn}`}>
            AS{asn} · BGP →
          </Link>
        </section>
      ))}
      <Footnote>
        {ja
          ? 'RIPEstat のデータで広告元を確認します。AS 経路全体は検証しません。CIDR 指定では実際の広告の有無にかかわらず判定します。'
          : 'RIPEstat checks route origins, not the full AS path. A specified prefix and AS can be checked before announcement.'}
      </Footnote>
    </>
  );
}
