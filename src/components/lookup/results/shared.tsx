'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill } from '@/i18n/text';
import { useLocale } from '@/i18n/useLocale';
import { ExternalLink, Search } from 'lucide-react';
import type { Tool } from '../tools';

// What the result views of the lookup tools have in common. Each view gets the
// JSON of its own API; the type of that JSON comes from the server module that
// makes it (type-only imports, so no server code reaches the browser).

export type ResultProps<Data> = { data: Data; t: Dictionary['lookup']; common: Dictionary['common']; locale: Locale };

export function date(value: string | undefined | null, locale: Locale) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(parsed);
}

/** A target inside a result, opening the tool that says more about it. */
export function ToolLink({ tool, q, children }: { tool: Tool; q: string; children?: ReactNode }) {
  return (
    <Link href={`/${useLocale()}/lookup/${tool}?q=${encodeURIComponent(q)}`} className="break-all">
      {children ?? q}
    </Link>
  );
}

/** A web address inside a result, opening the site itself in a new tab. */
export function SiteLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all">
      {children}
      <ExternalLink aria-hidden className="ml-1 inline size-3.5 align-[-2px] opacity-60" />
    </a>
  );
}

/** A host that probably has a site: its name opens it, the button beside it looks it up here. */
export function HostLink({ host, lookUp }: { host: string; /** "Check {name}" */ lookUp: string }) {
  const locale = useLocale();
  if (host.startsWith('*.')) return <span className="inline-block py-2">{host}</span>;
  return (
    <span className="flex items-center justify-between gap-2">
      <SiteLink href={`https://${host}`}>{host}</SiteLink>
      <Link
        href={`/${locale}/lookup/check?q=${encodeURIComponent(host)}`}
        aria-label={fill(lookUp, { name: host })}
        title={fill(lookUp, { name: host })}
        className="flex! size-9 shrink-0 items-center justify-center rounded-full p-0! text-muted-foreground hover:bg-accent"
      >
        <Search aria-hidden className="size-4" />
      </Link>
    </span>
  );
}

/** "48 分" / "48 min": how long a DNS answer may be reused. */
export function ttlText(seconds: number, locale: Locale) {
  const [value, unit] = seconds < 60 ? [seconds, 'second'] : seconds < 3600 ? [Math.round(seconds / 60), 'minute'] : seconds < 86_400 ? [Math.round(seconds / 3600), 'hour'] : [Math.round(seconds / 86_400), 'day'];
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short' }).format(value);
}

/** Whole days from now until a date (negative when it has passed). */
export const daysUntil = (value: string) => Math.floor((new Date(value).getTime() - Date.now()) / 86_400_000);

export function Lines({ items }: { items: ReactNode[] }) {
  return (
    <span className="block space-y-0.5 font-mono text-[13px]">
      {items.map((item, i) => (
        <span key={i} className="block break-all">
          {item}
        </span>
      ))}
    </span>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return <span className="break-all font-mono text-[13px]">{children}</span>;
}

