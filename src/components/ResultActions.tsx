'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { DropdownMenu as Menu } from 'radix-ui';
import { Copy, Download, EllipsisVertical, FileJson, Info, Link2, Share2, Terminal, X } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';

const item =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm text-foreground outline-none data-highlighted:bg-accent hover:no-underline [&_svg]:size-4 [&_svg]:text-muted-foreground';

function Options({ trigger, children, label }: { trigger: ReactNode; children: ReactNode; label: string }) {
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={label} title={label} className="tool-action data-[state=open]:bg-accent">
        {trigger}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          collisionPadding={12}
          className="z-[100] max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-48 overflow-y-auto rounded-2xl border bg-popover p-1.5 shadow-lg"
        >
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function ResultActions({
  json,
  api,
  command,
  receivedAt,
  elapsedMs,
  cache,
}: {
  json: () => string;
  api: string;
  command: string;
  receivedAt: string;
  elapsedMs: number;
  cache?: ReactNode;
}) {
  const locale = useLocale();
  const ja = locale === 'ja';
  const [details, show] = useState(false);
  const [notice, notify] = useState<{ message: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify({ message: ja ? 'コピーしました' : 'Copied' });
    } catch {
      notify({ message: ja ? 'コピーできません。ブラウザの権限を確認してください。' : 'Copy failed. Check clipboard permissions.' });
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([json()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'net-aki-' + receivedAt.replaceAll(':', '-') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const date = new Date(receivedAt);
  const share = ja ? '共有' : 'Share';
  const info = ja ? '測定の詳細' : 'Measurement details';
  return (
    <>
      <div className="ml-auto flex items-center text-muted-foreground">
        <time dateTime={receivedAt} title={date.toLocaleString(locale)} className="mr-1 text-xs tabular-nums sm:mr-3">
          {date.toLocaleTimeString(locale, { hourCycle: 'h23' })}
        </time>
        <Options
          label={share}
          trigger={
            <>
              <Share2 aria-hidden className="size-4" />
              {share}
            </>
          }
        >
          <Menu.Item className={item} onSelect={() => void copy(location.href)}>
            <Link2 aria-hidden />
            {ja ? 'リンクをコピー' : 'Copy link'}
          </Menu.Item>
          <Menu.Item className={item} onSelect={() => void copy(json())}>
            <Copy aria-hidden />
            {ja ? '結果をコピー' : 'Copy result'}
          </Menu.Item>
          <Menu.Item className={item} onSelect={download}>
            <Download aria-hidden />
            {ja ? 'JSON を保存' : 'Save JSON'}
          </Menu.Item>
        </Options>
        <Options label={ja ? 'その他の操作' : 'More options'} trigger={<EllipsisVertical aria-hidden className="size-5" />}>
          <Menu.Item asChild className={item}>
            <a href={api} target="_blank" rel="noopener noreferrer">
              <FileJson aria-hidden />
              {ja ? 'JSON を表示' : 'View JSON'}
            </a>
          </Menu.Item>
          <Menu.Item className={item} onSelect={() => void copy(command)}>
            <Terminal aria-hidden />
            {ja ? 'curl をコピー' : 'Copy curl'}
          </Menu.Item>
          <Menu.Item className={item} onSelect={() => show(!details)}>
            <Info aria-hidden />
            {info}
          </Menu.Item>
        </Options>
      </div>
      {details && (
        <div
          role="region"
          aria-label={info}
          className="mb-2 flex w-full items-center justify-between gap-2 rounded-2xl bg-card pl-4 pr-1 text-sm"
        >
          <div className="flex flex-wrap gap-x-4 py-2 tabular-nums">
            <span>
              {ja ? '受信' : 'Received'} {date.toLocaleString(locale)}
            </span>
            <span>{elapsedMs} ms</span>
            {cache}
          </div>
          <button
            type="button"
            className="tool-action shrink-0"
            aria-label={ja ? '詳細を閉じる' : 'Close details'}
            onClick={() => show(false)}
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      )}
      <div
        role="status"
        className="pointer-events-none fixed bottom-20 left-1/2 z-[110] w-max max-w-[90vw] -translate-x-1/2 rounded-2xl bg-foreground px-4 py-3 text-sm text-background shadow-md empty:hidden"
      >
        {notice?.message}
      </div>
    </>
  );
}
