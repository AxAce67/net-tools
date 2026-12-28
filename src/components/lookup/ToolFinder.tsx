'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { useKept } from '../useKept';
import { fill } from '@/i18n/text';
import { kindOf } from '@/lib/query';
import { GUIDE_ICONS, TOOL_ICONS } from '../icons';
import { GUIDE_IDS } from './guides';
import { LinkList, pill, Surface } from '../ui';
import SearchBox from '../SearchBox';
import { TOOL_GROUPS, toolsFor } from './tools';

// The list of tools, with one box on top. What is typed there decides what the
// list shows: the tools that can look it up (Enter opens the first one), or
// the tools whose name matches.

export type Entry = { id: keyof typeof TOOL_ICONS; href: string; name: string; description: string };

const EXAMPLE_INPUTS = ['github.com', '1.1.1.1', 'AS13335', '10.0.0.0/22'];

export default function ToolFinder({ t, common, entries, locale }: { t: Dictionary['lookup']; common: Dictionary['common']; entries: Record<string, Entry>; locale: Locale }) {
  const router = useRouter();
  const [input, setInput] = useKept('finder', '');
  const [tried, setTried] = useState(false);
  const text = input.trim();
  const target = encodeURIComponent(text);

  const fitting = kindOf(text) === 'cidr' ? [{ ...entries.subnet, href: `/${locale}/subnet?q=${target}` }] : toolsFor(text).map((tool) => ({ ...entries[tool], href: `/${locale}/lookup/${tool}?q=${target}` }));
  const named = text && !fitting.length ? Object.values(entries).filter((entry) => `${entry.id} ${entry.name} ${entry.description}`.toLowerCase().includes(text.toLowerCase())) : [];
  const shown = fitting.length ? fitting : named;

  // "/" goes to the box, as on many sites, unless something is being typed already.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) return;
      event.preventDefault();
      document.getElementById('finder')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const list = (items: Entry[], className?: string) => <LinkList className={className} items={items.map((entry) => ({ ...entry, icon: TOOL_ICONS[entry.id] }))} />;

  return (
    <>
      <SearchBox
        id="finder"
        value={input}
        onChange={(value) => {
          setInput(value);
          setTried(false);
        }}
        onSubmit={() => (shown.length ? router.push(shown[0].href) : setTried(text.length > 0))}
        placeholder={t.finder.placeholder}
        submit={t.submit}
        clear={common.clear}
      />
      {/* One height for the examples and the message, so that nothing jumps while typing. */}
      <div className="mt-3 flex min-h-9 flex-wrap items-center gap-2 px-1 text-sm text-muted-foreground" aria-live="polite">
        {shown.length ? (
          fill(t.finder.opens, { tool: shown[0].name })
        ) : tried ? (
          <span className="font-semibold text-foreground">{t.errors.invalid}</span>
        ) : (
          <>
            {t.empty}
            {EXAMPLE_INPUTS.map((example) => (
              <button key={example} type="button" onClick={() => setInput(example)} className={pill(false)}>
                {example}
              </button>
            ))}
          </>
        )}
      </div>
      <div className="mt-6">
        {shown.length ? (
          <Surface className="px-2 sm:px-3">{list(shown, 'sm:grid sm:grid-cols-2 sm:gap-x-3')}</Surface>
        ) : (
          <>
            {/* Small and apart from the tools: as rows among them, they pushed half of the list out of sight. */}
            <section className="mb-6 px-1">
              <h2 className="mb-2 text-sm font-medium text-muted-foreground">{t.guideTitle}</h2>
              <ul className="flex flex-wrap gap-2">
                {GUIDE_IDS.map((id) => {
                  const Icon = GUIDE_ICONS[id];
                  return (
                    <li key={id}>
                      <Link href={`/${locale}/guide/${id}`} className={`${pill(false)} gap-2`}>
                        <Icon aria-hidden className="size-4 shrink-0 text-primary" />
                        {t.guides[id].name}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
            <div className="gap-3 lg:columns-2">
              {TOOL_GROUPS.map((group) => (
                <section key={group.id} className="mb-3 break-inside-avoid">
                  <Surface className="px-2 sm:px-3">
                    <h2 className="px-3 pt-2 pb-1 text-sm font-medium text-muted-foreground">{t.finder.groups[group.id]}</h2>
                    {list(group.tools.map((id) => entries[id]))}
                  </Surface>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
