'use client';
import type { ReactNode } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { CopyButton } from './ui';
import { ChevronDown, Download, FileJson } from 'lucide-react';

export function ResultActions({ json, api, command, meta }: { json: () => string; api: string; command: string; meta?: ReactNode }) {
  const ja = useLocale() === 'ja';
  const copied = ja ? 'コピーしました' : 'Copied';
  return (
    <footer id="result-export" tabIndex={-1} className="mt-5 rounded-3xl bg-card px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="sr-only">{ja ? '結果の共有・出力' : 'Share and export'}</h2>
        <div className="flex flex-wrap items-center gap-1 text-sm [&_button]:my-0">
          <CopyButton text={() => location.href} labels={{ copy: ja ? 'リンクをコピー' : 'Copy link', copied }} />
          <CopyButton text={json} labels={{ copy: ja ? '結果をコピー' : 'Copy result', copied }} />
        </div>
        {meta && <div className="text-xs tabular-nums text-muted-foreground">{meta}</div>}
      </div>
      <details className="group">
        <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1 px-2 text-sm text-primary [&::-webkit-details-marker]:hidden">
          JSON / curl <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
        </summary>
        <div className="flex flex-wrap items-center gap-2 pb-1">
          <a
            className="inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-full bg-background px-3 text-[13px] font-medium hover:bg-accent hover:no-underline"
            href={api}
          >
            <FileJson aria-hidden className="size-4" />
            JSON
          </a>
          <button
            type="button"
            className="max-sm:order-last col-span-2 inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-[13px] font-medium text-primary"
            onClick={() => {
              const url = URL.createObjectURL(new Blob([json()], { type: 'application/json' }));
              const a = document.createElement('a');
              a.href = url;
              a.download = 'net-aki-' + new Date().toISOString().replaceAll(':', '-') + '.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            }}
          >
            <Download aria-hidden className="size-4" />
            {ja ? 'JSON を保存' : 'Save JSON'}
          </button>
          <CopyButton text={command} labels={{ copy: ja ? 'curl をコピー' : 'Copy curl', copied }} />
        </div>
      </details>
    </footer>
  );
}
