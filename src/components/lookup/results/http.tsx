'use client';

import { fill } from '@/i18n/text';
import type { HttpData } from '@/lib/server/httpCheck';
import { Badge, Card, Checks, Footnote, Hero, More, Table, type Tone } from '../../ui';
import type { ResultProps } from './shared';

function statusTone(status: number): Tone {
  return status < 300 ? 'good' : status < 400 ? 'neutral' : status < 500 ? 'warn' : 'bad';
}

export function HttpResult({ data, t, common }: ResultProps<HttpData>) {
  const h = t.http;
  const last = data.hops[data.hops.length - 1];
  const header = (name: string) => last.headers.find(([key]) => key === name)?.[1] ?? '—';
  const present = data.security.filter((x) => x.present).length;
  return (
    <>
      <Hero tone={data.final.status < 400 ? 'good' : 'bad'} unit={data.final.status < 400 ? h.ok : h.notOk} note={<span className="break-all font-mono">{data.final.url}</span>}>
        {data.final.status}
      </Hero>
      <Checks
        items={[
          ...(data.httpsRedirect !== null ? [{ ok: data.httpsRedirect, label: h.httpsRedirect, value: data.httpsRedirect ? common.yes : common.no }] : []),
          { ok: present >= 4 ? true : null, label: h.security, value: `${present} / ${data.security.length}` },
          { label: h.redirects, value: fill(h.hops, { count: data.hops.length - 1 }) },
          { label: h.time, value: <span className="font-mono">{data.hops.reduce((sum, hop) => sum + hop.ms, 0)} ms</span> },
          { label: h.server, value: data.final.server ?? '—' },
          { label: h.type, value: header('content-type') },
          { label: h.compression, value: header('content-encoding') },
          { label: h.cache, value: header('cache-control') },
          { label: 'Cookie', value: data.cookies.length ? fill(h.cookieCount, { count: data.cookies.length }) : common.none },
        ]}
      />
      <More label={[h.redirects, h.security, ...(data.cookies.length ? ['Cookie'] : []), h.headers].join(common.sep)}>
        <Card title={h.redirects} aside={`${data.hops.length}`}>
          <Table
            columns={[t.cols.status, 'URL', h.time]}
            rows={data.hops.map((hop) => [
              <Badge key="s" tone={statusTone(hop.status)}>
                {hop.status}
              </Badge>,
              hop.url,
              `${hop.ms} ms`,
            ])}
            mono={[1, 2]}
            nowrap={[0, 2]}
          />
        </Card>

        <Card title={h.security}>
          <Table
            columns={[t.cols.header, '', '']}
            rows={data.security.map((header) => [
              <span key="n">
                <span className="block font-mono text-[13px]">{header.name}</span>
                <span className="block text-xs text-muted-foreground">{h.hints[header.name]}</span>
              </span>,
              <Badge key="b" tone={header.present ? 'good' : 'warn'}>
                {header.present ? h.present : h.missing}
              </Badge>,
              header.value ? (
                <span key="v" className="break-all font-mono text-xs">
                  {header.value}
                </span>
              ) : (
                ''
              ),
            ])}
            stack
          />
        </Card>

        {data.cookies.length > 0 && (
          <Card title="Cookie">
            <Table
              columns={[t.cols.name, 'Secure', 'HttpOnly', 'SameSite']}
              rows={data.cookies.map((c) => [c.name, c.secure ? h.present : h.missing, c.httpOnly ? h.present : h.missing, c.sameSite ?? h.missing])}
              mono={[0]}
              nowrap={[1, 2, 3]}
            />
            <Footnote>{h.cookieNote}</Footnote>
          </Card>
        )}

        <Card title={h.headers}>
          <Table columns={[t.cols.name, t.cols.value]} rows={last.headers.map(([name, value]) => [name, value])} mono={[0, 1]} stack />
        </Card>
      </More>
    </>
  );
}
