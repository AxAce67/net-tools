'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import { AGENTS, type Region } from '@/lib/agents';
import { akiDnsSite, leakResolvers, type LeakResolver } from '@/lib/akiDns';
import { providerName } from '@/lib/place';
import { useMyLocation } from './me/useMyLocation';
import { useRegionLatency } from './me/useRegionLatency';
import { Checks, Footnote, Pending, RunButton } from './ui';
import { useKept } from './useKept';
import WorldMap from './WorldMap';

// One button: "is this device using dns.aki.sh?" (the DNS leak lookups,
// then look for our servers among the resolvers that asked), then the
// response time from this browser to each of the three sites. The net agents
// run on the same three servers, so their latency is the resolver's.

type Check = 'failed' | { sites: Region[]; others: string[] };

export default function DnsCheck({ t, regions, locale }: { t: Dictionary['dns']['check']; regions: Record<Region, string>; locale: Locale }) {
  const [running, setRunning] = useKept('dns:running', false);
  const [found, setFound] = useKept<LeakResolver[] | 'failed' | null>('dns:found', null);
  const check: Check | null =
    found === null || found === 'failed'
      ? found
      : {
          sites: [...new Set(found.map((r) => akiDnsSite(r.ip)).filter((s) => s !== null))],
          others: [...new Set(found.filter((r) => !akiDnsSite(r.ip)).map((r) => providerName(r.asn, locale) ?? r.ip))],
        };
  const { results, measure, clear, msOf, nearest } = useRegionLatency();
  const me = useMyLocation();

  async function run() {
    setRunning(true);
    setFound(null);
    clear();
    const resolvers = await leakResolvers();
    setFound(resolvers?.length ? resolvers : 'failed');
    await measure();
    setRunning(false);
  }

  const connected = check && check !== 'failed' ? check.sites : [];
  const label = (region: Region) => {
    const ms = msOf(region);
    return ms === null ? regions[region] : `${regions[region]} ${Math.round(ms)} ms`;
  };

  return (
    <>
      <RunButton onClick={run} running={running && t.running} label={check ? t.again : t.start} />

      {check && (
        <div className="mt-4">
          <Checks
            items={[
              check === 'failed'
                ? { ok: null, label: t.result, value: t.failed }
                : check.sites.length
                  ? { ok: true, label: t.result, value: fill(t.using, { site: listText(locale, check.sites.map((site) => regions[site])) }) }
                  : { ok: false, label: t.result, value: fill(t.notUsing, { dns: listText(locale, check.others) }) },
              ...(check !== 'failed' && check.sites.length && check.others.length ? [{ ok: null, label: t.also, value: listText(locale, check.others) }] : []),
              ...AGENTS.map(({ region }) => {
                const ms = msOf(region);
                return {
                  label: fill(t.latency, { site: regions[region] }),
                  value:
                    results[region] === undefined || results[region] === 'running' ? <Pending className="w-16" /> : ms === null ? t.latencyFailed : (
                      <>
                        <span className="font-mono">{Math.round(ms)} ms</span>
                        {connected.includes(region) && <span className="ml-3 text-muted-foreground">{t.connected}</span>}
                      </>
                    ),
                };
              }),
            ]}
          />
          {nearest && !running && <p className="mt-3 text-sm">{fill(t.nearest, { site: regions[nearest] })}</p>}
          <Footnote>{t.note}</Footnote>
        </div>
      )}
      <div className="mt-5">
        <WorldMap
          points={[...AGENTS.map((a) => ({ lat: a.lat, lon: a.lon, label: label(a.region), kind: connected.includes(a.region) ? ('main' as const) : ('site' as const) })), ...(me ? [{ lat: me.lat, lon: me.lon, label: t.you }] : [])]}
          lines={me ? AGENTS.filter((a) => !connected.length || connected.includes(a.region)).map((a) => ({ points: [[me.lon, me.lat], [a.lon, a.lat]], dashed: !connected.includes(a.region) })) : []}
        />
      </div>
    </>
  );
}
