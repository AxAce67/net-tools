'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { useKept } from '../useKept';
import { fill } from '@/i18n/text';
import { suggestions } from './suggestions';
import { GUIDE_ICONS, TOOL_ICONS, TEST_ICONS } from '../icons';
import { GUIDE_IDS } from './guides';
import { LinkList, Surface, pill } from '../ui';
import Picker from '../Picker';
import SearchBox from '../SearchBox';
import { TOOL_GROUPS } from './tools';

import { ME_TESTS } from '../me/tests';
import { Favorite, useFavorites } from './Favorite';
import { matches } from './finder';
import SavedResults from './SavedResults';
import { useHistory } from './HistoryPanel';

const icons = { ...TOOL_ICONS, ...TEST_ICONS, ...GUIDE_ICONS };

export type Entry = { id: keyof typeof icons; href: string; name: string; description: string };

const EXAMPLE_INPUTS = ['github.com', '1.1.1.1', 'AS13335', '10.0.0.0/22'];

export default function ToolFinder({
  t,
  common,
  category,
  entries,
  locale,
}: {
  category?: string;
  t: Dictionary['lookup'];
  common: Dictionary['common'];
  entries: Record<string, Entry>;
  locale: Locale;
}) {
  const router = useRouter();

  const [view, setView] = useKept('finder:view', 'all');
  const pins = useFavorites();
  const history = useHistory();
  const ja = locale === 'ja';
  const favoriteLabel = ja ? 'お気に入り' : 'Favorites';
  const selected = TOOL_GROUPS.find((g) => g.id === category);
  const categories = [
    { value: 'all', label: ja ? '全カテゴリー' : 'All categories' },
    ...TOOL_GROUPS.map((g) => ({ value: g.id, label: t.finder.groups[g.id] })),
  ];
  const categoryHref = (id: string) => '/' + locale + '/lookup' + (id === 'all' ? '' : '?category=' + id);
  const saved = view === 'history';
  const starred = view === 'favorites';
  const pinned = pins.map((id) => entries[id]).filter(Boolean);
  const [input, setInput] = useKept('finder', '');
  const text = input.trim();

  const records = text
    ? history.entries.filter((item) =>
        matches(text, [item.tool, entries[item.tool].name, item.query, new URLSearchParams(item.parameters)].join(' ')),
      )
    : history.entries;
  const hasHistoryMatches = !starred && !saved && text && records.length > 0;

  const results = suggestions(entries, text, locale);
  const shown = starred ? (text ? results.filter((item) => pins.includes(item.id)) : pinned) : results;
  // "/" goes to the box, as on many sites, unless something is being typed already.
  useEffect(() => {
    if (location.hash === '#finder') document.getElementById('finder')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key !== '/' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')
      )
        return;
      event.preventDefault();
      document.getElementById('finder')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const list = (items: Entry[], className?: string) => (
    <LinkList
      className={className}
      items={items.map((entry) => ({
        ...entry,
        icon: icons[entry.id],
        action: !(entry.id in GUIDE_ICONS) && <Favorite id={entry.id} name={entry.name} />,
      }))}
    />
  );

  return (
    <div
      onKeyDown={(event) => {
        if (saved || !text || event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
        const links = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('#suggestions a'));
        const index = links.findIndex((link) => link === event.target);
        const box = document.getElementById('finder');
        if (index < 0 && event.target !== box) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          if (index < 0) setInput('');
          box?.focus();
          return;
        }
        if (!links.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? links.length - 1 : index - 1;
        (links[next] ?? box)?.focus();
      }}
    >
      <SearchBox
        id="finder"
        value={input}
        onChange={setInput}
        onSubmit={() => {
          if (saved) document.querySelector<HTMLElement>('#history-results summary')?.focus();
          else if (shown.length) router.push(shown[0].href);
          else if (hasHistoryMatches) setView('history');
        }}
        placeholder={saved ? (ja ? 'ツール名・診断対象' : 'Tool or target') : t.finder.placeholder}
        submit={saved ? (ja ? '検索' : 'Search') : t.submit}
        clear={common.clear}
      />
      <div className="mt-3 flex flex-wrap gap-1.5 sm:gap-2">
        {[
          ['all', ja ? 'すべて' : 'All'],
          ['favorites', favoriteLabel, pins.length],
          ['history', ja ? t.history.title : 'History', records.length],
        ].map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            className={pill(view === id) + ' max-sm:px-2.5 max-sm:text-[13px]'}
            onClick={() => setView(String(id))}
          >
            {label}
            {!!count && <span className="text-xs tabular-nums">{count}</span>}
          </button>
        ))}
      </div>
      {saved ? (
        <div id="history-results" className="mt-3">
          <SavedResults t={t} regions={common.regions} names={entries} filter={text} list={records} history={history} />
        </div>
      ) : (
        <>
          <div
            className="mt-1.5 flex min-h-9 flex-wrap items-center gap-x-3 px-1 text-[13px] sm:gap-x-4 sm:text-sm text-muted-foreground"
            aria-live="polite"
          >
            {shown.length ? (
              fill(t.finder.opens, { tool: shown[0].name })
            ) : starred && !pins.length ? (
              ja ? (
                'ツールの星を押すと、ここからすぐに開けます。'
              ) : (
                'Select the star next to a tool to keep it here.'
              )
            ) : hasHistoryMatches ? (
              <button className="min-h-10 text-primary hover:underline" onClick={() => setView('history')}>
                {ja ? '一致する診断履歴を見る' : 'View matching history'} ({records.length}) →
              </button>
            ) : text ? (
              ja ? (
                '一致する項目がありません。別のキーワードをお試しください。'
              ) : (
                'No matches. Try a different search.'
              )
            ) : (
              <>
                {t.empty}
                {EXAMPLE_INPUTS.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setInput(example)}
                    className="min-h-9 text-primary hover:underline"
                  >
                    {example}
                  </button>
                ))}
              </>
            )}
          </div>
          <div className="mt-2">
            {shown.length ? (
              <div id="suggestions" className="[&_a]:scroll-mt-24 [&_a:focus-visible]:bg-secondary">
                <Surface className="px-2 sm:px-3">{list(shown)}</Surface>
              </div>
            ) : text || starred ? null : (
              <>
                {pinned.length > 0 && (
                  <section className="mb-4">
                    <h2 className="mb-2 px-1 text-sm font-medium text-muted-foreground">{favoriteLabel}</h2>
                    <div className="flex flex-wrap gap-2">
                      {pinned.map(({ id, href, name }) => {
                        const Icon = icons[id];
                        return (
                          <Link key={id} href={href} className={pill(false)}>
                            <Icon aria-hidden className="size-4 text-primary" />
                            {name}
                          </Link>
                        );
                      })}
                    </div>
                  </section>
                )}
                {/* Small and apart from the tools: as rows among them, they pushed half of the list out of sight. */}
                <section className="mb-4 sm:mb-5">
                  <h2 className="mb-2 px-1 text-sm font-medium text-muted-foreground">{t.guideTitle}</h2>
                  <ul className="flex flex-wrap gap-2">
                    {GUIDE_IDS.map((id) => {
                      const Icon = GUIDE_ICONS[id];
                      return (
                        <li key={id}>
                          <Link
                            href={`/${locale}/guide/${id}`}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-card px-2.5 text-[13px] sm:gap-2 sm:px-3.5 sm:text-sm text-foreground hover:bg-secondary hover:no-underline"
                          >
                            <Icon aria-hidden className="size-4 shrink-0 text-primary" />
                            {t.guideLabels[id]}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
                <div className="mb-3 sm:hidden">
                  <Picker
                    label={ja ? 'カテゴリー' : 'Categories'}
                    value={selected?.id ?? 'all'}
                    items={categories}
                    onChange={(id) => router.push(categoryHref(id), { scroll: false })}
                  />
                </div>
                <nav className="mb-4 hidden flex-wrap gap-1.5 sm:flex" aria-label={ja ? 'カテゴリー' : 'Categories'}>
                  {categories.map((c) => (
                    <Link
                      key={c.value}
                      href={categoryHref(c.value)}
                      scroll={false}
                      aria-current={c.value === (selected?.id ?? 'all') ? 'page' : undefined}
                      className={pill(c.value === (selected?.id ?? 'all'))}
                    >
                      {c.label}
                    </Link>
                  ))}
                </nav>
                <div className={selected ? '' : 'gap-4 md:columns-2'}>
                  {(selected ? [selected] : TOOL_GROUPS).map((group) => (
                    <section key={group.id} className="mb-3 break-inside-avoid sm:mb-4">
                      <Surface className="px-2 sm:px-3">
                        <h2 className="px-2 pt-2 pb-1 text-sm font-semibold text-muted-foreground">{t.finder.groups[group.id]}</h2>
                        {list(
                          group.tools.map((id) => entries[id]),
                          selected ? 'md:grid md:grid-cols-2 md:gap-x-3' : undefined,
                        )}
                      </Surface>
                    </section>
                  ))}
                  {!selected && (
                    <section className="mb-3 break-inside-avoid">
                      <Surface className="px-2 sm:px-3">
                        <h2 className="px-2 pt-2 pb-1 text-sm font-semibold text-muted-foreground">
                          {ja ? '自分の接続' : 'My connection'}
                        </h2>
                        {list(ME_TESTS.map((id) => entries[id]))}
                      </Surface>
                    </section>
                  )}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
