'use client';

import { kindOf } from '@/lib/query';

import { ProtocolPanel, RegionalWeb } from './Insights';

import { fill } from '@/i18n/text';
import type { HttpData } from '@/lib/server/httpCheck';
import { Badge, Checks, Footnote, Hero, More, Table, type Tone } from '../../ui';
import { SiteLink, type ResultProps } from './shared';

function edgeHeaders(headers: [string,string][]) {
  return headers.filter(([name])=>['cf-ray','cf-cache-status','x-amz-cf-pop','x-served-by','x-cache','x-vercel-id','age','via','cdn-cache-control'].includes(name));
}

function statusTone(status: number): Tone {
  return status < 300 ? 'good' : status < 400 ? 'neutral' : status < 500 ? 'warn' : 'bad';
}

export function HttpResult({ data, t, common }: ResultProps<HttpData>) {
  const h = t.http;
  const host = new URL(data.final.url).hostname.replace(/^\[|\]$/g, '');
  const last = data.hops[data.hops.length - 1];
  const edge = edgeHeaders(last.headers);
  const header = (name: string) => last.headers.find(([key]) => key === name)?.[1] ?? '—';
  const present = data.security.filter((x) => x.present).length;
  const duration = Math.max(1, data.totalMs);
  const works = data.final.status < 400;
  return (
    <>
      <Hero
        tone={data.challenged ? 'warn' : works ? 'good' : 'bad'}
        note={
          <>
            <SiteLink href={data.final.url}>{data.final.url}</SiteLink>
            <span className="block text-sm text-muted-foreground">{[data.final.status, `${data.totalMs} ms`].join(common.sep)}</span>
          </>
        }
      >
        {data.challenged ? h.challenged : works ? h.ok : fill(h.notOk, { status: data.final.status })}
      </Hero>
      <More label={h.timing} aside={`${data.totalMs} ms`} open>
        <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
          <span>0 ms</span><span>{data.totalMs / 2} ms</span><span>{data.totalMs} ms</span>
        </div>
        {data.hops.map((hop, i) => {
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
                <Badge tone={statusTone(hop.status)}>{hop.status}</Badge>
                <span className="min-w-0 flex-1 break-all"><SiteLink href={hop.url}>{hop.url}</SiteLink></span>
                <span className="shrink-0 font-mono">{hop.timing.total} ms</span>
              </div>
              <div aria-hidden className="relative my-3 flex h-3 overflow-hidden rounded-sm bg-muted">
                {[25, 50, 75].map((tick) => <span key={tick} className="absolute inset-y-0 border-l border-foreground/15" style={{ left: tick + '%' }} />)}
                <span style={{ width: 100 * start / duration + '%' }} />
                {phases.map(({ label, ms, color }) => ms !== null && (
                  <span key={label} className={color} style={{ width: `${100 * ms / duration}%` }} />
                ))}
              </div>
              <dl className="grid grid-cols-4 gap-1 text-xs tabular-nums">
                {phases.map(({ label, ms, color }) => (
                  <div key={label}>
                    <dt className="flex items-center gap-1 text-muted-foreground"><span className={`size-2 rounded-full ${color}`} />{label}</dt>
                    <dd className="mt-1 font-mono">{ms === null ? '—' : `${ms} ms`}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
        <Footnote>{h.timingNote}</Footnote>
      </More>

      <div className="mt-3">
        <Checks
          items={[
            ...(data.httpsRedirect !== null ? [{ ok: data.httpsRedirect, label: h.httpsRedirect, value: data.httpsRedirect ? h.toHttps : h.noHttps, hint: data.httpsRedirect ? undefined : t.check.advice.redirect }] : []),
            { ok: present >= 4 ? true : null, label: h.security, value: fill(h.securityCount, { n: present, total: data.security.length }) },
            ...(data.challenged ? [{ ok: 'info' as const, label: h.whatNow, value: h.challengedNote }] : []),
            { label: 'HTTP/3', value: data.http3 ? h.http3 : h.noHttp3 },
            { label: h.server, value: data.final.server ?? '—' },
            { label: h.compression, value: header('content-encoding') },
            { label: h.cache, value: header('cache-control') },
          ]}
        />
      </div>

      <ProtocolPanel host={host}/>
      {kindOf(host)==='domain' && <RegionalWeb host={host} common={common}/>}
      {!!edge.length && <More label="CDN / Edge" aside={edge.length}>
        <p className="text-sm">{header('cf-ray') !== '—' ? 'Cloudflare · '+header('cf-ray').split('-').at(-1) :
          header('x-amz-cf-pop')!=='—' ? 'CloudFront · '+header('x-amz-cf-pop') : header('x-vercel-id')!=='—' ? 'Vercel · '+header('x-vercel-id').split('::')[0] : ''}</p>
        <Table columns={[t.cols.header,t.cols.value]} rows={edge} mono={[0,1]} stack/>
      </More>}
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
            rows={data.cookies.map((c) => [c.name, c.secure ? h.present : h.missing, c.httpOnly ? h.present : h.missing, c.sameSite ?? h.missing])}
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
