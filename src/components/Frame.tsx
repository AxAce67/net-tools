'use client';

import Link from 'next/link';
import {kindOf} from '@/lib/query';
import { useState, type ReactNode } from 'react';
import { cn } from 'cn';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { TEST_ICONS, TOOL_ICONS } from './icons';
import { TOOL_GROUPS, toolsFor, isExtraTool, type ExtraTool } from './lookup/tools';
import { ME_TESTS } from './me/tests';

// The frame of a tool's or test's page: its name on top, and the way to the
// others beside it (a wide screen) or behind one button (a phone), so that
// nothing but the search box stands between the visitor and the answer.

type Item = { key: string; label: string; href: string; icon: LucideIcon; current: boolean; /** Cannot look up what is being looked at. */ faded?: boolean };
type Group = { key: string; title?: string; items: Item[] };

function Groups({ groups, className }: { groups: Group[]; className?: string }) {
  return (
    <div className={className}>
      {groups.map((group) => (
        <div key={group.key} className="mb-2 break-inside-avoid">
          {group.title && <p className="px-3 pt-1 pb-0.5 text-[13px] text-muted-foreground">{group.title}</p>}
          <ul>
            {group.items.map(({ icon: Icon, ...item }) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={item.current ? 'page' : undefined}
                  className={cn(
                    'flex h-10 items-center gap-2.5 rounded-md px-3 text-sm hover:no-underline lg:h-[34px]',
                    item.current ? 'bg-secondary font-semibold text-secondary-foreground' : ['hover:bg-accent', item.faded ? 'text-muted-foreground' : 'text-foreground'],
                  )}
                >
                  <Icon aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Frame({ title, lead, answering = false, menu, groups, children }: { title: string; lead: string; /** An answer is on screen: phones leave the description out. */ answering?: boolean; menu: string; groups: Group[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
      <nav aria-label={menu} className="max-lg:hidden">
        <Groups groups={groups} className="sticky top-[76px] -ml-3 -mt-4 max-h-[calc(100dvh-76px)] overflow-y-auto pt-4 pb-4 [scrollbar-width:thin]" />
      </nav>
      <div className="min-w-0">
        <div className="mb-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="min-w-0 text-balance text-xl sm:text-2xl font-semibold tracking-tight">{title}</h1>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:bg-secondary lg:hidden">
              {menu}
              <ChevronDown aria-hidden className={cn('size-4 text-muted-foreground transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
            </button>
          </div>
          <p className={cn('mt-1 text-[15px] text-muted-foreground', answering && 'max-lg:hidden')}>{lead}</p>
        </div>
        {open && (
          <nav aria-label={menu} className="mb-4 rounded-lg border bg-card p-3 lg:hidden">
            <Groups groups={groups} className="columns-2 gap-2 sm:columns-3" />
          </nav>
        )}
        {children}
      </div>
    </div>
  );
}

type AnyTool = keyof typeof TOOL_ICONS;
export type ToolNames = Record<ExtraTool, string>;

/** A tool's page. The other tools keep the same target where they can look it up; the order never changes. */
export function ToolFrame({ tool, query = '', title, lead, t, names, locale, children }: { tool: AnyTool; query?: string; title: string; lead: string; t: Dictionary['lookup']; names: ToolNames; locale: Locale; children: ReactNode }) {
  const fitting: AnyTool[] = query ? toolsFor(query) : [];
  const kind = kindOf(query);
  if (kind === 'domain') fitting.push('dnssec');
  if (kind === 'ip' || kind === 'cidr') fitting.push('rpki');
  const groups = TOOL_GROUPS.map((group) => ({
    key: group.id,
    title: t.finder.groups[group.id],
    items: group.tools.map((id) => ({
      key: id,
      label: isExtraTool(id) ? names[id] : t.tools[id].name,
      icon: TOOL_ICONS[id],
      href: `/${locale}/${isExtraTool(id) ? '' : 'lookup/'}${id}${fitting.includes(id) ? `?q=${encodeURIComponent(query)}` : ''}`,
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
export function TestFrame({ test, t, locale, children }: { test: (typeof ME_TESTS)[number]; t: Dictionary['me']; locale: Locale; children: ReactNode }) {
  const items = ME_TESTS.map((id) => ({ key: id, label: t[id].name, icon: TEST_ICONS[id], href: `/${locale}/me/${id}`, current: id === test }));
  return (
    <Frame title={t[test].name} lead={t[test].description} menu={t.otherTests} groups={[{ key: 'tests', items }]}>
      {children}
    </Frame>
  );
}
