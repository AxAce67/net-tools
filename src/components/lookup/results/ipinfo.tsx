'use client';

import Link from 'next/link';
import {TOOL_ICONS} from '../../icons';
import { useEffect } from 'react';
import { listText } from '@/i18n/text';
import { bitsOf, expandAddress, parseAddress, reverseLabels } from '@/lib/ip';
import { cityName, guessedPlace, placeName, providerName } from '@/lib/place';
import { isAnycast, placeFits } from '@/lib/routeMap';
import type { IpDetails, IpInfoData } from '@/lib/server/lookup';
import { Card, Checks, Flag, Footnote, Hero, Loading, More, Row } from '../../ui';
import { useKept } from '../../useKept';
import WorldMap from '../../WorldMap';
import { fetchTool } from '../tools';
import { ToolLink, type ResultProps } from './shared';

type Judged = 'anycast' | 'doubtful' | 'plausible';

const MAX_MEASURED = 4;

/**
 * The databases give one place per address, also when machines all over the
 * world answer for it. Pings from the three regions show that, and places
 * that are too far away for how fast the replies came. Null while measuring.
 */
function useJudged(addresses: IpDetails[]): Record<string, Judged> | null {
  const key = addresses.map((info) => info.ip).join(',');
  const [judged, setJudged] = useKept<Record<string, Judged> | null>(`judged:${key}`, null);
  const done = judged !== null;
  useEffect(() => {
    if (done) return;
    let current = true;
    const measured = addresses.filter((info) => info.location).slice(0, MAX_MEASURED);
    void Promise.all(
      measured.map(async (info): Promise<[string, Judged]> => {
        const ping = await fetchTool('ping', info.ip);
        if (!ping.ok) return [info.ip, 'plausible'];
        return [info.ip, isAnycast(ping.data.results) ? 'anycast' : placeFits(info.location!, ping.data.results) ? 'plausible' : 'doubtful'];
      }),
    ).then((entries) => {
      if (current) setJudged(Object.fromEntries(entries));
    });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the addresses
  }, [key, done]);
  return judged;
}

export function IpInfoResult({ data, t, common, locale }: ResultProps<IpInfoData>) {
  const x = t.ipinfo;
  const judged = useJudged(data.addresses);
  const located = data.addresses.filter((info) => info.location && judged?.[info.ip] !== 'anycast' && judged?.[info.ip] !== 'doubtful');
  // Addresses in the same place share one mark.
  const places = located.filter((info, i) => located.findIndex((o) => o.location!.lat === info.location!.lat && o.location!.lon === info.location!.lon) === i);
  const single = data.addresses.length === 1;
  const time = (zone: string) => new Intl.DateTimeFormat(locale, { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date());

  const facts = (info: IpDetails) => {
    const doubt = judged?.[info.ip] === 'doubtful' ? x.doubtful : guessedPlace(info.location, locale, common);
    return [
      {
        label: x.place,
        value: judged?.[info.ip] === 'anycast' ? x.anycast : (
          <>
            {judged?.[info.ip] !== 'doubtful' && !info.location?.otherCountry && <Flag code={info.country?.code} />}
            {placeName(info.location, info.country, locale) ?? common.unknown}
            {doubt && <span className="block text-[13px] text-muted-foreground">{doubt}</span>}
          </>
        ),
      },
      ...(single && info.asn ? [] : [{ label: x.provider, value: info.asn ? <ToolLink tool="bgp" q={`AS${info.asn.number}`}>{providerName(info.asn, locale)}</ToolLink> : common.unknown }]),
      ...(info.kind ? [{ label: x.kind, value: x.kinds[info.kind] }] : []),
      { label: x.network, value: info.network ? <span className="font-mono">{info.network}</span> : common.unknown },
      {
        label: x.hostname,
        value: info.hostname ? (
          <>
            <span className="break-all font-mono text-sm">{info.hostname}</span>
            {info.hostnameConfirmed !== null && <span className="block text-[13px] text-muted-foreground">{info.hostnameConfirmed ? x.confirmedYes : x.confirmedNo}</span>}
          </>
        ) : info.hostnameFailed ? x.hostnameFailed : x.none,
      },
      ...(info.abuse.length ? [{ label: x.abuse, value: <span className="break-all">{listText(locale, info.abuse)}</span> }] : []),
      ...(info.location?.timeZone && judged?.[info.ip] !== 'anycast' ? [{ label: x.localTime, value: `${time(info.location.timeZone)} ${info.location.timeZone}` }] : []),
    ];
  };

  // The same address the way other programs may write it.
  const forms = (info: IpDetails) => {
    const address = parseAddress(info.ip);
    if (!address) return null;
    return (
      <Card key={info.ip} title={<span className="font-mono">{info.ip}</span>}>
        {address.family === 6 && <Row label={x.expanded} mono>{expandAddress(address)}</Row>}
        <Row label={x.integer} mono>{address.value.toString()}</Row>
        <Row label={x.hex} mono>0x{address.value.toString(16).padStart(bitsOf(address.family) / 4, '0')}</Row>
        <Row label={x.ptr} mono>{`${reverseLabels(address)}.${address.family === 4 ? 'in-addr' : 'ip6'}.arpa`}</Row>
        {info.location && <Row label={x.position} mono>{`${info.location.lat}, ${info.location.lon} (±${info.location.radius} km)`}</Row>}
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
      {data.addresses.map((info, i) =>
        single ? (
          <Checks key={info.ip} items={facts(info)} />
        ) : (
          // A large site has many, nearly alike: the first in full, the others one tap away.
          <More key={info.ip} open={i === 0} label={<span className="break-all font-mono">{info.ip}</span>}>
            <Checks items={facts(info)} />
          </More>
        ),
      )}
      <div className="mt-3" />
      {!judged && data.addresses.some((info) => info.location) && <Loading label={x.measuring} />}
      {judged && located.length > 0 && <WorldMap points={places.map((info) => ({ lat: info.location!.lat, lon: info.location!.lon, label: (info.location!.sure && cityName(info.location, locale)) || undefined, radius: info.location!.radius }))} />}
      {(!judged || located.length > 0) && <Footnote>{x.approx} {judged && places.filter((p) => p.location?.radius).map((p) => <span className="block break-all" key={p.ip}>{p.ip} · ±{p.location!.radius} km</span>)}</Footnote>}
      <nav aria-label={locale==='ja'?'関連する診断':'Related checks'} className="my-4 flex flex-wrap gap-2">
        {(['ping', 'bgp', 'whois'] as const).map((tool) => {
          const Icon=TOOL_ICONS[tool];
          return <Link className="inline-flex min-h-10 items-center gap-2 rounded-full bg-card px-4 text-sm font-medium hover:bg-accent hover:no-underline" key={tool} href={`/${locale}/lookup/${tool}?q=${encodeURIComponent(data.domain || data.addresses[0].ip)}`}><Icon className="size-4" aria-hidden/>{t.tools[tool].name}</Link>;
        })}
      </nav>
      <More label={x.forms}>{data.addresses.map(forms)}</More>
    </>
  );
}
