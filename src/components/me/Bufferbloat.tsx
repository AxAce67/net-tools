'use client';
import { useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { Card, Footnote, pill } from '../ui';
import type { loadedLatency } from './monitor';

export default function Bufferbloat({ rows, edge }: { rows: ReturnType<typeof loadedLatency>; edge: boolean }) {
  const ja = useLocale() === 'ja';
  const [tail, select] = useState(false);
  const labels = ja ? ['無負荷', 'ダウンロード中', 'アップロード中'] : ['Idle', 'Downloading', 'Uploading'];
  const metric = tail ? 'p95' : 'median';
  const max = Math.max(1, ...rows.map((r) => r[metric] ?? 0));
  const base = rows[0][metric] ?? 0;
  return (
    <Card title="Bufferbloat">
      <div className="my-2 flex flex-wrap gap-2">
        {[false, true].map((v) => (
          <button key={String(v)} className={pill(v === tail, true)} aria-pressed={v === tail} onClick={() => select(v)}>
            {v ? 'P95' : ja ? '中央値' : 'Median'}
          </button>
        ))}
      </div>
      {rows.map((r, i) => {
        const value = r[metric],
          delta = tail ? r.tail : r.added;
        return (
          <div key={i} className="py-2 text-sm">
            <div className="flex flex-wrap justify-between gap-1 tabular-nums">
              <span>
                {labels[i]} <span className="text-xs text-muted-foreground">n={r.count}</span>
              </span>
              <span>
                {value === null ? '—' : value.toFixed(1) + ' ms'}{' '}
                {delta !== null && <strong className="text-primary">(+{delta.toFixed(1)} ms)</strong>}
              </span>
            </div>
            <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="flex h-full">
                <span className="bg-primary" style={{ width: (100 * ((value ?? 0) - (delta ?? 0))) / max + '%' }} />
                <span className="bg-amber-500" style={{ width: (100 * (delta ?? 0)) / max + '%' }} />
              </div>
              <span className="absolute inset-y-0 border-l border-foreground" style={{ left: (100 * base) / max + '%' }} />
            </div>
          </div>
        );
      })}
      <Footnote>
        {ja
          ? 'オレンジは無負荷時からの増加分です。各区間で 3 回以上応答があった場合に比較します。P95 は応答の 95% が収まる時間です。'
          : 'Amber shows the increase over idle. Comparisons need at least three responses in each phase. P95 covers 95% of samples.'}{' '}
        {edge
          ? ja
            ? '遅延は Cloudflare 経由で測定。'
            : 'Latency measured via Cloudflare.'
          : ja
            ? '遅延は速度測定と同じ拠点で測定。'
            : 'Latency measured at the transfer endpoint.'}
      </Footnote>
    </Card>
  );
}
