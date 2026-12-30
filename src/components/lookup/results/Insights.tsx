'use client';

import { useState, type ReactNode } from 'react';
import { useLocale } from '@/i18n/useLocale';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Insights } from '@/lib/server/insights';
import { bestClockReading, clockSample } from '@/lib/measurement';
import { ErrorBox, Footnote, More, Row, RunButton, Table } from '../../ui';
import { ToolLink } from './shared';

type Common = Dictionary['common'];
type Kind = keyof Insights;

function Panel<K extends Kind>({
  kind,
  title,
  host = '',
  family = '',
  note,
  children,
}: {
  kind: K;
  title: string;
  host?: string;
  family?: string;
  note: string;
  children: (data: Insights[K], start: number, end: number) => ReactNode;
}) {
  const ja = useLocale() === 'ja';
  const [state, setState] = useState<{ data: Insights[K]; start: number; end: number } | 'busy' | 'failed' | null>(null);
  async function run() {
    setState('busy');
    const signal = AbortSignal.timeout(22000);
    async function read() {
      const start = Date.now();
      const res = await fetch('/api/insights?' + new URLSearchParams({ kind, q: host, family }), { cache: 'no-store', signal });
      if (!res.ok) throw Error();
      return { data: (await res.json()) as Insights[K], start, end: Date.now() };
    }
    try {
      const first = await read();
      if (kind !== 'clock') return setState(first);
      // Only this branch has server timestamps. Reuse the cached NTP sample.
      type ClockReading = typeof first & { data: Insights['clock'] };
      const readings = [first] as ClockReading[];
      while (readings.length < 3 && readings[0].data.sample) {
        const next = await read().catch(() => null);
        if (!next) break;
        readings.push(next as ClockReading);
      }
      setState(bestClockReading(readings) ?? first);
    } catch {
      setState('failed');
    }
  }
  return (
    <More label={title}>
      <Footnote>{note}</Footnote>
      <div className="my-3">
        <RunButton extra running={state === 'busy' && (ja ? '測定中' : 'Measuring')} onClick={run} label={ja ? '測定する' : 'Measure'} />
      </div>
      {state === 'failed' ? (
        <ErrorBox message={ja ? '測定できませんでした。' : 'Measurement unavailable.'} />
      ) : (
        state && state !== 'busy' && children(state.data, state.start, state.end)
      )}
    </More>
  );
}

export function ResolverPanel({ host }: { host: string }) {
  const ja = useLocale() === 'ja';
  return (
    <Panel
      kind="dns"
      host={host}
      title={ja ? 'DNS 応答速度を比較' : 'Compare DNS response times'}
      note={
        ja
          ? 'サーバーから各 DoH に A を3回照会します。通信時間を含む中央値と最後の回答を表示します。AD はリゾルバーの検証済みフラグです。'
          : 'Three A queries per DoH provider from our server. Median includes transport. Last answer and resolver AD flag shown.'
      }
    >
      {(rows) =>
        rows.map((r) => (
          <Row key={r.resolver} label={r.resolver}>
            <strong>{r.median === null ? '—' : r.median + ' ms'}</strong> · {r.samples.length}/3
            <div className="text-xs text-muted-foreground">
              {r.samples.join(' / ')} {r.samples.length ? 'ms' : ''}
            </div>
            {r.last && (
              <div className="break-all font-mono text-xs">
                {r.last.status} · AD={Number(r.last.ad)} · {r.last.addresses.join(', ')}
              </div>
            )}
          </Row>
        ))
      }
    </Panel>
  );
}

export function ProtocolPanel({ host }: { host: string }) {
  const ja = useLocale() === 'ja';
  return (
    <Panel
      kind="protocols"
      host={host}
      title="HTTP/2 · HTTP/3 (QUIC) · TTFB"
      note={
        ja
          ? '最終ホストの HTTPS / に TCP で GET、QUIC で HEAD を送信。TTFB は接続を含み、名前解決を除きます。失敗だけでは非対応と判断できません。'
          : 'HTTPS root of the final host. GET over TCP and HEAD over QUIC. TTFB includes connection but excludes DNS. Failure does not prove lack of support.'
      }
    >
      {({ address, tcp, quic }) => (
        <>
          <Row label="IP" mono>
            {address}
          </Row>
          {(
            [
              ['TCP', tcp],
              ['QUIC', quic],
            ] as const
          ).map(([key, r]) => (
            <Row label={key} key={key}>
              {r ? (
                <>
                  {r.version} · {r.status} · {r.tls}
                  <br />
                  TTFB {r.ttfb < 0 ? '—' : r.ttfb + ' ms'}
                </>
              ) : ja ? (
                '応答を確認できません'
              ) : (
                'No verified response'
              )}
            </Row>
          ))}
          {tcp?.plain && tcp.gzip && (
            <Row label="gzip">
              {tcp.plain} → {tcp.gzip} B ({Math.round((100 * tcp.gzip) / tcp.plain)}%)
            </Row>
          )}
        </>
      )}
    </Panel>
  );
}

export function RegionalWeb({ host, common }: { host: string; common: Common }) {
  const ja = useLocale() === 'ja';
  return (
    <Panel
      kind="regions"
      host={host}
      title={ja ? '3拠点の HTTPS・TLS' : 'Regional HTTPS and TLS'}
      note={
        ja
          ? '各拠点から HTTPS / に HEAD を送信し、証明書を検証します。時刻は証明書の期限です。'
          : 'Verified HEAD to the HTTPS root from each agent. Dates show certificate expiry.'
      }
    >
      {(rows) =>
        rows.map((r) => (
          <Row key={r.region} label={common.regions[r.region]}>
            {r.error ? (
              common.unknown + ' (' + r.error + ')'
            ) : (
              <>
                {r.address} · {r.status} · {r.ms} ms
                <br />
                {r.tls} · {r.expires}
              </>
            )}
          </Row>
        ))
      }
    </Panel>
  );
}

export function MtuPanel({ host, family, common }: { host: string; family: string; common: Common }) {
  const ja = useLocale() === 'ja';
  return (
    <Panel
      kind="mtu"
      host={host}
      family={family}
      title={ja ? '経路 MTU の目安' : 'Path MTU samples'}
      note={
        ja
          ? '各拠点から 1280・1400・1492・1500 B を分割禁止で送信。応答したサイズは下限の目安です。無応答だけでは判定できません。'
          : 'Unfragmented probes from each region at 1280, 1400, 1492 and 1500 B. Replies show lower bounds only. Silence is inconclusive.'
      }
    >
      {(rows) =>
        rows.map((r) => (
          <Row key={r.region} label={common.regions[r.region]}>
            {r.error ? common.unknown + ' (' + r.error + ')' : r.replies?.length ? r.replies.join(' · ') + ' B' : common.unknown}
            <br />
            {r.address}
          </Row>
        ))
      }
    </Panel>
  );
}

export function PathsPanel({ ip }: { ip: string }) {
  const ja = useLocale() === 'ja';
  return (
    <Panel
      kind="paths"
      host={ip}
      title={'AS-PATH · ' + ip}
      note={
        ja
          ? 'RIPE RIS で現在のプレフィックスを観測した経路の上位5件。括弧内は観測数。直近の正時・1日前・7日前を比較します。'
          : 'Top five observed paths to the current prefix in RIPE RIS, with counts. Latest hour, one day and seven days earlier.'
      }
    >
      {(rows) =>
        rows.map((r) => (
          <Row key={r.timestamp} label={new Date(r.timestamp * 1000).toLocaleString(ja ? 'ja' : 'en')}>
            {r.prefix}
            {!r.paths
              ? ' —'
              : !r.paths.length
                ? ja
                  ? ' 観測なし'
                  : ' No observations'
                : r.paths.map(({ path, count }) => (
                    <div className="py-1 text-sm" key={path.join(',')}>
                      {path.map((asn, i) => (
                        <span key={i}>
                          {i > 0 && ' → '}
                          <ToolLink tool="bgp" q={'AS' + asn} />
                        </span>
                      ))}{' '}
                      ({count})
                    </div>
                  ))}
          </Row>
        ))
      }
    </Panel>
  );
}

export function ClockPanel() {
  const ja = useLocale() === 'ja';
  return (
    <Panel
      kind="clock"
      title={ja ? '時刻のずれ・NTP' : 'Clock offset and NTP'}
      note={
        ja
          ? '最大 3 回測り、往復時間が最短の結果から端末と大阪のサーバーの時差を推定します。プラスはサーバーの時計が進んでいることを示します。'
          : 'Estimated difference from Osaka using the shortest of up to three round trips. Positive means the server is ahead.'
      }
    >
      {(r, start, end) => {
        const local = clockSample(start, r.start, r.end, end);
        return (
          <>
            <Table
              columns={[ja ? '比較先' : 'Clocks', ja ? '時差' : 'Offset', 'RTT']}
              rows={[
                [ja ? '端末 → サーバー' : 'Browser → server', local ? local.offset + ' ms' : '—', local ? local.delay + ' ms' : '—'],
              ]}
            />
            <Row label={r.server}>
              {r.sample
                ? `Stratum ${r.sample.stratum} · RTT ${r.sample.delay} ms`
                : ja ? 'NTP の応答を確認できませんでした' : 'No valid NTP reply'}
            </Row>
            <Footnote>{ja ? '本番環境では NTP が Web と同じホストで稼働しています。応答の確認用で、時計の正確さは検証できません。' : 'In production, NTP runs on the same host. This checks availability, not independent time accuracy.'}</Footnote>
          </>
        );
      }}
    </Panel>
  );
}
