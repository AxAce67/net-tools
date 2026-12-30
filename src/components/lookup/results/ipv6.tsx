'use client';

import { DualStack } from './Series';

import { fill } from '@/i18n/text';
import { ipv6Verdict } from '@/lib/verdicts';
import type { Ipv6Data } from '@/lib/server/ipv6Check';
import { Checks, Footnote, Hero, More, Table } from '../../ui';
import { Lines, type ResultProps } from './shared';

export function Ipv6Result({ data, t, common }: ResultProps<Ipv6Data>) {
  const x = t.ipv6;
  const failed = data.wwwFailed || [...data.mx, ...data.ns].some((h) => h.failed);
  const group = (hosts: Ipv6Data['mx']) => {
    const n = hosts.filter((h) => h.aaaa.length).length;
    if (hosts.some((h) => h.failed)) return { ok: null, value: common.unknown };
    return { ok: hosts.length ? (n === hosts.length ? true : n ? null : false) : ('info' as const), value: fill(x.some, { n, total: hosts.length }) };
  };
  const mx = group(data.mx);
  const ns = group(data.ns);
  const items = [
    { ok: data.web.length > 0, label: x.web, value: data.web.length ? x.yes : x.no },
    ...(data.wwwFailed ? [{ ok: null, label: x.www, value: common.unknown }] : data.www ? [{ ok: data.www.length > 0, label: x.www, value: data.www.length ? x.yes : x.no }] : []),
    { ok: mx.ok, label: x.mail, value: data.mx.length ? mx.value : x.noMx },
    { ok: ns.ok, label: x.dns, value: data.ns.length ? ns.value : common.unknown },
  ];
  const verdict = ipv6Verdict(items, x);
  return (
    <>
      <Hero tone={verdict.tone} note={failed ? x.note : verdict.note}>{failed ? common.unknown : verdict.headline}</Hero>
      <Checks items={items} />
      <DualStack host={data.domain} common={common}/>
      {!failed && <Footnote>{x.note}</Footnote>}
      <More label={x.aaaa}>
          <Table
            columns={['', t.cols.host, 'AAAA']}
            rows={[
              [x.web, data.domain, <Lines key="w" items={data.web.length ? data.web : ['—']} />],
              ...(data.wwwFailed || data.www ? [[x.www, `www.${data.domain}`, <Lines key="ww" items={data.wwwFailed ? [common.unknown] : data.www?.length ? data.www : ['—']} />]] : []),
              ...data.mx.map((h) => [x.mail, h.host, <Lines key={h.host} items={h.failed ? [common.unknown] : h.aaaa.length ? h.aaaa : ['—']} />]),
              ...data.ns.map((h) => [x.dns, h.host, <Lines key={h.host} items={h.failed ? [common.unknown] : h.aaaa.length ? h.aaaa : ['—']} />]),
            ]}
            mono={[1]}
            stack
          />
      </More>
    </>
  );
}
