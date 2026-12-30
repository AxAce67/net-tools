'use client';

import { Runtime } from './Preferences';
import { useFavorites } from './lookup/Favorite';
import { useHistory } from './lookup/HistoryPanel';
import { historyHref } from './lookup/history';
import Link from 'next/link';
import { cn } from 'cn';
import { Activity, Code, Languages, Moon, Search, Sun, Wifi, Wrench } from 'lucide-react';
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
  const other: Locale = locale === 'ja' ? 'en' : 'ja';
  return (
    <Link
      href={`/${other}${rest}${query ? `?${query}` : ''}`}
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

function MainNav({ locale, nav }: { locale: Locale; nav: Nav }) {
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
    { href: '/monitor', label: locale === 'ja' ? 'モニター' : 'Monitor', icon: Activity, current: rest === '/monitor' },
    { href: '/developers', label: locale === 'ja' ? '開発者向け' : 'Developers', icon: Code, current: rest === '/developers' },
  ];
  return (
    <nav className="flex text-sm sm:gap-1">
      {items.map(({ icon: Icon, ...item }) => (
        <Link
          key={item.href}
          title={item.label}
          href={`/${locale}${item.href}`}
          aria-current={item.current ? 'page' : undefined}
          className={`inline-flex h-10 items-center gap-1.5 rounded-full justify-center max-md:w-10 md:px-2 lg:px-3 hover:no-underline ${item.current ? 'bg-secondary font-medium text-secondary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
        >
          <Icon aria-hidden className="size-[18px]" />
          <span className="max-md:sr-only">{item.label}</span>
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
function QuickSearch({ locale, label, entries }: { entries: Record<string, Entry>; locale: Locale; label: string }) {
  const router = useRouter();
  const box = useRef<HTMLInputElement>(null);
  const [text, setText] = useKept('quick', '');
  const [active, choose] = useState(-1);
  const [focused, focus] = useState(false);
  const options = focused ? suggestions(entries, text.trim(), locale).slice(0, 6) : [];
  function visit(href: string) {
    setText('');
    choose(-1);
    focus(false);
    router.push(href);
  }
  const [, setView] = useKept('finder:view', 'all');
  const [, setFinder] = useKept('finder', '');

  // "/" goes to the box, as on the list of tools.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')
      )
        return;
      if (!box.current?.offsetParent) return; // not shown on a narrow screen
      event.preventDefault();
      box.current.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const query = text.trim();
        const target = options[active] ?? options[0];
        if (target) return visit(target.href);
        setText('');
        setView('all');
        setFinder(query);
        router.push(`/${locale}/lookup`);
      }}
      className="relative ml-auto hidden w-48 xl:block"
    >
      <Search aria-hidden className="pointer-events-none absolute top-3 left-3.5 size-4 text-muted-foreground" />
      <input
        ref={box}
        value={text}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={!!options.length}
        aria-controls="quick-options"
        aria-activedescendant={options[active] ? 'quick-' + active : undefined}
        onFocus={() => focus(true)}
        onBlur={() => {
          focus(false);
          choose(-1);
        }}
        onChange={(event) => {
          setText(event.target.value);
          choose(-1);
          focus(true);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            focus(false);
            choose(-1);
          }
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
        className="h-10 w-full rounded-full border border-transparent bg-muted pr-4 pl-10 text-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:bg-card focus:ring-1 focus:ring-primary"
      />
      <ul
        role="listbox"
        aria-label={label}
        id="quick-options"
        hidden={!options.length}
        className="absolute inset-x-0 top-12 rounded-2xl border bg-card p-2 shadow-lg"
      >
        {options.map((item, i) => (
          <li
            role="option"
            aria-selected={active === i}
            key={item.id}
            id={'quick-' + i}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => visit(item.href)}
            className="cursor-pointer truncate rounded-xl px-3 py-2 text-sm hover:bg-accent aria-selected:bg-secondary"
          >
            {item.name}
          </li>
        ))}
      </ul>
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
  const router = useRouter();
  const [, view] = useKept('finder:view', 'all');
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.altKey) {
        e.preventDefault();
        const quick = document.querySelector<HTMLInputElement>('#quick-options')?.parentElement?.querySelector('input');
        if (quick?.offsetParent) {
          quick.focus();
          quick.select();
          return;
        }
        view('all');
        if (rest !== '/lookup') router.push('/' + locale + '/lookup#finder');
        else document.getElementById('finder')?.focus();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [locale, rest, router, view]);
  const pins = useFavorites();
  const recent = useHistory().entries.slice(0, 3);
  const hasSearch = /^\/(tools|lookup|dnssec|rpki|certificate|transfer|subnet|mailheader|guide)(\/|$)/.test(rest);
  return (
    <div className="flex min-h-dvh flex-col">
      {/* A bar that floats over the page. The ground behind its upper half hides what scrolls past above it. */}
      <header className="pointer-events-none sticky top-0 z-30 bg-linear-to-b from-background from-60% to-transparent to-60% px-3 pt-2 sm:px-8 sm:pt-3">
        <div className="pointer-events-auto mx-auto flex h-13 max-w-[68rem] items-center gap-1 rounded-full border border-border bg-card pr-1.5 pl-2.5 whitespace-nowrap sm:h-14 sm:pr-2 sm:pl-3">
          <Link
            href={`/${locale}`}
            aria-label="net.aki.sh"
            className="flex h-10 items-center gap-2 pr-1 text-[17px] font-semibold tracking-tight text-foreground hover:no-underline sm:gap-2.5 sm:pr-4 sm:text-lg"
          >
            <Mark />
            {/* Where the row is too narrow for it, the sign stands alone. */}
            <span className="max-[466px]:hidden">net.aki.sh</span>
          </Link>
          <MainNav locale={locale} nav={nav} />
          {!hasSearch && <QuickSearch entries={entries} locale={locale} label={nav.search} />}
          <span className={cn('ml-auto flex items-center', !hasSearch && 'xl:ml-1')}>
            <ThemeButton label={nav.theme} />
            <Suspense>
              <LanguageLink locale={locale} />
            </Suspense>
          </span>
        </div>
      </header>

      <Runtime />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-12 sm:px-8 sm:pt-5 sm:pb-16">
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
