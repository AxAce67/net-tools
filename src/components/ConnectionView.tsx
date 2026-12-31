'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill } from '@/i18n/text';
import { readBrowser, type BrowserInfo } from '@/lib/browserInfo';
import { fetchMyIp, IPV4_URL, IPV6_URL, type MyIp } from '@/lib/myIp';
import { cityName, guessedPlace, placeName, providerName } from '@/lib/place';
import { TEST_ICONS, TOOL_ICONS } from './icons';
import { ME_TESTS } from './me/tests';
import { coloName, fetchTrace, type Trace } from './me/trace';
import { Skeleton } from './shadcn/skeleton';
import { Checks, CopyButton, Flag, Footnote, LinkList, More, Muted, Pending, pill, Row, Status, Surface } from './ui';
import { useKept } from './useKept';
import WorldMap from './WorldMap';

type Probe = { state: 'loading' } | { state: 'ok'; data: MyIp } | { state: 'failed' };

/** Is this host reachable? `enabled` is null until that is known; when false, it counts as not reachable. */
function useProbe(url: string, enabled: boolean | null): Probe {
  const [probe, setProbe] = useKept<Probe>(`probe:${url}`, { state: 'loading' });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetchMyIp(url)
      .then((data) => live && setProbe({ state: 'ok', data }))
      .catch(() => live && setProbe({ state: 'failed' }));
    return () => {
      live = false;
    };
  }, [url, enabled, setProbe]);
  return enabled === false ? { state: 'failed' } : probe;
}

// What makes sense to look up about the address of a home or phone line.
const OWN_IP_TOOLS = ['whois', 'bgp', 'blacklist', 'ipinfo'] as const;

type Clock = { offset: number; margin: number } | null;

export default function ConnectionView({ locale, t, common, me, lookup }: { locale: Locale; t: Dictionary['connection']; common: Dictionary['common']; me: Dictionary['me']; lookup: Dictionary['lookup'] }) {
  // The family tests need the real ipv4./ipv6. hosts; in development they are skipped.
  const [production, setProduction] = useKept<boolean | null>('me:production', null);
  const [main, setMain] = useKept<Probe>('me:ip', { state: 'loading' });
  const [clock, setClock] = useKept<Clock>('me:clock', null);
  const [browser, setBrowser] = useKept<BrowserInfo | null>('me:browser', null);
  const [trace, setTrace] = useKept<Trace | null>('me:trace', null);
  const [headers, setHeaders] = useKept<[string, string][] | null>('me:headers', null);

  // Asked again on every visit; until then the last answers stay on screen.
  useEffect(() => {
    setProduction(location.hostname === 'net.aki.sh');

    const sentAt = Date.now();
    fetchMyIp()
      .then((data) => {
        const receivedAt = Date.now();
        setMain({ state: 'ok', data });
        // The server stamped its time roughly halfway through the round trip.
        setClock({ offset: (sentAt + receivedAt) / 2 - data.serverTime, margin: Math.ceil((receivedAt - sentAt) / 2) });
      })
      .catch(() => setMain({ state: 'failed' }));

    fetch('/api/headers', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: { headers: [string, string][] }) => setHeaders(data.headers))
      .catch(() => setHeaders([]));

    setBrowser(readBrowser());
    void fetchTrace().then(setTrace);
  }, [setProduction, setMain, setClock, setHeaders, setBrowser, setTrace]);

  const v4 = useProbe(IPV4_URL, production);
  const v6 = useProbe(IPV6_URL, production);

  const info = main.state === 'ok' ? main.data : null;
  const v4Address = v4.state === 'ok' ? v4.data.ip : info?.family === 4 ? info.ip : null;
  const v6Address = info?.family === 6 ? info.ip : v6.state === 'ok' ? v6.data.ip : null;
  const v4Works = v4.state === 'ok' || info?.family === 4;
  const v6Works = v6.state === 'ok' || info?.family === 6;
  const testsDone = v4.state !== 'loading' && v6.state !== 'loading' && main.state !== 'loading';
  const verdict = !testsDone ? null : v4Works && v6Works ? t.families.verdict.dual : v4Works ? t.families.verdict.v4only : v6Works ? t.families.verdict.v6only : t.families.verdict.none;

  const ipv4Line = v4.state === 'loading' && !v4Works ? <Pending /> : v4Works ? (v4Address ?? t.families.reachable) : t.families.unreachable;
  const ipv6Line = v6.state === 'loading' && !v6Works ? <Pending /> : v6Works ? (v6Address ?? t.families.reachableHidden) : t.families.unreachable;

  // Before the answer, and in its place when there was none.
  const missing = main.state === 'loading' ? <Pending /> : <Muted>{common.unknown}</Muted>;

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        <div>
          <Surface className="py-5 sm:py-6">
            <h1 className="text-sm text-muted-foreground">{t.yourIp}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="min-w-0 break-all text-[min(2.5rem,9vw)] font-semibold leading-tight tracking-tight tabular-nums">{info?.ip ?? (main.state === 'loading' ? <Pending className="h-8 w-52 sm:h-10" /> : common.unknown)}</span>
              {info?.ip && <CopyButton text={info.ip} labels={common} />}
            </div>
            <div className="mt-4 border-t border-border">
              <Checks
                items={[
                  { ok: v4Works ? true : v4.state === 'loading' ? 'pending' : null, label: t.families.ipv4, value: ipv4Line },
                  { ok: v6Works ? true : v6.state === 'loading' ? 'pending' : null, label: t.families.ipv6, value: ipv6Line },
                  { label: t.provider, value: info ? (providerName(info.asn, locale) ?? common.unknown) : missing },
                  {
                    label: t.place,
                    value: info ? (
                      <>
                        {!info.location?.otherCountry && <Flag code={info.country?.code} />}
                        {placeName(info.location, info.country, locale) ?? common.unknown}
                        <span className="block text-[13px] text-muted-foreground">{guessedPlace(info.location, locale, common)}</span>
                      </>
                    ) : missing,
                  },
                ]}
              />
            </div>
            {verdict && <p className="border-t border-border pt-3 text-[15px] text-muted-foreground">{verdict}</p>}
          </Surface>
        </div>

        {/* The map's place is kept, so that nothing below moves when it comes. */}
        {main.state === 'loading' && <Skeleton aria-hidden className="h-60 rounded-lg bg-card motion-reduce:animate-none sm:h-[380px]" />}
        {info?.location && (
          <div>
            <WorldMap tall points={[{ lat: info.location.lat, lon: info.location.lon, label: (info.location.sure && cityName(info.location, locale)) || undefined, radius: info.location.radius }]} />
            <p className="mt-2 px-1 text-[13px] text-muted-foreground">{t.approx}</p>
          </div>
        )}
      </div>

      <section className="mt-8">
        <h2 className="mb-2.5 px-1 text-lg font-semibold tracking-tight">{me.title}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            {title:locale==='ja'?'速度と回線品質':'Speed and quality',tests:['speed','quality','latency']},
            {title:locale==='ja'?'プライバシー':'Privacy',tests:['vpn','dnsleak','webrtc']},
            {title:locale==='ja'?'接続状態':'Connectivity',tests:['conn','port']},
            {title:locale==='ja'?'時刻精度':'Clock accuracy',tests:['clock']}
          ].map(group=><Surface key={group.title} className="px-2 sm:px-3">
            <h3 className="px-3 pt-2 text-sm font-semibold text-muted-foreground">{group.title}</h3>
            <LinkList items={ME_TESTS.filter(test=>group.tests.includes(test)).map(test=>({href:`/${locale}/me/${test}`,name:me[test].name,description:me[test].description,icon:TEST_ICONS[test]}))}/>
          </Surface>)}
        </div>
      </section>

      {info?.ip && (
        <section className="mt-8">
          <h2 className="mb-2.5 px-1 text-lg font-semibold tracking-tight">{t.lookUpIp}</h2>
          <ul className="flex flex-wrap gap-2">
            {OWN_IP_TOOLS.map((tool) => {
              const Icon = TOOL_ICONS[tool];
              return (
                <li key={tool}>
                  <Link href={`/${locale}/lookup/${tool}?q=${encodeURIComponent(info.ip!)}`} className={pill(false)}>
                    <Icon aria-hidden className="size-4" />
                    {lookup.tools[tool].name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="mt-8">
        <More label={t.details}>
          <Row label={t.hostname} mono>{info ? info.hostname ?? <Muted>{info.hostnameFailed ? common.unknown : common.none}</Muted> : missing}</Row>
          <Row label={lookup.ipinfo.network} mono>{info?.network ?? missing}</Row>
          <Row label={t.scope}>{info?.scope ? t.scopes[info.scope] ?? info.scope : missing}</Row>
          <Row label={t.families.preferred}>{info?.family ? `IPv${info.family}` : missing}</Row>
          {trace && (
            <>
              <Row label={me.conn.http} mono>{trace.http}</Row>
              <Row label={me.conn.tls} mono>{[trace.tls, trace.kex].filter(Boolean).join(', ')}</Row>
              <Row label={me.conn.colo}>{coloName(trace.colo, locale)}</Row>
            </>
          )}
        </More>

        <More label={t.clock.title}>
          <Link className="inline-flex min-h-10 items-center text-sm" href={`/${locale}/me/clock`}>{me.clock.name} · NTP →</Link>
          <Row label={t.clock.offset}>
            {clock ? (
              Math.abs(clock.offset) <= clock.margin ? (
                fill(t.clock.accurate, { ms: clock.margin })
              ) : (
                <Status ok={Math.abs(clock.offset) < 2000}>
                  {(Math.abs(clock.offset) / 1000).toFixed(2)} s {clock.offset > 0 ? t.clock.ahead : t.clock.behind} (±{clock.margin} ms)
                </Status>
              )
            ) : (
              missing
            )}
          </Row>
        </More>

        <More label={t.browser.title}>
          {browser ? (
            <>
              <Row label={t.browser.name}>{[browser.browser, browser.system].filter(Boolean).join(' / ') || common.unknown}</Row>
              <Row label={t.browser.userAgent} mono>{browser.userAgent}</Row>
              <Row label={t.browser.languages} mono>{browser.languages}</Row>
              <Row label={t.browser.timezone} mono>{browser.timezone}</Row>
              <Row label={t.browser.screen} mono>{browser.screen}</Row>
              <Row label={t.browser.window} mono>{browser.window}</Row>
              <Row label={t.browser.colours} mono>{browser.colours}</Row>
              <Row label={t.browser.graphics} mono>{browser.graphics ?? common.unknown}</Row>
              <Row label={t.browser.threads} mono>{browser.threads ?? common.unknown}</Row>
              {browser.memory && <Row label={t.browser.memory}>{fill(t.browser.memoryValue, { gb: browser.memory })}</Row>}
              {browser.network && <Row label={t.browser.network} mono>{browser.network}</Row>}
              <Row label={t.browser.touch}>{browser.touchPoints ? fill(t.browser.touchValue, { count: browser.touchPoints }) : common.none}</Row>
              <Row label={t.browser.dark}>{browser.dark ? t.browser.enabled : t.browser.disabled}</Row>
              <Row label={t.browser.lessMotion}>{browser.lessMotion ? t.browser.enabled : t.browser.disabled}</Row>
              <Row label={t.browser.cookies}>{browser.cookies ? t.browser.enabled : t.browser.disabled}</Row>
              <Row label={t.browser.doNotTrack}>{browser.doNotTrack ? t.browser.enabled : t.browser.disabled}</Row>
              <Row label={t.browser.gpc}>{browser.gpc === null ? common.unknown : browser.gpc ? t.browser.enabled : t.browser.disabled}</Row>
              <Footnote>{t.browser.note}</Footnote>
            </>
          ) : (
            <Pending />
          )}
        </More>

        <More label={t.headers.title}>
          {headers?.map(([name, value]) => (
            <Row key={name} label={<span className="font-mono">{name}</span>} mono>
              {value}
            </Row>
          ))}
          {!headers && <Pending />}
        </More>

        <More label={t.cli.title}>
          {[
            ['curl net.aki.sh', t.cli.ip],
            ['curl -4 net.aki.sh', t.cli.v4],
            ['curl -6 net.aki.sh', t.cli.v6],
            ['curl net.aki.sh/api/ip', t.cli.json],
          ].map(([command, label]) => (
            <Row key={command} label={label}>
              <span className="flex items-baseline justify-between gap-3">
                <code className="font-mono">{command}</code>
                <CopyButton text={command} labels={common} />
              </span>
            </Row>
          ))}
        </More>
      </div>
    </>
  );
}
