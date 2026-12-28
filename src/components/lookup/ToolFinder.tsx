'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { useKept } from '../useKept';
import { fill } from '@/i18n/text';
import { kindOf } from '@/lib/query';
import { TOOL_ICONS } from '../icons';
import { Tile } from '../ui';
import SearchBox from '../SearchBox';
import { TOOL_GROUPS, toolsFor } from './tools';

// The list of tools, with one box on top. What is typed there decides what the
// list shows: the tools that can look it up (Enter opens the first one), or
// the tools whose name matches.

export type Entry = { id: keyof typeof TOOL_ICONS; href: string; name: string; description: string };

const SPAN: Record<number, string> = { 1: 'lg:col-span-1', 2: 'lg:col-span-2', 3: 'lg:col-span-3', 4: 'lg:col-span-4' };
const COLUMNS: Record<number, string> = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' };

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

  return (
    <>
      <div className="mx-auto max-w-2xl">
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
        <p className="mt-3 min-h-5 px-5 text-center text-sm text-muted-foreground" aria-live="polite">
        {shown.length ? fill(t.finder.opens, { tool: shown[0].name }) : tried ? <span className="font-semibold text-foreground">{t.errors.invalid}</span> : t.finder.hint}
        </p>
      </div>
      <div className="mt-8 sm:mt-10">
        {shown.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((entry) => (
              <li key={entry.id}>
                <Tile {...entry} icon={TOOL_ICONS[entry.id]} />
              </li>
            ))}
          </ul>
        ) : (
          // On a wide screen each group is as wide as it has tools, so small groups share a row.
          <div className="grid gap-x-3 gap-y-8 lg:grid-cols-4">
            {TOOL_GROUPS.map((group) => (
              <section key={group.id} className={SPAN[group.tools.length]}>
                <h2 className="mb-2.5 px-1 text-base font-semibold">{t.finder.groups[group.id]}</h2>
                <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${COLUMNS[group.tools.length]}`}>
                  {group.tools.map((id) => (
                    <li key={id}>
                      <Tile {...entries[id]} icon={TOOL_ICONS[id]} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
