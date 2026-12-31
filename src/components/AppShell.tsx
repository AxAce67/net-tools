'use client';

import { TOOL_ICONS, GUIDE_ICONS, TEST_ICONS } from './icons';
import { Clock, Star } from 'lucide-react';
import { Runtime } from './Preferences';
import { useFavorites } from './lookup/Favorite';
import { useHistory } from './lookup/HistoryPanel';
import { historyHref } from './lookup/history';
import Link from 'next/link';
import { Dialog } from 'radix-ui';
import { Globe, Activity, Code, EllipsisVertical, Menu, Settings, X, Languages, Moon, Search, Sun, Wifi, Wrench } from 'lucide-react';
import { Suspense, useState, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import type { Entry } from './lookup/ToolFinder';
import { suggestions } from './lookup/suggestions';
import { applyTheme, toggleTheme } from './theme';
import { useKept } from './useKept';

type Nav = Dictionary['nav'];

function useRest(locale: Locale) {
  const pathname = usePathname() ?? `/${locale}`;
  return pathname.replace(/^\/(ja|en)/, '') || '';
}

function LanguageLink({ locale }: { locale: Locale }) {
  const rest = useRest(locale);
  const params = useSearchParams();
  const query = params.toString();
  const router = useRouter();
  const other: Locale = locale === 'ja' ? 'en' : 'ja';
  return (
    <Link
      href={`/${other}${rest}${query ? `?${query}` : ''}`}
      onClick={(event) => {
        if (!location.hash || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        router.replace(event.currentTarget.pathname + event.currentTarget.search + location.hash, { scroll: false });
      }}
      hrefLang={other}
      replace
      scroll={false}
      className="inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-sm text-muted-foreground hover:bg-accent hover:no-underline sm:px-3"
    >
      <Languages aria-hidden className="size-4" />
      <span className="max-sm:sr-only">{other === 'ja' ? '日本語' : 'English'}</span>
    </Link>
  );
}

function ThemeButton({ label }: { label: string }) {
  // Switching the language rebuilds <html>, and the mark on it is lost.
  useLayoutEffect(applyTheme, []);
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className="inline-flex h-10 w-9 sm:w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
    >
      <Moon aria-hidden className="size-4 dark:hidden" />
      <Sun aria-hidden className="hidden size-4 dark:block" />
    </button>
  );
}

function MainNav({ locale, nav, menu = false }: { locale: Locale; nav: Nav; menu?: boolean }) {
  const rest = useRest(locale);
  const items = [
    { href: '', label: nav.connection, icon: Wifi, current: rest === '' || rest.startsWith('/me/') },
    {
      href: '/lookup',
      label: nav.tools,
      icon: Wrench,
      current:
        rest.startsWith('/tools/') ||
        rest.startsWith('/lookup') ||
        ['/dnssec', '/rpki', '/certificate', '/transfer'].includes(rest) ||
        rest === '/subnet' ||
        rest === '/mailheader' ||
        rest.startsWith('/guide/'),
    },
    { href: '/monitor', label: locale === 'ja' ? 'モニター' : 'Monitor', icon: Activity, current: rest.startsWith('/monitor') },
    { href: '/observatory', label: locale === 'ja' ? 'ネット観測' : 'Observatory', icon: Globe, current: rest === '/observatory' },
    { href: '/account', label: locale === 'ja' ? 'アカウント' : 'Account', icon: Settings, current: rest === '/account' },
    { href: '/developers', label: locale === 'ja' ? '開発者向け' : 'Developers', icon: Code, current: rest.startsWith('/developers') },
    { href: '/settings', label: locale === 'ja' ? '設定' : 'Settings', icon: Settings, current: rest === '/settings' },
  ];
  return (
    <nav className={menu ? 'grid gap-1 text-sm' : 'hidden md:flex text-sm gap-1'}>
      {(menu ? items : items.slice(0, 4)).map(({ icon: Icon, ...item }) => (
        <Link
          key={item.href}
          title={item.label}
          href={`/${locale}${item.href}`}
          aria-current={item.current ? 'page' : undefined}
          className={`inline-flex items-center rounded-full hover:no-underline ${menu ? 'h-12 gap-3 px-4' : 'h-10 gap-2 px-2 lg:px-4 max-lg:last:hidden'} ${item.current ? 'bg-secondary font-medium text-secondary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
        >
          <Icon aria-hidden className="size-[18px]" />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

/** The site's sign, as in src/app/icon.svg: a globe under a magnifier. The dn42 pages have joined-up dots and the NTP pages a clock, all in this one blue, in the dark too. */
function Mark() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className="size-7 shrink-0 sm:size-8">
      <circle cx="16" cy="16" r="16" fill="#2459d6" />
      <g stroke="#fff" fill="none" strokeWidth="1.9" strokeLinecap="round">
        <circle cx="14.7" cy="14.7" r="7.2" />
        <ellipse cx="14.7" cy="14.7" rx="3" ry="7.2" />
        <path d="M7.5 14.7h14.4" />
        <path d="m20.2 20.2 4 4" strokeWidth="2.8" />
      </g>
    </svg>
  );
}

/** Look something up from a page that has no search box of its own: opens the first tool for it, or the list of tools. */
function QuickSearch({
  locale,
  label,
  entries,
  close,
}: {
  close: () => void;
  entries: Record<string, Entry>;
  locale: Locale;
  label: string;
}) {
  const router = useRouter();

  const [text, setText] = useKept('quick', '');
  const [active, choose] = useState(-1);
  useEffect(() => {
    if (active >= 0) document.getElementById('quick-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  const pins = useFavorites().filter((id) => entries[id]);
  const recent = useHistory()
    .entries.filter((r) => entries[r.tool])
    .slice(0, 3);
  const matches = suggestions(entries, text.trim(), locale);
  const options = text.trim()
    ? matches.slice(0, 12)
    : [
        ...pins.slice(0, 5).map((id) => entries[id]),
        ...recent.map((r) => ({ ...entries[r.tool], name: entries[r.tool].name + ' · ' + r.query, href: historyHref(locale, r) })),
      ];
  const icons = { ...TOOL_ICONS, ...TEST_ICONS, ...GUIDE_ICONS };
  const ja = locale === 'ja';

  function visit(href: string) {
    setText('');
    choose(-1);
    close();
    router.push(href);
  }
  const [, setView] = useKept('finder:view', 'all');
  const [, setFinder] = useKept('finder', '');

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const query = text.trim();
        const target = options[active] ?? (query ? options[0] : undefined);
        if (target) return visit(target.href);
        setText('');
        setView('all');
        setFinder(query);
        close();
        router.push(`/${locale}/lookup`);
      }}
      className="relative min-w-0 flex-1"
    >
      <Search aria-hidden className="pointer-events-none absolute top-3.5 left-3.5 size-4 text-muted-foreground" />
      <input
        autoFocus
        value={text}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={!!options.length}
        aria-controls="quick-options"
        aria-activedescendant={options[active] ? 'quick-' + active : undefined}
        onBlur={() => choose(-1)}
        onChange={(event) => {
          setText(event.target.value);
          choose(-1);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (options.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            choose(e.key === 'ArrowDown' ? (active + 1) % options.length : active <= 0 ? options.length - 1 : active - 1);
          }
        }}
        placeholder={label}
        aria-label={label}
        enterKeyHint="search"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        className="h-11 w-full rounded-full border border-transparent bg-muted pr-4 pl-10 text-base outline-none placeholder:text-muted-foreground focus:border-primary focus:bg-card focus:ring-1 focus:ring-primary"
      />
      {!text.trim() && (
        <p className="px-3 pt-3 text-xs text-muted-foreground">
          {options.length
            ? ja
              ? 'お気に入り・最近の診断'
              : 'Favorites and recent checks'
            : ja
              ? 'ツール名、ドメイン、IP アドレスで検索'
              : 'Search by tool, domain or IP address'}
        </p>
      )}
      <ul role="listbox" aria-label={label} id="quick-options" hidden={!options.length} className="mt-2 max-h-[50dvh] overflow-auto">
        {options.map((item, i) => {
          const Icon = text.trim() ? icons[item.id] : i < Math.min(5, pins.length) ? Star : Clock;
          return (
            <li
              role="option"
              aria-selected={active === i}
              key={item.id + '-' + i}
              id={'quick-' + i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => visit(item.href)}
              className="flex min-h-11 cursor-pointer items-center rounded-xl px-3 py-2 text-sm [overflow-wrap:anywhere] hover:bg-accent aria-selected:bg-secondary"
            >
              <Icon aria-hidden className="mr-3 size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{item.name}</span>
                {!!text.trim() && <span className="block truncate text-xs text-muted-foreground">{item.description}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      {!!text.trim() && !options.length && (
        <p role="status" className="px-3 pt-3 text-sm text-muted-foreground">
          {locale === 'ja' ? '一致するツールがありません。' : 'No matching tools.'}
        </p>
      )}
      {(!text.trim() || !options.length || matches.length > options.length) && (
        <button
          type="button"
          className="mt-2 w-full rounded-xl px-4 py-3 text-left text-sm text-primary hover:bg-accent"
          onClick={() => {
            setFinder(matches.length ? text.trim() : '');
            setView('all');
            visit('/' + locale + '/lookup');
          }}
        >
          {matches.length > options.length
            ? ja
              ? '全 ' + matches.length + ' 件を見る'
              : 'All ' + matches.length + ' results'
            : ja
              ? 'すべてのツールを見る'
              : 'Browse all tools'}{' '}
          →
        </button>
      )}
    </form>
  );
}

export default function AppShell({
  locale,
  nav,
  footer,
  children,
  entries,
}: {
  entries: Record<string, Entry>;
  locale: Locale;
  nav: Nav;
  footer: ReactNode;
  children: ReactNode;
}) {
  const rest = useRest(locale);
  const ja = locale === 'ja';
  const [panel, open] = useState<'search' | 'menu' | null>(null);
  const back = useRef<HTMLElement | null>(null);
  function launch(mode: 'search' | 'menu') {
    back.current = document.activeElement as HTMLElement;
    open(mode);
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (panel || e.isComposing || e.altKey) return;
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') ||
        (e.key === '/' && rest !== '/lookup' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? ''))
      ) {
        e.preventDefault();
        launch('search');
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [panel, rest]);
  const menuLabel = ja ? 'メニュー' : 'Menu';
  const icon = 'inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent';
  const pins = useFavorites();
  const recent = useHistory().entries.slice(0, 3);
  return (
    <div className="flex min-h-dvh flex-col">
      <button
        type="button"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:rounded-full focus:bg-primary focus:px-5 focus:py-3 focus:text-primary-foreground"
        onClick={() => document.getElementById('main-content')?.focus()}
      >
        {ja ? '本文へ移動' : 'Skip to content'}
      </button>
      {/* A bar that floats over the page. The ground behind its upper half hides what scrolls past above it. */}
      <header className="pointer-events-none sticky top-0 z-30 bg-linear-to-b from-background from-60% to-transparent to-60% px-3 pt-2 sm:px-8 sm:pt-3">
        <div className="pointer-events-auto mx-auto flex h-13 max-w-[68rem] items-center gap-0 rounded-full border border-border bg-card pr-1.5 pl-2.5 whitespace-nowrap sm:h-14 sm:pr-2 sm:pl-3">
          <Link
            href={`/${locale}`}
            aria-label="net.aki.sh"
            className="flex h-10 items-center gap-1.5 pr-1 text-base font-semibold tracking-tight text-foreground hover:no-underline sm:gap-2.5 sm:pr-4 sm:text-lg"
          >
            <Mark />
            <span className="max-[340px]:text-sm">net.aki.sh</span>
          </Link>
          <MainNav locale={locale} nav={nav} />
          <div className="ml-auto flex items-center">
            <button
              type="button"
              aria-label={nav.search}
              title={nav.search + ' (Ctrl / ⌘ K)'}
              className={icon}
              onClick={() => launch('search')}
            >
              <Search className="size-[18px]" />
            </button>
            <ThemeButton label={nav.theme} />
            <Suspense>
              <LanguageLink locale={locale} />
            </Suspense>
            <button
              type="button"
              className={icon}
              onClick={() => launch('menu')}
              aria-expanded={panel === 'menu'}
              aria-label={menuLabel}
            >
              <Menu className="size-5 md:hidden" />
              <EllipsisVertical className="hidden size-5 md:block" />
            </button>
          </div>
        </div>
      </header>
      <Dialog.Root
        open={panel !== null}
        onOpenChange={(v) => {
          if (!v) open(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/35" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              back.current?.focus({ preventScroll: true });
            }}
            className={
              'fixed top-[4.75rem] z-50 max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-3xl bg-card p-3 shadow-xl ' +
              (panel === 'menu' ? 'right-[max(0.75rem,calc(50%-34rem))] w-64' : 'inset-x-3 mx-auto max-w-xl')
            }
          >
            <div className="mb-1 flex items-center justify-between pl-3">
              <Dialog.Title className="font-semibold">{panel === 'menu' ? menuLabel : nav.search}</Dialog.Title>
              <Dialog.Close aria-label={ja ? '閉じる' : 'Close'} className={icon}>
                <X className="size-5" />
              </Dialog.Close>
            </div>
            {panel === 'menu' ? (
              <div
                onClick={(e) => {
                  if ((e.target as Element).closest('a')) open(null);
                }}
              >
                <MainNav locale={locale} nav={nav} menu />
              </div>
            ) : (
              <QuickSearch label={nav.search} locale={locale} entries={entries} close={() => open(null)} />
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Runtime />
      <main
        id="main-content"
        tabIndex={-1}
        className="outline-none mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-12 sm:px-8 sm:pt-5 sm:pb-16"
      >
        {rest === '' && (pins.length > 0 || recent.length > 0) && (
          <div className="mb-4 flex gap-2 overflow-x-auto whitespace-nowrap text-sm">
            {pins.slice(0, 5).map((id) => (
              <Link key={id} className="rounded-full bg-secondary px-4 py-2" href={entries[id].href}>
                ★ {entries[id].name}
              </Link>
            ))}
            {recent.map((r, i) => (
              <Link key={i} className="max-w-56 shrink-0 truncate rounded-full bg-card px-4 py-2" href={historyHref(locale, r)}>
                ↻ {entries[r.tool].name} · {r.query}
              </Link>
            ))}
          </div>
        )}
        {children}
      </main>

      {footer}
    </div>
  );
}
