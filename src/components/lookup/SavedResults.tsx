'use client';

import {highlights} from './highlights';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, History } from 'lucide-react';
import { useLocale } from '@/i18n/useLocale';
import type { Dictionary } from '@/i18n/dictionaries';
import Picker from '../Picker';
import { Comparison, useHistory } from './HistoryPanel';
import { addEntry, entryId, historyHref, target, type AdditionalTest, type Entry } from './history';
import { isMeTest } from '../me/tests';

const action = 'min-h-10 cursor-pointer text-sm font-medium text-primary hover:underline disabled:text-muted-foreground';

export function SaveResult({
  tool,
  query,
  parameters = {},
  data,
}: {
  tool: AdditionalTest;
  query?: string;
  parameters?: Record<string, string>;
  data: object;
}) {
  const ja = useLocale() === 'ja';
  const { entries, edit, failed, raw } = useHistory();
  const [last, setLast] = useState('');
  const snapshot = { tool, query: query || tool, parameters, data };
  const saved =
    last &&
    entries.some(
      (item) =>
        entryId(item) === last &&
        JSON.stringify(item.data) === JSON.stringify(data) &&
        target(item) === target({ ...snapshot, receivedAt: '' }),
    );
  return (
    <div className="my-2 px-1">
      <button
        type="button"
        className={action + ' inline-flex items-center gap-2'}
        disabled={!!saved || raw === undefined}
        onClick={() => {
          const item = { ...snapshot, receivedAt: new Date().toISOString() };
          edit((items) => addEntry(items, item));
          setLast(entryId(item));
        }}
      >
        <History aria-hidden className="size-4" />
        {saved ? (ja ? '保存済み' : 'Saved') : ja ? '診断履歴に保存' : 'Save to history'}
      </button>
      <p className="text-xs text-muted-foreground">
        {ja
          ? 'このブラウザに最大20件保存します。ツール一覧の「診断履歴」で比較・削除できます。'
          : 'Up to 20 results in this browser. Compare or delete them under Tools → History.'}
      </p>
      {(failed || raw === undefined) && (
        <p role="alert">{ja ? 'ブラウザの保存設定と空き容量を確認してください。' : 'Check browser storage settings and space.'}</p>
      )}
    </div>
  );
}

type Props = {
  t: Dictionary['lookup'];
  regions: Dictionary['common']['regions'];
  names: Record<string, { name: string }>;
  filter: string;
  list: Entry[];
  history: ReturnType<typeof useHistory>;
};

export default function SavedResults({ t, regions, names, filter, list, history }: Props) {
  const locale = useLocale();
  const ja = locale === 'ja';
  const h = t.history;
  const { entries, edit, raw, failed } = history;
  return (
    <section className="rounded-3xl bg-card px-4 py-3 sm:px-5">
      <p className="py-2 text-sm text-muted-foreground">{h.note}</p>
      {failed || raw === undefined ? (
        <p role="alert">{h.failed}</p>
      ) : (
        !list.length && (
          <p className="py-4 text-sm">
            {!entries.length
              ? ja
                ? '履歴はまだありません。診断結果から保存できます。'
                : 'Save a result to see it here.'
              : ja
                ? '一致する履歴はありません。'
                : 'No matching results.'}
          </p>
        )
      )}
      {list.map((item) => (
        <SavedRow
          key={entryId(item)}
          item={item}
          name={names[item.tool].name}
          entries={entries}
          regions={regions}
          h={h}
          remove={() => edit((items) => items.filter((v) => entryId(v) !== entryId(item)))}
        />
      ))}
      {entries.length > 0 && !filter && (
        <button
          className={action}
          onClick={() => {
            if (window.confirm(h.confirm)) edit(() => []);
          }}
        >
          {h.clear}
        </button>
      )}
    </section>
  );
}

function SavedRow({
  item,
  entries,
  name,
  regions,
  h,
  remove,
}: {
  item: Entry;
  entries: Entry[];
  name: string;
  regions: Props['regions'];
  h: Props['t']['history'];
  remove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [selected, select] = useState('');
  const router = useRouter();
  const locale = useLocale();
  const ja = locale === 'ja';
  const date = (v: Entry) => new Date(v.receivedAt).toLocaleString(locale);
  const older = entries
    .filter((v) => target(v) === target(item) && Date.parse(v.receivedAt) < Date.parse(item.receivedAt))
    .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
  const baseline = older.find((v) => entryId(v) === selected) ?? older[0];
  return (
    <details className="group/row border-t text-sm [overflow-wrap:anywhere]" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <strong className="font-medium">{name}</strong>
          {(!isMeTest(item.tool) || item.query !== item.tool) && ' · ' + item.query} {new URLSearchParams(item.parameters).toString()}
          <span className="my-1 block whitespace-pre-line text-sm font-medium tabular-nums text-primary">{highlights(item,locale==='ja',regions)}</span>
              <span className="block text-xs tabular-nums text-muted-foreground">
            {date(item)}
            {baseline && ' · ' + h.compare}
          </span>
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 group-open/row:rotate-180" />
      </summary>
      {open && (
        <div className="pb-3">
          <div className="flex gap-5">
            <button className={action} onClick={() => router.push(historyHref(locale, item))}>
              {h.open}
            </button>
            <button className={action} onClick={remove}>
              {h.remove}
            </button>
          </div>
          {baseline && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {h.compare}
                <Picker
                  label={h.compare}
                  value={entryId(baseline)}
                  items={older.map((v) => ({ value: entryId(v), label: date(v) }))}
                  onChange={select}
                />
              </div>
              <Comparison
                saved={baseline}
                current={item}
                regions={regions}
                h={{ ...h, before: ja ? '比較元' : 'Earlier', after: ja ? '選択中' : 'Selected' }}
              />
            </>
          )}
          <details>
            <summary className="cursor-pointer py-2">JSON</summary>
            <pre className="max-h-64 overflow-auto rounded-xl bg-background p-3 text-xs">{JSON.stringify(item.data, null, 2)}</pre>
          </details>
        </div>
      )}
    </details>
  );
}
