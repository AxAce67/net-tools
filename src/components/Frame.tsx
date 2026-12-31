'use client';

import { search } from './lookup/finder';
import { Search, Star } from 'lucide-react';
import { Favorite, useFavorites } from './lookup/Favorite';
import Link from 'next/link';
import { kindOf } from '@/lib/query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from 'cn';
import { Dialog } from 'radix-ui';
import { useLocale } from '@/i18n/useLocale';
import { useKept } from './useKept';
import { readingTips } from '@/i18n/readingTips';
import { CircleHelp, LayoutGrid, X, ChevronDown, type LucideIcon } from 'lucide-react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { TEST_ICONS, TOOL_ICONS } from './icons';
import { TOOL_GROUPS, isUtility, toolsFor, isExtraTool, type ExtraTool } from './lookup/tools';
import { ME_TESTS } from './me/tests';

// The frame of a tool's or test's page: its name on top, and the way to the
// others beside it (a wide screen) or behind one button (a phone), so that
// nothing but the search box stands between the visitor and the answer.

type Item = {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  current: boolean;
  /** Cannot look up what is being looked at. */ faded?: boolean;
};
type Group = { key: string; title?: string; items: Item[] };

function GroupLinks({ group, close }: { group: Group; close?: () => void }) {
  return (
    <ul className={close && !group.title ? 'grid grid-cols-2 gap-1 sm:grid-cols-3' : ''}>
      {group.items.map(({ icon: Icon, ...item }) => (
        <li key={item.key} className="min-w-0">
          <Link
            href={item.href}
            onClick={(event) => {
              if (item.current && (close || item.key === 'rpki')) event.preventDefault();
              close?.();
            }}
            aria-current={item.current ? 'page' : undefined}
            className={cn(
              'flex items-center rounded-2xl text-sm leading-snug hover:no-underline focus-visible:-outline-offset-2',
              close ? 'min-h-11 gap-2 px-2 py-2' : 'min-h-9 gap-2.5 px-3 py-1.5',
              item.current
                ? 'bg-secondary font-semibold text-secondary-foreground'
                : ['hover:bg-accent', item.faded ? 'text-muted-foreground' : 'text-foreground'],
            )}
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{item.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const scrollPositions = new Map<string, number>();
function Sidebar({ groups, menu, close }: { groups: Group[]; menu: string; close?: () => void }) {
  const ja = useLocale() === 'ja';
  const [term, filter] = useState('');
  const [pinned, only] = useState(false);
  const pins = useFavorites();
  const items = groups.flatMap((g) => g.items);
  const filtered = term.trim()
    ? search(
        items.map((i) => ({ ...i, id: i.key, name: i.label, description: '' })),
        term,
      )
    : items;
  const shown = pinned ? filtered.filter((i) => pins.includes(i.key)) : filtered;
  const searching = pinned || !!term.trim();
  const label = ja ? '絞り込み' : 'Filter';
  const favorite = ja ? 'お気に入り' : 'Favorites';

  const nav = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useKept<string[]>('nav:collapsed', []);
  const section = groups[0]?.key;
  const selected = groups.flatMap((g) => g.items).find((item) => item.current)?.key;
  useEffect(() => {
    const node = nav.current;
    if (!node) return;
    if (searching) {
      node.scrollTop = 0;
      return;
    }
    node.scrollTop = scrollPositions.get(section) ?? 0;
    const reveal = () => {
      const current = node.querySelector('[aria-current="page"]');
      if (!current || !node.clientHeight) return;
      const box = node.getBoundingClientRect(),
        active = current.getBoundingClientRect();
      // Align automatic scrolling to a whole row, leaving free scrolling untouched.
      const top = node.scrollTop;
      const offset = active.top - box.top + top;
      const target = active.bottom > box.bottom - 8 || active.top < box.top
        ? offset - (node.clientHeight - active.height) / 2
        : top;
      const desired = Math.max(0, Math.min(target, node.scrollHeight - node.clientHeight));
      if (desired === 0) {
        node.scrollTop = 0;
        return;
      }
      const rows = Array.from(node.querySelectorAll('button, a'));
      const starts = rows.map(row => row.getBoundingClientRect().top - box.top + top);
      const aligned = starts.findLast(y => y <= desired + 0.5 && y <= offset);
      node.scrollTop = Math.max(aligned ?? 0, offset + active.height - node.clientHeight);
    };
    reveal();
    window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, [selected, collapsed, section, searching, term, pinned]);
  return (
    <div
      className={
        close
          ? 'flex min-h-0 flex-col'
          : 'sticky top-20 -ml-3 -mt-1 flex max-h-[calc(100dvh-5.5rem)] flex-col self-start max-lg:hidden'
      }
    >
      <div className="flex items-center gap-1 pb-2 pl-1 pr-1">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-card px-3 ring-1 ring-inset ring-border focus-within:ring-2 focus-within:ring-primary">
          <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none lg:text-sm"
            aria-label={menu + ' · ' + label}
            placeholder={label}
            value={term}
            onChange={(e) => filter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                nav.current?.querySelector('a')?.click();
              }
            }}
          />
        </label>
        <button
          type="button"
          className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent aria-pressed:bg-secondary aria-pressed:text-primary"
          aria-pressed={pinned}
          title={favorite}
          aria-label={favorite}
          onClick={() => only(!pinned)}
        >
          <Star className="size-[18px]" fill={pinned ? 'currentColor' : 'none'} />
        </button>
      </div>
      <nav
        ref={nav}
        onScroll={(e) => {
          if (!searching && !close) scrollPositions.set(section, e.currentTarget.scrollTop);
        }}
        aria-label={menu}
        className={'min-h-0 overflow-y-auto overscroll-contain py-1 pr-1 [scrollbar-width:thin] ' + (close ? 'max-h-[55dvh]' : '')}
      >
        {searching ? (
          shown.length ? (
            <GroupLinks group={{ key: 'results', items: shown, title: menu }} close={close} />
          ) : (
            <p role="status" className="px-3 py-4 text-sm text-muted-foreground">
              {pinned && !term
                ? ja
                  ? '☆ でツールを追加できます。'
                  : 'Star a tool to add it here.'
                : ja
                  ? '該当する項目がありません。'
                  : 'No matches.'}
            </p>
          )
        ) : (
          groups.map((group) => {
            const current = group.items.some((i) => i.current);
            const expanded = current || !collapsed.includes(group.key);
            return (
              <div key={group.key} className="mb-2">
                {group.title && (
                  <button
                    type="button"
                    className="flex min-h-8 w-full items-center justify-between rounded-xl px-3 text-[13px] font-medium text-muted-foreground enabled:hover:bg-accent disabled:cursor-default"
                    disabled={current}
                    aria-expanded={expanded}
                    onClick={() => setCollapsed((prev) => (expanded ? [...prev, group.key] : prev.filter((key) => key !== group.key)))}
                  >
                    {group.title}
                    {!current && <ChevronDown aria-hidden className={cn('size-4', !expanded && '-rotate-90')} />}
                  </button>
                )}
                {expanded && <GroupLinks group={group} close={close} />}
              </div>
            );
          })
        )}
      </nav>
    </div>
  );
}

function Sheet({
  title,
  trigger,
  children,
  mobile = false,
}: {
  title: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
  mobile?: boolean;
}) {
  const ja = useLocale() === 'ja';
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!mobile || !open) return;
    const resize = () => {
      if (window.matchMedia('(min-width: 64rem)').matches) setOpen(false);
    };
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [mobile, open]);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label={title}
        className={cn(
          'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full text-sm hover:bg-accent',
          mobile ? 'h-10 bg-card px-3 font-medium text-primary lg:hidden' : 'size-9 text-muted-foreground',
        )}
      >
        {trigger}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] max-w-xl flex-col rounded-t-3xl bg-card text-foreground shadow-xl sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:rounded-3xl"
        >
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close
              className="flex size-10 items-center justify-center rounded-full bg-background hover:bg-accent"
              aria-label={ja ? '閉じる' : 'Close'}
            >
              <X aria-hidden className="size-5" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {children(() => setOpen(false))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MobileIndex() {
  const ja = useLocale() === 'ja';
  const [visible, show] = useState(false);
  const [items, set] = useState<HTMLElement[]>([]);
  useEffect(() => {
    const update = () =>
      show(
        window.scrollY > window.innerHeight * 0.65 &&
          (document.querySelector('main')?.getBoundingClientRect().bottom ?? 0) > window.innerHeight - 80,
      );
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  if (!visible) return null;
  return (
    <div className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 flex items-center rounded-full border bg-card shadow-lg lg:hidden">
      <button
        type="button"
        className="size-11 rounded-full text-lg text-primary"
        aria-label={ja ? '先頭へ' : 'Back to top'}
        onClick={() => window.scrollTo(0, 0)}
      >
        ↑
      </button>
      <div
        onClickCapture={() =>
          set(
            Array.from(document.querySelectorAll<HTMLElement>('#tool-body h2, #tool-body details.group > summary')).filter(
              (el) => el.offsetHeight > 0,
            ),
          )
        }
      >
        <Sheet
          mobile
          title={ja ? '目次' : 'Contents'}
          trigger={
            <>
              <LayoutGrid aria-hidden className="size-4" />
              {ja ? '目次' : 'Contents'}
            </>
          }
        >
          {(close) => (
            <>
              {!items.length && (
                <p className="p-3">{ja ? '見出しがありません。' : 'No headings.'}</p>
              )}
              {items.map((el, i) => (
                <button
                  key={i}
                  className="block min-h-11 w-full truncate rounded-xl px-3 text-left hover:bg-accent"
                  onClick={() => {
                    close();
                    if (el.parentElement instanceof HTMLDetailsElement) el.parentElement.open = true;
                    requestAnimationFrame(() => {
                      el.style.scrollMarginTop = '6rem';
                      el.scrollIntoView();
                    });
                  }}
                >
                  {el.querySelector('span')?.textContent || el.textContent}
                </button>
              ))}
            </>
          )}
        </Sheet>
      </div>
    </div>
  );
}

function Frame({
  title,
  lead,
  answering = false,
  menu,
  groups,
  children,
}: {
  title: string;
  lead: string;
  answering?: boolean;
  menu: string;
  groups: Group[];
  children: ReactNode;
}) {
  const ja = useLocale() === 'ja';
  const active = groups.flatMap((g) => g.items).find((item) => item.current);
  const tips = active ? readingTips[active.key] : undefined;
  return (
    <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
      <Sidebar groups={groups} menu={menu} />
      <div className="min-w-0">
        <div className="mb-3">
          <div className="flex items-center justify-between gap-1">
            <div className="flex min-w-0 items-center gap-1">
              <h1 className="page-title min-w-0">{title}</h1>
              {active && <Favorite id={active.key} name={active.label} />}
              {tips && (
                <Sheet title={ja ? '結果の見方' : 'Reading the results'} trigger={<CircleHelp aria-hidden className="size-[18px]" />}>
                  {() => (
                    <div className="px-2">
                      <p className="mb-4 text-sm text-muted-foreground">
                        {title} · {lead}
                      </p>
                      <dl className="space-y-4">
                        {tips.map(([term, jp, en]) => (
                          <div key={term}>
                            <dt className="font-semibold">{term}</dt>
                            <dd className="mt-1 text-[15px]">{ja ? jp : en}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </Sheet>
              )}
            </div>
            <Sheet
              mobile
              title={menu}
              trigger={
                <>
                  <LayoutGrid aria-hidden className="size-4" />
                  <span className="max-[479px]:sr-only">{menu}</span>
                </>
              }
            >
              {(close) => <Sidebar groups={groups} menu={menu} close={close} />}
            </Sheet>
          </div>
          <p className={cn('page-lead', answering && 'hidden')}>{lead}</p>
        </div>
        <div id="tool-body">{children}</div>
        <MobileIndex />
      </div>
    </div>
  );
}

type AnyTool = keyof typeof TOOL_ICONS;
export type ToolNames = Record<ExtraTool, string>;

type ToolFrameProps = {
  tool: AnyTool;
  query?: string;
  title: string;
  lead: string;
  t: Dictionary['lookup'];
  names: ToolNames;
  locale: Locale;
  children: ReactNode;
};

// Keep the static frame available while the browser reads the submitted target.
export function ToolFrame(props: ToolFrameProps) {
  const frame = <ToolLayout {...props} />;
  if (!['delegation', 'resolvers', 'dnssec', 'rpki'].includes(props.tool)) return frame;
  return <Suspense fallback={frame}><QueryFrame {...props} /></Suspense>;
}

function QueryFrame(props: ToolFrameProps) {
  const params = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  const kind = kindOf(q);
  const valid = props.tool === 'rpki' ? kind === 'ip' || kind === 'cidr' : kind === 'domain';
  return <ToolLayout {...props} query={valid ? q : ''} />;
}

/** Other tools keep the same target where they can look it up. */
function ToolLayout({ tool, query = '', title, lead, t, names, locale, children }: ToolFrameProps) {
  const fitting: AnyTool[] = query ? toolsFor(query) : [];
  const kind = kindOf(query);
  if (kind === 'domain') fitting.push('dnssec', 'resolvers', 'delegation', 'idn', 'expiry');
  if (kind === 'ip' || kind === 'cidr') fitting.push('rpki');
  const groups = TOOL_GROUPS.map((group) => ({
    key: group.id,
    title: t.finder.groups[group.id],
    items: group.tools.map((id) => ({
      key: id,
      label: isExtraTool(id) ? names[id] : t.tools[id].name,
      icon: TOOL_ICONS[id],
      href: `/${locale}/${isUtility(id) ? 'tools/' : isExtraTool(id) ? '' : 'lookup/'}${id}${fitting.includes(id) ? `?q=${encodeURIComponent(query)}` : ''}`,
      current: id === tool,
      faded: !!query && !fitting.includes(id),
    })),
  }));
  return (
    <Frame title={title} lead={lead} answering={!!query} menu={t.otherTools} groups={groups}>
      {children}
    </Frame>
  );
}

/** The page of one test of the visitor's own connection. */
export function TestFrame({
  test,
  t,
  locale,
  children,
}: {
  test: (typeof ME_TESTS)[number];
  t: Dictionary['me'];
  locale: Locale;
  children: ReactNode;
}) {
  const items = ME_TESTS.map((id) => ({
    key: id,
    label: t[id].name,
    icon: TEST_ICONS[id],
    href: `/${locale}/me/${id}`,
    current: id === test,
  }));
  return (
    <Frame title={t[test].name} lead={t[test].description} menu={t.otherTests} groups={[{ key: 'tests', items }]}>
      {children}
    </Frame>
  );
}
