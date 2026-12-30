'use client';

import { SaveResult } from '../lookup/SavedResults';
import type { Dictionary } from '@/i18n/dictionaries';
import { fill } from '@/i18n/text';
import Link from 'next/link';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS, type Region } from '@/lib/agents';
import { Checks, Footnote, Hero, Pending, RunButton } from '../ui';
import WorldMap from '../WorldMap';
import { useMyLocation } from './useMyLocation';
import { useRegionLatency } from './useRegionLatency';

export default function LatencyTest({ t, regions }: { t: Dictionary['me']['latency']; regions: Record<Region, string> }) {
  const { results, measure, msOf, nearest } = useRegionLatency();
  const locale = useLocale();
  const me = useMyLocation();
  const started = Object.keys(results).length > 0;
  const running = Object.values(results).includes('running');

  const label = (region: Region) => {
    const ms = msOf(region);
    return ms === null ? regions[region] : `${regions[region]} ${Math.round(ms)} ms`;
  };

  return (
    <>
      <RunButton onClick={measure} running={running && t.running} label={started ? t.again : t.start} />
      {started && (
        <div className="mt-5">
          {nearest && !running && <Hero note={`${Math.round(msOf(nearest) ?? 0)} ms`}>{fill(t.nearest, { region: regions[nearest] })}</Hero>}
          <Checks
            items={AGENTS.map(({ region }) => {
              const ms = msOf(region);
              return { label: regions[region], value: results[region] === 'running' ? <Pending className="w-16" /> : ms === null ? t.failed : <span className="font-mono">{Math.round(ms)} ms</span> };
            })}
          />
          {!running && nearest && <SaveResult tool="latency" data={Object.fromEntries(AGENTS.map(({region})=>[region,msOf(region)]))}/>}
          <Footnote>{t.note}</Footnote>
        </div>
      )}
      <div id="clock" className="mt-4 flex scroll-mt-24 flex-wrap gap-x-5 text-sm">
        <Link className="py-2" href={`/${locale}/me/quality`}>{locale === 'ja' ? '回線品質を継続測定' : 'Monitor connection quality'} →</Link>
        <Link className="py-2" href={`/${locale}/me/clock`}>{locale === 'ja' ? '時刻精度を測る' : 'Check clock accuracy'} →</Link>
      </div>
      <div className="mt-6">
        <WorldMap
          points={[...AGENTS.map((a) => ({ lat: a.lat, lon: a.lon, label: label(a.region), kind: 'site' as const })), ...(me ? [{ lat: me.lat, lon: me.lon, label: t.you }] : [])]}
          lines={me ? AGENTS.map((a) => ({ points: [[me.lon, me.lat], [a.lon, a.lat]], dashed: msOf(a.region) === null })) : []}
        />
      </div>
    </>
  );
}
