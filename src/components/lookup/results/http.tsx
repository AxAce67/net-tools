'use client';

import { useState } from 'react';
import { webAction } from '../guides';
import { kindOf } from '@/lib/query';

import { ProtocolPanel, RegionalWeb } from './Insights';

import { fill } from '@/i18n/text';
import type { HttpData } from '@/lib/server/httpCheck';
import { pill, Badge, Checks, Footnote, Hero, More, Table, type Tone } from '../../ui';
import { SiteLink, type ResultProps } from './shared';

function edgeHeaders(headers: [string, string][]) {
  return headers.filter(([name]) =>
    ['x-fastly-request-id', 'x-akamai-transformed', 'cf-ray', 'cf-cache-status', 'x-amz-cf-pop', 'x-served-by', 'x-cache', 'x-vercel-id', 'age', 'via', 'cdn-cache-control'].includes(
      name,
    ),
  );
}

function statusTone(status: number): Tone {
  return status < 300 ? 'good' : status < 400 ? 'neutral' : status < 500 ? 'warn' : 'bad';
}

export function HttpResult({ data, t, common, locale }: ResultProps<HttpData>) {
  const h = t.http;
  const host = new URL(data.final.url).hostname.replace(/^\[|\]$/g, '');
  const last = data.hops[data.hops.length - 1];
  const edge = edgeHeaders(last.headers);
  const header = (name: string) => last.headers.find(([key]) => key === name)?.[1] ?? '—';
  const present = data.security.filter((x) => x.present).length;
  const [zoom, setZoom] = useState(false);
  const [focus, select] = useState<number | null>(null);
  const phases = ['dns', 'tcp', 'tls', 'wait'] as const;
  const totals = phases.map((key) => data.hops.reduce((n, hop) => n + (hop.timing[key] ?? 0), 0));
  const largest = totals.indexOf(Math.max(...totals));
  const ja = locale === 'ja';
  const action = webAction({
    status: last.status,
    redirected: last.status >= 300 && last.status < 400 && !!last.location,
    challenged: data.challenged,
  });
  const advice = {
    redirect: ja
      ? '転送先まで確認できませんでした。下の一覧で最後の Location と繰り返しを確認してください。'
      : 'The redirect was not followed to completion. Check the last Location and repeated URLs below.',
    challenge: ja
      ? 'アクセス制限の可能性があります。ブラウザでも同じ応答になるか確認してください。'
      : 'Access may be restricted. Compare the response in your browser.',
    request: ja
      ? 'サーバーから応答がありました。URL とアクセス権限を確認してください。'
      : 'The server replied. Check the URL and permissions.',
    server: ja
      ? 'サーバー側のエラーです。配信元やゲートウェイのログと照合してください。'
      : 'The server returned an error. Check origin and gateway logs.',
  };
  const works = !action;
  return (
    <>
      <p className="mb-2 break-all px-1 font-mono text-sm">GET {data.hops[0].url}</p>
      <Hero
        tone={data.challenged || action === 'redirect' ? 'warn' : works ? 'good' : 'bad'}
        note={
          <>
            <SiteLink href={data.final.url}>{data.final.url}</SiteLink>
            <span className="block text-sm text-muted-foreground">{[data.final.status, `${data.totalMs} ms`].join(common.sep)}</span>
          </>
        }
      >
        {action === 'redirect'
          ? ja
            ? '転送が途中で止まりました'
            : 'Redirect incomplete'
          : data.challenged
            ? h.challenged
            : works
              ? h.ok
              : fill(h.notOk, { status: data.final.status })}
      </Hero>
      {action && action in advice && <Footnote>{advice[action as keyof typeof advice]}</Footnote>}
      <More label={h.timing} aside={`${data.totalMs} ms`} open>
        {action === 'redirect' && <p className="break-all pb-2 text-sm">Location · {last.location}</p>}
        <div className="mb-3 flex flex-wrap gap-2">
          {data.hops.length > 1 &&
            [false, true].map((v) => (
              <button key={String(v)} className={pill(zoom === v, true)} aria-pressed={zoom === v} onClick={() => setZoom(v)}>
                {v ? (ja ? '各リクエストを拡大' : 'Fit each request') : ja ? '全体' : 'Timeline'}
              </button>
            ))}
        </div>
        {data.totalMs > 0 && (
          <p className="mb-3 text-sm">
            {ja ? '合計で最も長い工程' : 'Largest phase overall'} ·{' '}
            <strong>
              {['DNS', 'TCP', 'TLS', h.wait][largest]} {totals[largest]} ms
            </strong>{' '}
            ({Math.round((100 * totals[largest]) / data.totalMs)}%)
          </p>
        )}
        {!zoom && (
          <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
            <span>0 ms</span>
            <span>{data.totalMs / 2} ms</span>
            <span>{data.totalMs} ms</span>
          </div>
        )}
        {data.hops.map((hop, i) => {
          const duration = Math.max(1, zoom ? hop.timing.total : data.totalMs);
          const start = data.hops.slice(0, i).reduce((sum, prior) => sum + prior.timing.total, 0);
          const phases = [
            { label: 'DNS', ms: hop.timing.dns, color: 'bg-sky-500' },
            { label: 'TCP', ms: hop.timing.tcp, color: 'bg-indigo-500' },
            { label: 'TLS', ms: hop.timing.tls, color: 'bg-teal-500' },
            { label: h.wait, ms: hop.timing.wait, color: 'bg-amber-500' },
          ];
          return (
            <div key={i} className="border-b border-border py-3 last:border-0">
              <div className="flex items-baseline gap-2 text-sm">
                <span className="text-xs text-muted-foreground">#{i + 1}</span>
                <Badge tone={statusTone(hop.status)}>{hop.status}</Badge>
                <span className="min-w-0 flex-1 break-all">
                  <SiteLink href={hop.url}>{hop.url}</SiteLink>
                </span>
                <span className="shrink-0 font-mono">{hop.timing.total} ms</span>
              </div>
              <div aria-hidden className="relative my-3 flex h-3 overflow-hidden rounded-sm bg-muted">
                {[25, 50, 75].map((tick) => (
                  <span key={tick} className="absolute inset-y-0 border-l border-foreground/15" style={{ left: tick + '%' }} />
                ))}
                <span style={{ width: (100 * (zoom ? 0 : start)) / duration + '%' }} />
                {phases.map(
                  ({ label, ms, color }, index) =>
                    ms !== null && (
                      <span
                        key={label}
                        className={color}
                        style={{ opacity: focus === null || focus === index ? 1 : 0.25, width: `${(100 * ms) / duration}%` }}
                      />
                    ),
                )}
              </div>
              <div className="grid grid-cols-4 gap-1 text-xs tabular-nums">
                {phases.map(({ label, ms, color }, index) => (
                  <button
                    type="button"
                    key={label}
                    aria-pressed={focus === index}
                    className="min-h-11 rounded-lg p-1 text-left hover:bg-muted aria-pressed:bg-secondary"
                    onClick={() => select(focus === index ? null : index)}
                  >
                    <span className="flex items-center gap-1">
                      <span className={`size-2 shrink-0 rounded-full ${color}`} />
                      {label}
                    </span>
                    <span className="mt-1 block font-mono">{ms === null ? '—' : ms + ' ms'}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs tabular-nums text-muted-foreground">
                {ja ? '開始' : 'Start'} {start} ms · TTFB ≈ {hop.timing.total} ms · {ja ? 'ヘッダー受信' : 'Headers received'} {start + hop.timing.total} ms
                {focus !== null &&
                  phases[focus].ms !== null &&
                  hop.timing.total > 0 &&
                  ' · ' + phases[focus].label + ' ' + Math.round((100 * phases[focus].ms!) / hop.timing.total) + '%'}
              </p>
            </div>
          );
        })}
        <Footnote>{h.timingNote}</Footnote>
      </More>

      <div className="mt-3">
        <Checks
          items={[
            ...(data.httpsRedirect !== null
              ? [
                  {
                    ok: data.httpsRedirect,
                    label: h.httpsRedirect,
                    value: data.httpsRedirect ? h.toHttps : h.noHttps,
                    hint: data.httpsRedirect ? undefined : t.check.advice.redirect,
                  },
                ]
              : []),
            {
              ok: present >= 4 ? true : null,
              label: h.security,
              value: fill(h.securityCount, { n: present, total: data.security.length }),
            },
            ...(data.challenged ? [{ ok: 'info' as const, label: h.whatNow, value: h.challengedNote }] : []),
            { label: 'HTTP/3', value: data.http3 ? h.http3 : h.noHttp3 },
            { label: h.server, value: data.final.server ?? '—' },
            { label: h.compression, value: header('content-encoding') },
            { label: h.cache, value: header('cache-control') },
          ]}
        />
      </div>

      <ProtocolPanel host={host} />
      {kindOf(host) === 'domain' && <RegionalWeb host={host} common={common} />}
      {!!edge.length && (
        <More label={ja?'CDN の推定・応答ヘッダー':'CDN hints and headers'} aside={edge.length}>
          {header('x-fastly-request-id')!=='—'&&<p>Fastly</p>}
          {header('x-akamai-transformed')!=='—'&&<p>Akamai</p>}
          <p className="text-sm">
            {header('cf-ray') !== '—'
              ? 'Cloudflare · ' + header('cf-ray').split('-').at(-1)
              : header('x-amz-cf-pop') !== '—'
                ? 'CloudFront · ' + header('x-amz-cf-pop')
                : header('x-vercel-id') !== '—'
                  ? 'Vercel · ' + header('x-vercel-id').split('::')[0]
                  : ''}
          </p>
          <Table columns={[t.cols.header, t.cols.value]} rows={edge} mono={[0, 1]} stack />
        </More>
      )}
      <More label={h.security} aside={`${present} / ${data.security.length}`}>
        <Table
          columns={[t.cols.header, '', '']}
          rows={data.security.map((header) => [
            <span key="n">
              <span className="block font-mono text-[13px]">{header.name}</span>
              <span className="block text-[13px] text-muted-foreground">{h.hints[header.name]}</span>
            </span>,
            <Badge key="b" tone={header.present ? 'good' : 'warn'}>
              {header.present ? h.present : h.missing}
            </Badge>,
            header.value ? (
              <span key="v" className="break-all font-mono text-[13px]">
                {header.value}
              </span>
            ) : (
              ''
            ),
          ])}
          stack
        />
      </More>

      {data.cookies.length > 0 && (
        <More label="Cookie" aside={data.cookies.length}>
          <Table
            columns={[t.cols.name, 'Secure', 'HttpOnly', 'SameSite']}
            rows={data.cookies.map((c) => [
              c.name,
              c.secure ? h.present : h.missing,
              c.httpOnly ? h.present : h.missing,
              c.sameSite ?? h.missing,
            ])}
            mono={[0]}
            nowrap={[1, 2, 3]}
          />
          <Footnote>{h.cookieNote}</Footnote>
        </More>
      )}

      <More label={h.headers} aside={last.headers.length}>
        <Table columns={[t.cols.name, t.cols.value]} rows={last.headers.map(([name, value]) => [name, value])} mono={[0, 1]} stack />
      </More>
    </>
  );
}
