'use client';

import { fill } from '@/i18n/text';
import type { Ipv6Data } from '@/lib/server/ipv6Check';
import { Card, Checks, Footnote, Hero, More, Table } from '../../ui';
import { Lines, type ResultProps } from './shared';

export function Ipv6Result({ data, t }: ResultProps<Ipv6Data>) {
  const x = t.ipv6;
  const group = (hosts: Ipv6Data['mx']) => {
    const n = hosts.filter((h) => h.aaaa.length).length;
    return { ok: hosts.length ? (n === hosts.length ? true : n ? null : false) : undefined, value: fill(x.some, { n, total: hosts.length }) };
  };
  const mx = group(data.mx);
  const ns = group(data.ns);
  const items = [
    { ok: data.web.length > 0, label: x.web, value: data.web.length ? x.yes : x.no },
    ...(data.www ? [{ ok: data.www.length > 0, label: x.www, value: data.www.length ? x.yes : x.no }] : []),
    { ok: mx.ok, label: x.mail, value: data.mx.length ? mx.value : x.noMx },
    { ok: ns.ok, label: x.dns, value: ns.value },
  ];
  const counted = items.filter((item) => item.ok !== undefined);
  const good = counted.filter((item) => item.ok).length;
  return (
    <>
      <Hero tone={good === counted.length ? 'good' : good ? 'warn' : 'bad'} unit={fill(x.outOf, { count: counted.length })} note={x.heroNote}>
        {good}
      </Hero>
      <Checks items={items} />
      <Footnote>{x.note}</Footnote>
      <More label={x.aaaa}>
        <Card title="AAAA">
          <Table
            columns={['', t.cols.host, 'AAAA']}
            rows={[
              [x.web, data.domain, <Lines key="w" items={data.web.length ? data.web : ['—']} />],
              ...(data.www ? [[x.www, `www.${data.domain}`, <Lines key="ww" items={data.www.length ? data.www : ['—']} />]] : []),
              ...data.mx.map((h) => [x.mail, h.host, <Lines key={h.host} items={h.aaaa.length ? h.aaaa : ['—']} />]),
              ...data.ns.map((h) => [x.dns, h.host, <Lines key={h.host} items={h.aaaa.length ? h.aaaa : ['—']} />]),
            ]}
            mono={[1]}
            stack
          />
        </Card>
      </More>
    </>
  );
}
