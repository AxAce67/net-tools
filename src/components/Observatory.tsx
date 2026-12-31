'use client';
import { useEffect, useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { AGENTS, type Region } from '@/lib/agents';
import type { Observation } from '@/lib/server/monitor/observe';
import WorldMap from './WorldMap';
import { Badge, Card, PageHeader } from './ui';
import PageTabs from './PageTabs';

const muted = 'text-sm leading-6 text-muted-foreground';
const ms = (n?: number | null) => (n == null ? '—' : n + ' ms');
export default function Observatory() {
  const locale = useLocale(),
    ja = locale === 'ja';
  const [rows, set] = useState<Observation[]>(),
    [failed, error] = useState(false),
    [origin, from] = useState('jp'),
    [stale, warn] = useState(false);
  const names = ja ? { jp: '大阪', us: 'フェニックス', sg: 'シンガポール' } : { jp: 'Osaka', us: 'Phoenix', sg: 'Singapore' };
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const response = await fetch('/api/observations', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (live) {
          set(data);
          error(false);
          warn(data.length > 0 && Date.now() - Date.parse(data[0].at) > 660000);
        }
      } catch {
        if (live) error(true);
      }
    }
    void load();
    const timer = setInterval(load, 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const latest = rows?.[0];
  const point = (id: Region): [number, number] => {
    const a = AGENTS.find((a) => a.region === id)!;
    return [a.lon, a.lat];
  };
  const links = latest?.links.filter((r) => r.from === origin) || [];
  return (
    <div className="space-y-4">
      <PageHeader title={ja ? 'インターネット観測' : 'Internet observatory'} />
      <p className={muted}>
        {ja ? '3拠点で5分ごとに観測。時刻は端末の現地時間です。' : 'Measured every five minutes. Times are local to your device.'}{' '}
        {latest && new Date(latest.at).toLocaleString(locale)}
      </p>
      {(stale || failed) && (
        <p role="status" className="rounded-2xl bg-muted p-4 text-warn">
          {ja ? '最新の観測を確認できません。' : 'Current observations are unavailable.'}
        </p>
      )}
      {!latest && !failed && (
        <div role="status" className="grid min-h-48 place-items-center rounded-3xl bg-card">
          {!rows ? (ja ? '読み込み中…' : 'Loading…') : ja ? '最初の観測を待っています。' : 'Waiting for the first sample.'}
        </div>
      )}
      {latest && rows && (
        <>
          <Card title={ja ? '拠点間の往復時間' : 'Inter-region latency'}>
            <PageTabs
              label={ja ? '測定元' : 'From'}
              items={AGENTS.map((a) => ({ id: a.region, name: names[a.region] }))}
              value={origin}
              onChange={from}
            />
            <WorldMap
              points={AGENTS.map((a) => ({
                ...a,
                kind: a.region === origin ? 'main' : 'site',
                label: names[a.region] + (a.region === origin ? '' : ' · ' + ms(links.find((r) => r.to === a.region)?.ms)),
              }))}
              lines={links.map((r) => ({ points: [point(r.from), point(r.to)], dashed: r.ms == null }))}
            />
            <div className="grid gap-5 py-4 sm:grid-cols-2">
              {links.map((link) => {
                const history = rows
                  .slice()
                  .reverse()
                  .map((row) => ({ at: row.at, ms: row.links.find((r) => r.from === link.from && r.to === link.to)?.ms }));
                const max = Math.max(1, ...history.map((r) => r.ms || 0));
                return (
                  <div key={link.to} className="min-w-0">
                    <h3 className="flex flex-wrap justify-between gap-2 font-medium">
                      {names[link.from]} → {names[link.to]}
                      <span className="tabular-nums">{ms(link.ms)}</span>
                    </h3>
                    <p className={muted}>
                      {ja ? '損失率 ' : 'Loss '}
                      {link.loss == null ? '—' : link.loss + '%'}
                    </p>
                    <div className="mt-2 flex h-16 items-end gap-px">
                      {history.map((h) => (
                        <span
                          key={h.at}
                          title={new Date(h.at).toLocaleString(locale) + ' · ' + ms(h.ms)}
                          className={'min-w-0 max-w-3 flex-1 rounded-t-sm ' + (h.ms == null ? 'bg-border' : 'bg-primary/80')}
                          style={{ height: Math.max(5, ((h.ms ?? 0) * 100) / max) + '%' }}
                        />
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(history[0].at).toLocaleTimeString(locale)} – {new Date(latest.at).toLocaleTimeString(locale)} ·{' '}
                      {history.length}
                      {ja ? ' 回' : ' samples'}
                    </p>
                  </div>
                );
              })}
            </div>
            <p className={muted}>
              {ja
                ? '直近24時間の観測順。線は拠点間の接続を示します。破線・グレー・「—」は応答時間のデータがありません。'
                : 'Samples from the last 24 hours. Lines connect regions. Gray bars, dashes and dashed lines mean no latency reading.'}
            </p>
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title={ja ? 'IPv4 と IPv6' : 'IPv4 and IPv6'}>
              <p className={muted}>Ping · one.one.one.one</p>
              <table className="mt-3 w-full text-left text-sm tabular-nums">
                <thead>
                  <tr>
                    <th>{ja ? '測定元' : 'From'}</th>
                    <th>IPv4</th>
                    <th>IPv6</th>
                  </tr>
                </thead>
                <tbody>
                  {AGENTS.map((a) => (
                    <tr key={a.region}>
                      <td className="py-3">{names[a.region]}</td>
                      {latest.families.map((f) => (
                        <td key={f.family}>{ms(f.rows.find((r) => r.region === a.region)?.ms)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
            <Card title={ja ? '公開DNSの応答時間' : 'Public DNS latency'}>
              <p className={muted}>{ja ? '大阪からの単発測定' : 'One sample from Osaka'} · DoH</p>
              {latest.dns
                .slice()
                .sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity))
                .map((r) => (
                  <div key={r.name} className="mt-4 flex justify-between text-sm capitalize">
                    {r.name}
                    <span className="tabular-nums normal-case">{ms(r.ms)}</span>
                  </div>
                ))}
            </Card>
          </div>
          <Card title={ja ? '主要サイトの応答' : 'Website reachability'}>
            <p className={muted}>
              {ja
                ? 'HTTPSで確認し、2拠点以上の一致で判定します。各サービスの公式発表とは異なる場合があります。'
                : 'HTTPS checks require two matching results. These are independent measurements.'}
            </p>
            {latest.services.map((s) => {
              const changes = rows.filter((r, i) => {
                const v = r.services.find((x) => x.host === s.host);
                return v?.state === 'down' && rows[i + 1]?.services.find((x) => x.host === s.host)?.state === 'up';
              });
              return (
                <div key={s.host} className="mt-5">
                  <div className="flex flex-wrap justify-between gap-2 font-medium">
                    {s.host}
                    <Badge tone={s.state === 'unknown' ? 'neutral' : s.state === 'up' ? 'good' : 'bad'}>
                      {s.state === 'unknown'
                        ? ja
                          ? '判定保留'
                          : 'Unknown'
                        : s.state === 'up'
                          ? ja
                            ? '応答あり'
                            : 'Up'
                          : ja
                            ? '応答異常'
                            : 'Down'}{' '}
                      · {s.success}/3
                    </Badge>
                  </div>
                  <div className="my-2 flex gap-px">
                    {rows
                      .slice()
                      .reverse()
                      .map((r) => {
                        const state = r.services.find((x) => x.host === s.host)?.state;
                        return (
                          <span
                            key={r.at}
                            className={
                              'h-4 min-w-0 max-w-4 flex-1 rounded-sm ' +
                              (state === 'up' ? 'bg-good' : state === 'down' ? 'bg-bad' : 'bg-border')
                            }
                            title={new Date(r.at).toLocaleString(locale) + ' · ' + (state || '—')}
                          />
                        );
                      })}
                  </div>
                  {changes.length > 0 && (
                    <details>
                      <summary className={muted}>
                        {ja ? '応答異常への変化' : 'Down transitions'} · {changes.length}
                      </summary>
                      {changes.map((r) => (
                        <p key={r.at}>{new Date(r.at).toLocaleString(locale)}</p>
                      ))}
                    </details>
                  )}
                </div>
              );
            })}
          </Card>
          <Card title={ja ? 'NTP 時刻差' : 'Clock offsets'}>
            <p className={muted}>{ja ? '大阪の時計を基準にした推定値です。' : 'Estimated relative to Osaka.'}</p>
            {latest.clocks.map((c) => (
              <p key={c.server} className="mt-3 flex justify-between gap-2 text-sm">
                {c.server}
                <span>{ms(c.sample?.offset)}</span>
              </p>
            ))}
          </Card>
        </>
      )}
    </div>
  );
}
