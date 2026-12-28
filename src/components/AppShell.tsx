'use client';

import Link from 'next/link';
import { Languages, Moon, Sun, Wifi, Wrench } from 'lucide-react';
import { Suspense, useLayoutEffect, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { applyTheme, toggleTheme } from './theme';

// Two places only: "your connection" (what the Internet sees of you) and
// "tools" (look something else up). Keeping them apart is the point.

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
    <Link href={`/${other}${rest}${query ? `?${query}` : ''}`} hrefLang={other} replace scroll={false} className="-mr-2 inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:bg-accent hover:no-underline">
      <Languages aria-hidden className="size-4" />
      <span className="max-sm:sr-only">{other === 'ja' ? '日本語' : 'English'}</span>
    </Link>
  );
}

function ThemeButton({ label }: { label: string }) {
  // Switching the language rebuilds <html>, and the mark on it is lost.
  useLayoutEffect(applyTheme, []);
  return (
    <button type="button" onClick={toggleTheme} aria-label={label} title={label} className="inline-flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent">
      <Moon aria-hidden className="size-4 dark:hidden" />
      <Sun aria-hidden className="hidden size-4 dark:block" />
    </button>
  );
}

function MainNav({ locale, nav }: { locale: Locale; nav: Nav }) {
  const rest = useRest(locale);
  const items = [
    { href: '', label: nav.connection, icon: Wifi, current: rest === '' || rest.startsWith('/me/') },
    { href: '/lookup', label: nav.tools, icon: Wrench, current: rest.startsWith('/lookup') || rest === '/subnet' || rest === '/mailheader' || rest.startsWith('/guide/') },
  ];
  return (
    <nav className="flex gap-1 text-sm max-[389px]:order-last max-[389px]:-ml-2.5 max-[389px]:w-full">
      {items.map(({ icon: Icon, ...item }) => (
        <Link
          key={item.href}
          href={`/${locale}${item.href}`}
          aria-current={item.current ? 'page' : undefined}
          className={`inline-flex h-10 items-center gap-2 rounded-full px-2.5 hover:no-underline sm:px-4 ${item.current ? 'bg-secondary font-medium text-secondary-foreground' : 'text-muted-foreground hover:bg-accent'}`}
        >
          <Icon aria-hidden className="size-4 max-sm:hidden" />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export default function AppShell({ locale, nav, footer, children }: { locale: Locale; nav: Nav; footer: ReactNode; children: ReactNode }) {
  return (
    <>
      {/* Stays in reach while scrolling, except where it needs two rows. */}
      <header className="z-30 border-b border-border bg-background min-[390px]:sticky min-[390px]:top-0">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap px-4 py-2 sm:gap-x-8 sm:px-8">
          <Link href={`/${locale}`} className="py-2 text-lg font-semibold tracking-tight text-foreground hover:no-underline">
            net.aki.sh
          </Link>
          <MainNav locale={locale} nav={nav} />
          <span className="ml-auto flex items-center">
            <ThemeButton label={nav.theme} />
            <Suspense>
              <LanguageLink locale={locale} />
            </Suspense>
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <main className="pt-5 pb-14 sm:pt-8 sm:pb-20">{children}</main>

        <footer className="border-t border-border px-1 py-6 text-xs text-muted-foreground">{footer}</footer>
      </div>
    </>
  );
}
