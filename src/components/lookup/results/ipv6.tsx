'use client';

import { DualStack } from './Series';

import { fill } from '@/i18n/text';
import { ipv6Verdict } from '@/lib/verdicts';
import type { Ipv6Data } from '@/lib/server/ipv6Check';
import { Checks, Footnote, Hero, More, Table } from '../../ui';
import { Lines, type ResultProps } from './shared';

export function Ipv6Result({ data, t, common }: ResultProps<Ipv6Data>) {
  const x = t.ipv6;
  const group = (hosts: Ipv6Data['mx']) => {
    const n = hosts.filter((h) => h.aaaa.length).length;
    return { ok: hosts.length ? (n === hosts.length ? true : n ? null : false) : ('info' as const), value: fill(x.some, { n, total: hosts.length }) };
  };
  const mx = group(data.mx);
  const ns = group(data.ns);
  const items = [
    { ok: data.web.length > 0, label: x.web, value: data.web.length ? x.yes : x.no },
    ...(data.www ? [{ ok: data.www.length > 0, label: x.www, value: data.www.length ? x.yes : x.no }] : []),
    { ok: mx.ok, label: x.mail, value: data.mx.length ? mx.value : x.noMx },
    { ok: ns.ok, label: x.dns, value: ns.value },
  ];
  const verdict = ipv6Verdict(items, x);
  return (
    <>
      <Hero tone={verdict.tone} note={verdict.note}>{verdict.headline}</Hero>
      <Checks items={items} />
      <DualStack host={data.domain} common={common}/>
      <Footnote>{x.note}</Footnote>
      <More label={x.aaaa}>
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
      </More>
    </>
  );
}
