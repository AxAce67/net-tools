'use client';

import { useState, type ReactNode } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import { fill } from '@/i18n/text';
import { ClearButton } from '../../ui';

/** A list in columns; above 20 items it gets a filter box. */
export default function FilterList({ items, t, clearLabel, wide = false }: { items: { text: string; node: ReactNode }[]; t: Dictionary['lookup']; clearLabel: string; wide?: boolean }) {
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLowerCase();
  const shown = needle ? items.filter((item) => item.text.toLowerCase().includes(needle)) : items;
  return (
    <>
      {items.length > 20 && (
        <div className="mb-4 flex items-center gap-4">
          <div className="relative w-full max-w-xs">
            <input
              id="list-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder={t.filter}
              aria-label={t.filter}
              spellCheck={false}
              autoCapitalize="off"
              className="h-10 w-full rounded-full border border-input bg-card px-4 pr-10 text-sm outline-none placeholder:text-muted-foreground focus:border-primary"
            />
            <ClearButton show={filter.length > 0} onClear={() => setFilter('')} label={clearLabel} targetId="list-filter" />
          </div>
          {needle && <span className="shrink-0 text-[13px] text-muted-foreground">{fill(t.shownOf, { shown: shown.length, total: items.length })}</span>}
        </div>
      )}
      {/* Long names (wide) get two columns so they do not wrap; short ones three. */}
      <ul className={`gap-x-4 font-mono text-[13px] sm:gap-x-8 sm:columns-2 sm:text-sm ${wide ? 'columns-1' : 'columns-2 lg:columns-3'}`}>
        {shown.map((item) => (
          <li key={item.text} className="break-all py-0.5 leading-5 [&_a]:inline-block [&_a]:py-1.5">
            {item.node}
          </li>
        ))}
      </ul>
    </>
  );
}
