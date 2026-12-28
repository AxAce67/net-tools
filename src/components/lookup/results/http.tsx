'use client';

import { fill } from '@/i18n/text';
import type { HttpData } from '@/lib/server/httpCheck';
import { Badge, Checks, Footnote, Hero, More, Table, type Tone } from '../../ui';
import { SiteLink, type ResultProps } from './shared';

function statusTone(status: number): Tone {
  return status < 300 ? 'good' : status < 400 ? 'neutral' : status < 500 ? 'warn' : 'bad';
}

export function HttpResult({ data, t, common }: ResultProps<HttpData>) {
  const h = t.http;
  const last = data.hops[data.hops.length - 1];
  const header = (name: string) => last.headers.find(([key]) => key === name)?.[1] ?? '—';
  const present = data.security.filter((x) => x.present).length;
  const works = data.final.status < 400;
  return (
    <>
      <Hero
        tone={data.challenged ? 'warn' : works ? 'good' : 'bad'}
        note={
          <>
            <SiteLink href={data.final.url}>{data.final.url}</SiteLink>
            <span className="block text-sm text-muted-foreground">{[data.final.status, `${data.hops.reduce((sum, hop) => sum + hop.ms, 0)} ms`].join(common.sep)}</span>
          </>
        }
      >
        {data.challenged ? h.challenged : works ? h.ok : fill(h.notOk, { status: data.final.status })}
      </Hero>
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
      {data.hops.length > 1 && (
        <More label={h.redirects} aside={fill(h.hops, { count: data.hops.length - 1 })}>
          <Table
            columns={[t.cols.status, 'URL', h.time]}
            rows={data.hops.map((hop) => [
              <Badge key="s" tone={statusTone(hop.status)}>
                {hop.status}
              </Badge>,
              <SiteLink key="u" href={hop.url}>{hop.url}</SiteLink>,
              `${hop.ms} ms`,
            ])}
            mono={[1, 2]}
            nowrap={[0, 2]}
          />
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
