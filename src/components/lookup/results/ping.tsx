'use client';

import { useSearchParams } from 'next/navigation';
import { fill } from '@/i18n/text';
import { AGENTS } from '@/lib/agents';
import { average, routeMap } from '@/lib/routeMap';
import type { PingData, RouteData } from '@/lib/server/measure';
import { Button } from '../../shadcn/button';
import { Card, Checks, ErrorBox, Footnote, Hero, Loading, Table } from '../../ui';
import WorldMap from '../../WorldMap';
import { useKept } from '../../useKept';
import { fetchTool } from '../tools';
import Choice from './Choice';
import { ToolLink, type ResultProps } from './shared';
import World from './World';

type RouteState = { status: 'idle' } | { status: 'loading' } | { status: 'error'; error: string } | { status: 'done'; results: RouteData['results'] };

export function PingResult({ data, t, common, locale }: ResultProps<PingData>) {
  const m = t.measure;
  const family = useSearchParams().get('family') ?? '';
  const [route, setRoute] = useKept<RouteState>(`route:${data.host}:${family}`, { status: 'idle' });

  async function loadRoute() {
    setRoute({ status: 'loading' });
    const result = await fetchTool<RouteData>('/api/measure?kind=route', data.host, family ? { family } : {});
    setRoute(result.ok ? { status: 'done', results: result.data.results } : { status: 'error', error: result.error });
  }

  const traced = route.status === 'done' ? route.results : null;
  const map = routeMap(data.results, traced);
  const addresses = [...new Set(data.results.flatMap((r) => (r.address ? [r.address] : [])))];

  const replies = data.results.flatMap((r) => {
    const avg = average(r.times);
    return avg === null ? [] : [{ avg, region: r.region }];
  });
  const measured = data.results.filter((r) => !r.error).length;
  const fastest = replies.length ? replies.reduce((a, b) => (b.avg < a.avg ? b : a)) : null;

  return (
    <>
      <Choice name="family" current={family} options={[{ value: '', label: m.auto }, { value: '4', label: 'IPv4' }, { value: '6', label: 'IPv6' }]} />
      {measured ? (
        <Hero
          tone={!replies.length ? 'bad' : replies.length < measured ? 'warn' : 'good'}
          note={fastest ? fill(m.fastest, { region: common.regions[fastest.region], ms: fastest.avg.toFixed(1) }) : m.silent}
        >
          {!replies.length ? m.reachNone : replies.length < measured ? m.reachSome : replies.length < AGENTS.length ? m.reachMeasured : m.reachAll}
        </Hero>
      ) : (
        <Hero tone="warn">{m.failed}</Hero>
      )}
      <Checks
        items={data.results.map((r) => {
          const avg = average(r.times);
          return {
            ok: r.error ? ('info' as const) : r.received === r.sent ? true : r.received ? null : false,
            label: common.regions[r.region],
            hint: r.via && fill(m.standIn, { network: r.via }),
            value: r.error ? (t.errors[r.error] ?? m.failed) : avg === null ? m.noReply : (
              <>
                <span className="font-mono">{avg.toFixed(1)} ms</span>
                <span className="block text-sm text-muted-foreground">
                  {addresses.length > 1 && r.address && <span className="block"><ToolLink tool="ipinfo" q={r.address} /></span>}
                  {[`${m.min} ${Math.min(...r.times!).toFixed(1)}`, `${m.max} ${Math.max(...r.times!).toFixed(1)}`, fill(m.received, { received: r.received ?? 0, sent: r.sent ?? 0 })].join(' / ')}
                </span>
              </>
            ),
          };
        })}
      />
      {addresses.length > 1 ? (
        <Footnote>{m.targets}</Footnote>
      ) : addresses.length === 1 && (
        <Footnote>
          {fill(m.target, { address: '' })}
          <ToolLink tool="ipinfo" q={addresses[0]} />
        </Footnote>
      )}

      <div className="mt-4">
        {(route.status === 'idle' || route.status === 'error') && (
          <Button type="button" variant="outline" onClick={loadRoute} className="h-11 rounded-full bg-card px-6 shadow-none">
            {m.showRoute}
          </Button>
        )}
        {route.status === 'error' && (
          <div className="mt-4">
            <ErrorBox message={t.errors[route.error] ?? m.failed} />
          </div>
        )}
        {route.status === 'loading' && <Loading label={m.routeRunning} />}
      </div>

      <div className="mt-4">
        <WorldMap
          points={[
            ...AGENTS.map((a) => ({ lat: a.lat, lon: a.lon, label: common.regions[a.region], kind: 'site' as const })),
            ...map.targets.map((target) => ({ lat: target.lat, lon: target.lon, label: map.targets.length > 1 ? undefined : data.host })),
            ...map.hops.map((hop) => ({ ...hop, kind: 'hop' as const })),
          ]}
          lines={map.lines}
        />
        <p className="mt-2 px-1 text-[13px] text-muted-foreground">
          {traced ? m.mapRoute : map.lines.length ? m.mapStraight : m.mapNoLines}
          {traced && map.dropped && ` ${m.mapDropped}`}
        </p>
      </div>

      <World kind="ping" host={data.host} extra={family ? { family } : {}} t={t} locale={locale} />

      <div className="mt-8">
        {traced?.map((r) => (
          <Card key={r.region} title={`${m.routeFrom} ${common.regions[r.region]}`}>
            {r.error || !r.hubs ? (
              <p className="py-2 text-sm">{t.errors[r.error ?? ''] ?? m.failed}</p>
            ) : (
              <Table
                columns={['#', m.hopHost, m.loss, 'ms']}
                rows={r.hubs.map((h) => [String(h.hop), h.host ? <ToolLink key="h" tool="ipinfo" q={h.host} /> : '???', `${Math.round(h.loss)}%`, h.loss === 100 ? '—' : h.avg.toFixed(1)])}
                mono={[1]}
                nowrap={[0, 2, 3]}
              />
            )}
            {r.via && <Footnote>{fill(m.standIn, { network: r.via })}</Footnote>}
          </Card>
        ))}
      </div>
    </>
  );
}
