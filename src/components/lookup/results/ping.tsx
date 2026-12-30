'use client';

import { useState } from 'react';
import type {Progress} from '@/lib/progress';
import RegionProgress from '../RegionProgress';
import { MtuPanel } from './Insights';
import { DualStack, Series } from './Series';

import { useSearchParams } from 'next/navigation';
import { fill } from '@/i18n/text';
import { pingStats, pingVerdict } from '@/lib/verdicts';
import RegionStatusPanel from './RegionStatusPanel';
import { AGENTS, type Region } from '@/lib/agents';
import { average, routeMap } from '@/lib/routeMap';
import type { PingData, RouteData } from '@/lib/server/measure';
import { Card, pill, ErrorBox, Footnote, Hero, More, RunButton, Table } from '../../ui';
import WorldMap from '../../WorldMap';
import { useKept } from '../../useKept';
import { fetchTool } from '../tools';
import Choice from './Choice';
import { ToolLink, type ResultProps } from './shared';
import World from './World';

type RouteState = { status: 'idle' } | { status: 'loading';progress?:Progress[] } | { status: 'error'; error: string } | { status: 'done'; results: RouteData['results'] };

export function PingResult({ data, t, common, locale }: ResultProps<PingData>) {
  const m = t.measure;
  const family = useSearchParams().get('family') ?? '';
  const [route, setRoute] = useKept<RouteState>(`route:${data.host}:${family}`, { status: 'idle' });

  async function loadRoute() {
    setRoute({ status: 'loading' });
    const result = await fetchTool('route', data.host, family ? { family } : {},row=>setRoute(prev=>prev.status==='loading'?{...prev,progress:[...prev.progress??[],row]}:prev));
    setRoute(result.ok ? { status: 'done', results: result.data.results } : { status: 'error', error: result.error });
  }

  const traced = route.status === 'done' ? route.results : null;
  const [region, setRegion] = useState<Region>();
  const sites = AGENTS.filter((a) => !region || a.region === region);
  const map = routeMap(data.results, traced, region);
  const ja = locale === 'ja';
  const addresses = [...new Set(data.results.flatMap((r) => (r.address ? [r.address] : [])))];

  const averages = data.results.map((r) => average(r.times));
  const scale = Math.max(...averages.map((ms) => ms ?? 0));
  const verdict = pingVerdict(data.results, m, common.regions);

  return (
    <>
      <Choice
        name="family"
        current={family}
        options={[
          { value: '', label: m.auto },
          { value: '4', label: 'IPv4' },
          { value: '6', label: 'IPv6' },
        ]}
      />
      <Hero tone={verdict.tone} note={verdict.note}>
        {verdict.headline}
      </Hero>
      <Card>
        <div className="flex justify-between gap-2 pt-3 text-xs text-muted-foreground">
          <span>{m.mean}</span>
          <span>{m.loss}</span>
        </div>
        <ul className="divide-y divide-border">
          {data.results.map((r, i) => {
            const avg = averages[i];
            return (
              <li key={r.region} className="py-3 text-sm tabular-nums">
                <div className="flex items-baseline justify-between gap-2">
                  <strong className="font-medium">{common.regions[r.region]}</strong>
                  {r.error ? (
                    <span className="text-muted-foreground">{t.errors[r.error] ?? m.failed}</span>
                  ) : (
                    <>
                      <span className="ml-auto font-mono">{avg === null ? m.noReply : avg.toFixed(2) + ' ms'}</span>
                      <span className={`w-14 text-right ${r.lossPct ? 'font-semibold text-warn' : 'text-muted-foreground'}`}>{r.lossPct}%</span>
                    </>
                  )}
                </div>
                {avg !== null && (
                  <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: scale ? (100 * avg) / scale + '%' : '0%' }} />
                  </div>
                )}
                {addresses.length > 1 && r.address && (
                  <span className="mt-1 block text-xs">
                    <ToolLink tool="ipinfo" q={r.address} />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </Card>
      {data.results.some((r) => !r.error) && (
        <More label={m.samples}>
          {data.results.map(
            (r) =>
              !r.error && (
                <div key={r.region} className="border-b border-border py-3 text-sm last:border-0">
                  <strong>{common.regions[r.region]}</strong>
                  {!!r.times?.length && <p className="my-1 font-mono text-xs">{r.times.join(' · ')} ms</p>}
                  <p className="text-muted-foreground">{pingStats(r, m).join(common.sep)}</p>
                </div>
              ),
          )}
          <Footnote>{m.jitterNote}</Footnote>
        </More>
      )}
      <nav className="mt-2 flex flex-wrap gap-x-5 px-1 text-sm" aria-label={ja ? '結果内の移動' : 'Jump to results'}>
        <a className="py-2" href="#routes">{ja ? '地図と経路' : 'Map and route'}</a>
        <a className="py-2" href="#measurements">{ja ? '連続 Ping・MTR・追加測定' : 'Live ping, MTR and more'}</a>
      </nav>
      <section id="routes" className="mt-3 scroll-mt-24 space-y-3">
        <h2 className="px-1 text-lg font-semibold">{ja ? '測定拠点と経路' : 'Locations and routes'}</h2>
        <div role="group" aria-label={ja ? '測定拠点' : 'Measurement location'} className="flex flex-wrap gap-1.5">
          {[undefined, ...AGENTS.map((a) => a.region)].map((id) => (
            <button
              key={id ?? 'all'}
              type="button"
              aria-pressed={region === id}
              className={pill(region === id) + ' max-sm:px-2.5'}
              onClick={() => setRegion(id)}
            >
              {id ? common.regions[id] : ja ? '全拠点' : 'All'}
            </button>
          ))}
        </div>
        {addresses.length > 1 ? (
          <Footnote>{m.targets}</Footnote>
        ) : (
          addresses.length === 1 && (
            <Footnote>
              {fill(m.target, { address: '' })}
              <ToolLink tool="ipinfo" q={addresses[0]} />
            </Footnote>
          )
        )}

        {(route.status === 'idle' || route.status === 'error' || traced?.some((r) => r.error)) && (
          <RunButton extra onClick={loadRoute} running={false} label={m.showRoute} />
        )}
        {route.status === 'error' && (
          <div className="mt-4">
            <ErrorBox message={t.errors[route.error] ?? m.failed} />
          </div>
        )}
        {route.status === 'loading' && <RegionProgress rows={route.progress??[]} common={common} t={t}/>}

        <div className="mt-4">
          <WorldMap
            points={[
              ...sites.map((a) => ({ lat: a.lat, lon: a.lon, label: common.regions[a.region], kind: 'site' as const })),
              ...map.targets.map((target) => ({ lat: target.lat, lon: target.lon, label: map.targets.length > 1 ? undefined : data.host })),
              ...map.hops.map((hop) => ({ ...hop, kind: 'hop' as const })),
            ]}
            lines={map.lines}
          />
          <p className="mt-2 px-1 text-[13px] text-muted-foreground">
            {traced
              ? map.lines.length
                ? m.mapRoute
                : ja
                  ? '経路を描ける位置情報がありません。'
                  : 'No route locations to connect.'
              : map.lines.length
                ? m.mapStraight
                : m.mapNoLines}
            {traced && map.dropped && ` ${m.mapDropped}`}
          </p>
        </div>
      </section>

      {traced && (
        <div className="mt-5">
          {traced
            .filter((r) => !region || r.region === region)
            .map((r) => (
              <Card key={r.region} title={`${m.routeFrom} ${common.regions[r.region]}`}>
                {r.error || !r.hubs ? (
                  <p className="py-2 text-sm">{t.errors[r.error ?? ''] ?? m.failed}</p>
                ) : (
                  <Table
                    columns={['#', m.hopHost, 'ASN / ISP', m.loss, 'ms', m.min, m.max]}
                    rows={r.hubs.map((h) => [
                      String(h.hop),
                      h.host ? <ToolLink key="h" tool="ipinfo" q={h.host} /> : '—',
                      h.asn ? (
                        <span key="as">
                          <ToolLink tool="bgp" q={'AS' + h.asn.number} /> {h.asn.org}
                        </span>
                      ) : (
                        '—'
                      ),
                      `${Math.round(h.loss)}%`,
                      h.loss === 100 ? '—' : h.avg.toFixed(1),
                      h.loss === 100 ? '—' : h.best,
                      h.loss === 100 ? '—' : h.worst,
                    ])}
                    mono={[1]}
                    nowrap={[0, 3, 4]}
                  />
                )}
              </Card>
            ))}
        </div>
      )}
      <section id="measurements" className="mt-5 scroll-mt-24">
        <h2 className="px-1 text-lg font-semibold">{ja ? '追加測定' : 'Additional measurements'}</h2>
        <Series
          key={family + data.host}
          host={data.host}
          family={family}
          common={common}
          onRoute={(r) => setRoute({ status: 'done', results: r.results })}
        />
        <DualStack host={data.host} common={common} />
        <MtuPanel host={data.host} family={family} common={common} />
        <World kind="ping" host={data.host} extra={family ? { family } : {}} t={t} locale={locale} />
      </section>
      <RegionStatusPanel t={t} common={common} locale={locale} />
    </>
  );
}
