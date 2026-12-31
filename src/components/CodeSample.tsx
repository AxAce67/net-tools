'use client';
import { useState } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { CopyButton } from './ui';
function Highlight({ text }: { text: string }) {
  return text.split(/("(?:[^"\\]|\\.)*"|'[^']*'|\b(?:const|await|import|curl|true|false|null|\d+)\b)/g).map((value, i) =>
    i % 2 ? (
      <span key={i} className={/^['"]/.test(value) ? 'text-good' : 'text-primary'}>
        {value}
      </span>
    ) : (
      value
    ),
  );
}
function Branch({ data, depth = 0 }: { data: unknown; depth?: number }) {
  const [visible, more] = useState(40);
  if (!data || typeof data !== 'object') return <Highlight text={JSON.stringify(data)} />;
  const array = Array.isArray(data),
    items = Object.entries(data);
  const left = array ? '[' : '{',
    right = array ? ']' : '}';
  if (!items.length)
    return (
      <>
        {left}
        {right}
      </>
    );
  return (
    <details className="inline-block max-w-full align-top [overflow-wrap:anywhere]" open={depth < 2}>
      <summary className="cursor-pointer text-muted-foreground hover:text-primary">
        {left} … {right} ({items.length})
      </summary>
      <div className="pl-3">
        {items.slice(0, visible).map(([k, v]) => (
          <div key={k} className="py-0.5">
            <span className="text-primary">{array ? k : JSON.stringify(k)}</span>
            {' : '}
            <Branch data={v} depth={depth + 1} />
          </div>
        ))}
        {visible < items.length && (
          <button type="button" className="p-2 text-primary" onClick={() => more(visible + 40)}>
            + {Math.min(40, items.length - visible)} …
          </button>
        )}
      </div>
    </details>
  );
}
export function CodeSample({ code, title, json }: { code: string; title: string; json?: unknown }) {
  const ja = useLocale() === 'ja';
  const [raw, toggle] = useState(false);
  return (
    <div className="min-w-0 rounded-2xl bg-background p-3 sm:p-4">
      <div className="mb-1 -mt-1 flex min-h-11 flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <span className="mr-auto font-medium">{title}</span>
        {json !== undefined && (
          <button className="tool-action text-primary" type="button" onClick={() => toggle(!raw)}>
            {raw ? (ja ? 'ツリー' : 'Tree') : ja ? 'プレーン表示' : 'Raw'}
          </button>
        )}
        <CopyButton small text={code} labels={{ copy: ja ? 'コピー' : 'Copy', copied: ja ? 'コピー済み' : 'Copied' }} />
      </div>
      <div className="max-h-96 overflow-auto font-mono text-[13px] leading-6 [overflow-wrap:normal]" tabIndex={0}>
        {json !== undefined && !raw ? (
          <Branch data={json} />
        ) : (
          <pre className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            <Highlight text={code} />
          </pre>
        )}
      </div>
    </div>
  );
}
