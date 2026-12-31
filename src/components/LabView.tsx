'use client';
import { useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { examples, localReport } from '@/lib/labs';
import { domainName } from '@/lib/expiry';
import type { Lab } from './lookup/tools';
import { fetchTool } from './lookup/tools';
import { Card, CopyButton } from './ui';

async function onlineReport(tool: Lab, value: string, ja: boolean) {
  const inputs = value.trim().split(/\s+/);
  const invalid = ja ? '入力形式を確認してください。' : 'Check the input format.';
  const unavailable = ja ? '照会できませんでした。時間をおいて再試行してください。' : 'Request failed. Try again later.';
  if (tool === 'socket') {
    const url = new URL(value);
    if (url.protocol !== 'wss:' || url.username || url.password || url.hash) throw Error(invalid);
    return new Promise<string[]>((resolve, reject) => {
      const start = performance.now(),
        socket = new WebSocket(url);
      const timer = setTimeout(() => {
        socket.close();
        reject(Error(unavailable));
      }, 8000);
      socket.onopen = () => {
        clearTimeout(timer);
        resolve(['WSS · ' + Math.round(performance.now() - start) + ' ms', url.host]);
        socket.close();
      };
      socket.onerror = () => {
        clearTimeout(timer);
        reject(Error(unavailable));
      };
    });
  }
  if (tool === 'asncompare') {
    if (inputs.length !== 2 || !inputs.every((x) => /^AS\d+$/i.test(x))) throw Error(invalid);
    return Promise.all(
      inputs.map(async (x) => {
        const r = await fetchTool('bgp', x);
        if (!r.ok || r.data.kind !== 'asn') return x + ' · ' + unavailable;
        const a = r.data;
        return [
          x,
          a.holder,
          'IPv4 × ' + a.v4.length,
          'IPv6 × ' + a.v6.length,
          '↑ ' + (a.upstreams ?? '—'),
          '↓ ' + (a.downstreams ?? '—'),
        ].join(' · ');
      }),
    );
  }
  if (inputs.length !== (tool === 'dnscompare' ? 2 : 1) || inputs.some((x) => !domainName(x))) throw Error(invalid);
  if (tool === 'bimi' || tool === 'mtasts') {
    const r = await fetchTool('mail', inputs[0]);
    if (!r.ok) throw Error(unavailable);
    const { bimi, mtaSts, tlsRpt } = r.data;
    return tool === 'bimi'
      ? ['default._bimi.' + inputs[0], ...(bimi?.split(';').filter(Boolean) ?? ['—'])]
      : ['MTA-STS · ' + (mtaSts.record ?? '—'), mtaSts.policy ?? '—', 'TLS-RPT · ' + (tlsRpt ?? '—')];
  }
  const sets = await Promise.all(
    inputs.map(async (name) => {
      const r = await fetchTool('dns', name);
      if (!r.ok || r.data.kind !== 'domain') throw Error(unavailable);
      const { records, statuses } = r.data;
      return Object.fromEntries(
        Object.entries(records).map(([type, answers]) => [
          type,
          answers
            ?.map((v) => v.data)
            .sort()
            .join(' · ') || statuses[type],
        ]),
      );
    }),
  );
  if (tool === 'caa')
    return ['CAA · ' + sets[0].CAA, ja ? '親ドメインの継承は別途確認してください。' : 'Check inherited policy separately.'];
  return Object.keys(sets[0]).map(
    (k) => (sets[0][k] === sets[1][k] ? '＝ ' : '≠ ') + k + '\n' + inputs.map((name, i) => name + ' · ' + sets[i][k]).join('\n'),
  );
}
export default function LabView({ tool }: { tool: Lab }) {
  const ja = useLocale() === 'ja',
    online = ['socket', 'caa', 'bimi', 'mtasts', 'dnscompare', 'asncompare'].includes(tool);
  const [value, set] = useState(''),
    [rows, show] = useState<string[]>([]),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const label =
    (
      {
        vlsm: ja ? 'IPv4 CIDR とホスト数（スペース区切り）' : 'IPv4 CIDR and host counts separated by spaces',
        mss: ja ? 'MTU と追加ヘッダー長（バイト）' : 'MTU and overhead in bytes',
        cron: ja ? '分 時 日 月 曜日（UTC）' : 'Minute hour day month weekday (UTC)',
        epoch: 'Unix (s / ms) · ISO 8601 (Z / ±hh:mm)',
        v6split: ja ? 'IPv6 CIDR と分割後の長さ' : 'IPv6 CIDR and new length',
        ipformat: 'IP / 0b… / 0x… / DEC · IPv6 1',
        bdp: ja ? '帯域 (Mbps) RTT (ms) 任意で TCP ウィンドウ (KiB)' : 'Mbps, RTT (ms), optional TCP window (KiB)',
        spf: 'IP / CIDR / v=spf1',
        dmarc: 'none | quarantine | reject · Email / v=DMARC1',
        asncompare: 'AS1 AS2',
        socket: 'wss://',
        dnscompare: 'Domain A · Domain B',
      } as Record<string, string>
    )[tool] || (online ? (ja ? 'ドメイン' : 'Domain') : ja ? '入力' : 'Input');
  function change(v: string) {
    set(v);
    fail('');
    show([]);
  }
  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      <Card>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            fail('');
            show([]);
            try {
              const report = online ? await onlineReport(tool, value, ja) : localReport(tool, value, ja);
              if (!report.length) throw Error(ja ? '該当する項目がありません。' : 'No matching entries.');
              show(report);
            } catch (err) {
              fail(
                err instanceof Error && err.name === 'Error' ? err.message : ja ? '入力内容を確認してください。' : 'Check the input.',
              );
            } finally {
              wait(false);
            }
          }}
        >
          <label className="block text-sm font-medium">
            {label}
            {online || ['cron', 'epoch', 'v6split', 'ipformat', 'vlsm', 'mss', 'bdp'].includes(tool) ? (
              <input
                className="mt-2 block h-12 w-full rounded-2xl border border-input bg-background px-4 font-mono text-base"
                required
                disabled={busy}
                maxLength={1024}
                autoCapitalize="off"
                autoComplete="off"
                spellCheck={false}
                placeholder={examples[tool]}
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            ) : (
              <textarea
                className="mt-2 block w-full rounded-2xl border bg-background p-3 font-mono text-base"
                required
                disabled={busy}
                maxLength={online ? 1024 : 500000}
                spellCheck={false}
                rows={6}
                placeholder={examples[tool]}
                value={value}
                onChange={(e) => change(e.target.value)}
              />
            )}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button disabled={busy || !value.trim()} className="primary-action">
              {busy ? '…' : online ? (ja ? '確認する' : 'Check') : ja ? '実行' : 'Run'}
            </button>
            <button className="tool-action text-primary" type="button" disabled={busy} onClick={() => change(examples[tool])}>
              {ja ? '例を入力' : 'Use example'}
            </button>
            {value && (
              <button className="tool-action text-muted-foreground" type="button" disabled={busy} onClick={() => change('')}>
                {ja ? '消去' : 'Clear'}
              </button>
            )}
          </div>
          {!online && (
            <p className="text-sm text-muted-foreground">
              {ja ? '入力はこのブラウザ内で処理します。' : 'Input stays in this browser.'}
            </p>
          )}
          {error && (
            <p className="text-sm text-bad" role="alert">
              {error}
            </p>
          )}
        </form>
      </Card>
      {rows.length > 0 && (
        <Card
          title={ja ? '結果' : 'Results'}
          aside={<CopyButton text={rows.join('\n')} labels={{ copy: ja ? 'コピー' : 'Copy', copied: ja ? 'コピー済み' : 'Copied' }} />}
        >
          {tool === 'ogp' && (
            <div className="mb-3 rounded-2xl bg-background p-4">
              <strong>{rows.find((x) => x.startsWith('og:title · '))?.slice(11)}</strong>
              <p>{rows.find((x) => x.startsWith('og:description · '))?.slice(17)}</p>
            </div>
          )}
          <div className="max-h-[60vh] overflow-auto">
            {rows.map((row, i) => (
              <p key={i} className="py-2 font-mono text-sm whitespace-pre-wrap">
                {row}
              </p>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
