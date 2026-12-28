'use client';

import { bitsOf, expandAddress, parseAddress, reverseLabels } from '@/lib/ip';
import { cityName, placeName, providerName } from '@/lib/place';
import type { IpInfo, IpInfoData } from '@/lib/server/lookup';
import { Card, Checks, Footnote, Hero, More, Row } from '../../ui';
import WorldMap from '../../WorldMap';
import { ToolLink, type ResultProps } from './shared';

export function IpInfoResult({ data, t, common, locale }: ResultProps<IpInfoData>) {
  const x = t.ipinfo;
  const located = data.addresses.filter((info) => info.location);
  const single = data.addresses.length === 1;
  const time = (zone: string) => new Intl.DateTimeFormat(locale, { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date());

  const facts = (info: IpInfo) => [
    { label: x.place, value: placeName(info.location, info.country, locale) ?? common.unknown },
    ...(single && info.asn ? [] : [{ label: x.provider, value: info.asn ? <ToolLink tool="bgp" q={`AS${info.asn.number}`}>{providerName(info.asn, locale)}</ToolLink> : common.unknown }]),
    { label: x.network, value: info.network ? <span className="font-mono">{info.network}</span> : common.unknown },
    {
      label: x.hostname,
      value: info.hostname ? (
        <>
          <span className="break-all font-mono text-sm">{info.hostname}</span>
          {info.hostnameConfirmed !== null && <span className="block text-[13px] text-muted-foreground">{info.hostnameConfirmed ? x.confirmedYes : x.confirmedNo}</span>}
        </>
      ) : x.none,
    },
    ...(info.location?.timeZone ? [{ label: x.localTime, value: `${time(info.location.timeZone)} ${info.location.timeZone}` }] : []),
  ];

  // The same address the way other programs may write it.
  const forms = (info: IpInfo) => {
    const address = parseAddress(info.ip);
    if (!address) return null;
    return (
      <Card key={info.ip} title={<span className="font-mono">{info.ip}</span>}>
        {address.family === 6 && <Row label={x.expanded} mono>{expandAddress(address)}</Row>}
        <Row label={x.integer} mono>{address.value.toString()}</Row>
        <Row label={x.hex} mono>0x{address.value.toString(16).padStart(bitsOf(address.family) / 4, '0')}</Row>
        <Row label={x.ptr} mono>{`${reverseLabels(address)}.${address.family === 4 ? 'in-addr' : 'ip6'}.arpa`}</Row>
        {info.location && <Row label={x.position} mono>{`${info.location.lat}, ${info.location.lon}${info.location.radius ? ` (±${info.location.radius} km)` : ''}`}</Row>}
        <Row label={x.scope}>{x.scopes[info.scope] ?? info.scope}</Row>
      </Card>
    );
  };

  return (
    <>
      {single && (
        <Hero note={data.domain ? `${data.domain} (${data.addresses[0].ip})` : undefined}>
          {data.addresses[0].asn ? <ToolLink tool="bgp" q={`AS${data.addresses[0].asn.number}`}>{providerName(data.addresses[0].asn, locale)}</ToolLink> : data.addresses[0].ip}
        </Hero>
      )}
      {data.addresses.map((info) => (
        <div key={info.ip} className="mb-3">
          {!single && <div className="mb-2 break-all font-mono text-lg font-semibold">{info.ip}</div>}
          <Checks items={facts(info)} />
        </div>
      ))}
      {located.length > 0 && <WorldMap points={located.map((info) => ({ lat: info.location!.lat, lon: info.location!.lon, label: single ? (cityName(info.location, locale) ?? undefined) : info.ip, radius: info.location!.radius }))} />}
      <Footnote>{x.approx}</Footnote>
      <More label={x.forms}>{data.addresses.map(forms)}</More>
    </>
  );
}
