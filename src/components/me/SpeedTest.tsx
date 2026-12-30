'use client';

import { SaveResult } from '../lookup/SavedResults';
import Link from 'next/link';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { loadedLatency } from './monitor';
import Bufferbloat from './Bufferbloat';
import { fill, withNote } from '@/i18n/text';
import { agentOf, AGENTS, type Region } from '@/lib/agents';
import { Card, Checks, ErrorBox, Footnote, Pending, pill, RunButton } from '../ui';
import { useKept } from '../useKept';
import { download, jitter, latency, packetLoss, sampleLatency, upload } from './net';
import { rateUses, type Rating } from './quality';
import WorldMap from '../WorldMap';
import { useMyLocation } from './useMyLocation';

type Phase = 'idle' | 'latency' | 'loss' | 'download' | 'upload' | 'done' | 'failed';

export default function SpeedTest({
  t,
  regions,
  locale,
}: {
  t: Dictionary['me']['speed'];
  regions: Record<Region, string>;
  locale: Locale;
}) {
  const [preferred]=useKept<Region>('default:region','jp');const [override,setRegion]=useKept<Region|null>('speed:region',null);const region=override??preferred;
  type Speed = { region: Region; down: number | null; up: number | null };
  const [last, setLast] = useKept<Speed | null>('speed:last', null);
  const [, setRate] = useKept('transfer:rate', '100');
  const [, setSpeed] = useKept('transfer:speed', 'Mbps');
  const [previous, setPrevious] = useKept<Speed | null>('speed:previous', null);
  const server = agentOf(region);
  const me = useMyLocation();
  const [phase, setPhase] = useKept<Phase>('speed:phase', 'idle');
  const [ping, setPing] = useKept<number | null>('speed:ping', null);
  const [down, setDown] = useKept<number | null>('speed:down', null);
  const [up, setUp] = useKept<number | null>('speed:up', null);
  // Round trips while idle, during the download and during the upload.
  const [edge, setEdge] = useKept('speed:edge', false);
  const [delay, setDelay] = useKept<{ idle: number[]; down: number[]; up: number[] }>('speed:delay', { idle: [], down: [], up: [] });
  const [loss, setLoss] = useKept<number | null>('speed:loss', null);
  const busy = phase === 'latency' || phase === 'loss' || phase === 'download' || phase === 'upload';

  async function run() {
    const base = server.publicUrl;
    setPing(null);
    setDown(null);
    setUp(null);
    setDelay({ idle: [], down: [], up: [] });
    setLoss(null);
    setPhase('latency');
    const ms = await latency(base);
    if (ms === null) {
      setPhase('failed');
      return;
    }
    setPing(ms);
    // Round trips on a separate connection (Cloudflare in front of this site;
    // the agent itself when that is not there), idle and then under load.
    const probe = (await fetch('/cdn-cgi/trace', { cache: 'no-store', signal: AbortSignal.timeout(3000) })
      .then((r) => r.ok)
      .catch(() => false))
      ? '/cdn-cgi/trace'
      : `${base}/ping`;
    setEdge(probe.startsWith('/'));
    const idleSampler = sampleLatency(probe);
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    const idle = await idleSampler.stop();
    setDelay((d) => ({ ...d, idle }));
    // Packet loss over UDP (only when the TURN relay is configured; skipped otherwise).
    setPhase('loss');
    setLoss(await packetLoss(500, 10, AbortSignal.timeout(20000)).catch(() => null));
    setPhase('download');
    const downSampler = sampleLatency(probe);
    const gotDown = await download(base, setDown);
    setDown(gotDown);
    const downDelay = await downSampler.stop();
    setDelay((d) => ({ ...d, down: downDelay }));
    setPhase('upload');
    const upSampler = sampleLatency(probe);
    const gotUp = await upload(base, setUp);
    setUp(gotUp);
    const upDelay = await upSampler.stop();
    setDelay((d) => ({ ...d, up: upDelay }));
    if (gotDown !== null || gotUp !== null) {
      setPrevious(last);
      setLast({ region, down: gotDown, up: gotUp });
    }
    setPhase(gotDown === null && gotUp === null ? 'failed' : 'done');
  }

  // How much the round trip grows while the line is full.
  const profile = loadedLatency(delay.idle, down !== null && down > 0 ? delay.down : [], up !== null && up > 0 ? delay.up : []);
  const addedDown = profile[1].added,
    addedUp = profile[2].added;
  const worst = addedDown === null || addedUp === null ? null : Math.max(addedDown, addedUp);
  const shake = jitter(delay.idle);
  const ms = (value: number | null) => (value === null ? '—' : `${Math.round(value)}`);
  const uses =
    phase === 'done' && down !== null && up !== null ? rateUses({ down, up, latency: ping, jitter: shake, bloat: worst, loss }) : null;
  const usageRow = (label: string, rating: Rating | undefined) => ({
    ok: rating ? (rating.grade === 'great' || rating.grade === 'good' ? true : rating.grade === 'fair' ? null : false) : undefined,
    label,
    value: rating ? withNote(locale, t.grades[rating.grade], rating.reason && t.reasons[rating.reason]) : '—',
  });

  return (
    <>
      <p className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground max-sm:w-full">{t.server}</span>
        {AGENTS.map((agent) => (
          <button
            key={agent.region}
            type="button"
            disabled={busy}
            onClick={() => {
              if (agent.region !== region) {
                setRegion(agent.region);
                setPhase('idle');
              }
            }}
            aria-pressed={agent.region === region}
            className={pill(agent.region === region)}
          >
            {regions[agent.region]}
          </button>
        ))}
      </p>
      {phase === 'idle' && (
        <p className="my-3 text-sm text-muted-foreground">
          {locale === 'ja'
            ? '測定中は大量のデータ通信が発生します。従量制回線ではご注意ください。'
            : 'This test transfers substantial data. Check your data allowance before starting.'}
        </p>
      )}
      <RunButton onClick={run} running={busy && t.phases[phase]} label={phase === 'idle' ? t.start : t.again} />

      {phase !== 'idle' && (
        <div className="mt-5">
          {phase === 'failed' ? (
            <ErrorBox message={t.failed} />
          ) : (
            <>
              <dl className="mb-3 grid grid-cols-2 gap-3">
                {(
                  [
                    [t.download, down, phase === 'download'],
                    [t.upload, up, phase === 'upload'],
                  ] as const
                ).map(([label, value, active]) => (
                  <div key={label} className="rounded-lg bg-card p-5 sm:p-6">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
                      {value === null ? (
                        active ? (
                          <Pending className="h-9 w-24 sm:h-11" />
                        ) : (
                          '—'
                        )
                      ) : value >= 100 ? (
                        value.toFixed(0)
                      ) : (
                        value.toFixed(1)
                      )}
                      <span className="ml-1.5 text-base font-normal tracking-normal text-muted-foreground">Mbps</span>
                    </dd>
                  </div>
                ))}
              </dl>
              <Checks
                items={[
                  {
                    label: t.ping,
                    value: ping === null ? <Pending className="w-16" /> : <span className="font-mono">{Math.round(ping)} ms</span>,
                  },
                  {
                    label: t.jitter,
                    value:
                      shake === null ? (
                        phase === 'done' ? (
                          '—'
                        ) : (
                          <Pending className="w-16" />
                        )
                      ) : (
                        <span className="font-mono">{shake.toFixed(1)} ms</span>
                      ),
                  },
                  ...(loss !== null
                    ? [
                        {
                          ok: loss < 0.5 ? true : loss < 2 ? null : false,
                          label: t.loss,
                          value: <span className="font-mono">{loss.toFixed(1)} %</span>,
                        },
                      ]
                    : []),
                  {
                    ok: phase === 'done' ? (worst === null ? 'info' : worst < 30 ? true : worst < 100 ? null : false) : 'pending',
                    label: t.loaded,
                    value:
                      phase !== 'done' ? (
                        <Pending />
                      ) : (
                        <>
                          {worst === null ? '—' : worst < 30 ? t.bloatGood : worst < 100 ? t.bloatWarn : t.bloatBad}
                          <span className="block font-mono text-sm text-muted-foreground">
                            {worst === null
                              ? locale === 'ja'
                                ? '比較に必要な応答が不足しています。'
                                : 'Insufficient samples for comparison.'
                              : fill(t.loadedValue, { down: ms(addedDown), up: ms(addedUp) })}
                          </span>
                        </>
                      ),
                  },
                ]}
              />
            </>
          )}
          {phase === 'done' && <Bufferbloat rows={profile} edge={edge} />}
          {uses && (
            <div className="mt-5">
              <Card title={t.usesTitle}>
                <Checks
                  items={[
                    usageRow(t.uses.streaming, uses.streaming),
                    usageRow(t.uses.gaming, uses.gaming),
                    usageRow(t.uses.calls, uses.calls),
                  ]}
                />
              </Card>
            </div>
          )}
          {phase === 'done' && (
            <div className="my-3 text-sm">
              {previous && (
                <p className="mb-2 text-muted-foreground">
                  {locale === 'ja' ? '前回' : 'Previous'} · {regions[previous.region]} · ↓ {previous.down?.toFixed(1) ?? '—'} / ↑{' '}
                  {previous.up?.toFixed(1) ?? '—'} Mbps
                </p>
              )}
              <Link
                href={`/${locale}/transfer`}
                onClick={() => {
                  const rate = down || up;
                  if (rate && rate > 0) {
                    setRate(String(rate));
                    setSpeed('Mbps');
                  }
                }}
              >
                {locale === 'ja' ? 'この速度で転送時間を計算' : 'Calculate transfer time at this speed'} →
              </Link>
            </div>
          )}
          {phase === 'done' && last && (
            <SaveResult
              tool="speed"
              query={last.region}
              data={{ ...last, ping, jitter: shake, loss, addedDown, addedUp, profile, edge }}
            />
          )}
          <Footnote>{t.note}</Footnote>
        </div>
      )}
      <div className="mt-6">
        <WorldMap
          points={[
            { lat: server.lat, lon: server.lon, label: regions[region], kind: 'site' },
            ...(me ? [{ lat: me.lat, lon: me.lon, label: t.you }] : []),
          ]}
          lines={
            me
              ? [
                  {
                    points: [
                      [me.lon, me.lat],
                      [server.lon, server.lat],
                    ],
                    dashed: !busy && phase !== 'done',
                  },
                ]
              : []
          }
        />
      </div>
    </>
  );
}
