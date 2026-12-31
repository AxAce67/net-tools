'use client';

import {highlights} from './highlights';
import { useKept } from '../useKept';
import { isTool } from './tools';
import Picker from '../Picker';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { historyHref, addEntry, changes, entryId, readHistory, target, type Entry } from './history';

const storageKey = 'net-tools.history.v1';
function subscribe(update: () => void) {
  window.addEventListener('storage', update);
  window.addEventListener(storageKey, update);
  return () => {
    window.removeEventListener('storage', update);
    window.removeEventListener(storageKey, update);
  };
}
function snapshot() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return undefined;
  }
}

export function useHistory() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  const entries = useMemo(() => readHistory(raw ?? null), [raw]);
  const [failed, setFailed] = useState(false);
  function edit(transform: (items: Entry[]) => Entry[]) {
    try {
      const next = transform(readHistory(localStorage.getItem(storageKey)));
      if (next.length) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
      window.dispatchEvent(new Event(storageKey));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return {entries, edit, failed, raw};
}

type Regions = Dictionary['common']['regions'];

function fieldName(path: string, regions: Regions) {
  const [, region, field] = /^results\.(jp|sg|us)\.(.+)$/.exec(path) ?? [];
  if (!region) return path;
  return <>{regions[region as keyof Regions]}<br />{field === 'ttl' ? 'TTL' : field}</>;
}

type Labels = Dictionary['lookup']['history'];
const action = 'min-h-9 cursor-pointer text-sm text-primary hover:underline disabled:cursor-default disabled:text-muted-foreground';

export function Comparison({ saved, current, h, regions }: { regions: Regions; saved: Entry; current: Entry; h: Labels }) {
  const [detailed, setDetailed] = useState(false);
  const rows = changes(saved, current, detailed);
  return (
    <div className="my-2">
      {(current.tool === 'http' || current.tool === 'dns' || current.tool === 'propagation') &&
        <label className="flex items-center gap-2 py-2 text-muted-foreground">
          <input type="checkbox" checked={detailed} onChange={(e) => setDetailed(e.target.checked)} />
          {current.tool === 'http' ? h.http : h.dns}
        </label>}
      {rows.length === 0 ? <p role="status">{h.same}</p> :
        <table className="w-full table-fixed text-left text-xs [overflow-wrap:anywhere]">
          <thead><tr>{[h.field, h.before, h.after].map((label) => <th key={label} className="py-2">{label}</th>)}</tr></thead>
          <tbody>{rows.slice(0, 100).map((row) => (
            <tr key={row.path} className="border-t align-top font-mono">
              <td className="py-2 pr-2 text-muted-foreground">{fieldName(row.path, regions)}</td>
              <td className="py-2 pr-2">{row.before ?? '—'}</td>
              <td className="py-2">{row.after ?? '—'}</td>
            </tr>
          ))}</tbody>
        </table>}
      {rows.length > 100 && <p>{h.more}</p>}
    </div>
  );
}

export default function HistoryPanel({ current, locale, t, regions }: { regions: Regions; current?: Entry; locale: Locale; t: Dictionary['lookup'] }) {
  const router = useRouter();
  const {entries: all, edit, failed, raw} = useHistory();
  const [,setView] = useKept('finder:view','all');
  const [,setInput] = useKept('finder','');
  const entries = all.filter(item => isTool(item.tool) && (!current || current.tool === item.tool));
  const [expanded, setExpanded] = useState(false);

  const [selected, setSelected] = useState('');
  const h = t.history;
  const saved = current && entries.some((item) => entryId(item) === entryId(current));
  const matches = current ? entries.filter((item) => target(item) === target(current) && entryId(item) !== entryId(current)) : [];
  const baseline = matches.find((item) => entryId(item) === selected) ?? matches[0];
  const date = (entry: Entry) => new Date(entry.receivedAt).toLocaleString(locale);

  if (!current && !all.length) return null;

  return (
    <details onToggle={(event) => setExpanded(event.currentTarget.open)} className="group/history mt-1 min-w-0 text-[13px] [overflow-wrap:anywhere]">
      <summary className="flex min-h-10 cursor-pointer list-none flex-wrap items-center justify-between gap-x-3 px-1 text-muted-foreground [&::-webkit-details-marker]:hidden">
        <span className="inline-flex min-h-10 items-center gap-1.5 hover:text-primary">
          <History aria-hidden className="size-4" />
          {all.length ? h.title + ' (' + all.length + ')' : h.saveMenu}
          {baseline && <span className="text-primary">· {h.compare} ({current && changes(baseline,current).length})</span>}
          <ChevronDown aria-hidden className="size-4 group-open/history:rotate-180" />
        </span>
        {current && <span className="ml-auto tabular-nums max-sm:hidden">
          {t.received} <time dateTime={current.receivedAt} title={date(current)}>{new Date(current.receivedAt).toLocaleTimeString(locale)}</time>
        </span>}
      </summary>
      {expanded && <div className="mb-3 rounded-3xl bg-card px-5 py-3">
        <p className="my-2 text-xs text-muted-foreground">{h.note}</p>
        {(failed || raw === undefined) && <p role="alert">{h.failed}</p>}
        {current && <button className={action} disabled={saved || raw === undefined} onClick={() => edit((items) => addEntry(items, current))}>{saved ? h.saved : h.save}</button>}
        {current && baseline && <>
          <label className="flex flex-wrap items-center gap-2 font-medium">{h.compare}
            <Picker label={h.compare} value={entryId(baseline)} items={matches.map(item=>({value:entryId(item),label:date(item)}))} onChange={setSelected}/>
          </label>
          <Comparison saved={baseline} current={current} h={h} regions={regions} />
        </>}
        {entries.slice(0, 3).map((item) => (
          <details key={entryId(item)} className="border-t py-2">
            <summary className="cursor-pointer">
              {isTool(item.tool) && t.tools[item.tool].name} · {item.query} {new URLSearchParams(item.parameters).toString()}
              <span className="my-1 block whitespace-pre-line text-sm font-medium tabular-nums text-primary">{highlights(item,locale==='ja',regions)}</span>
              <span className="ml-2 text-xs text-muted-foreground">{date(item)}</span>
            </summary>
            <div className="flex gap-5">
              <button className={action} onClick={() => router.push(historyHref(locale, item))}>{h.open}</button>
              <button className={action} onClick={() => edit((items) => items.filter((v) => entryId(v) !== entryId(item)))}>{h.remove}</button>
            </div>
            <pre className="max-h-64 overflow-auto bg-muted p-2 text-xs">{JSON.stringify(item.data, null, 2)}</pre>
          </details>
        ))}
        {!!all.length && <button className={action} onClick={() => {
          setView('history');
          setInput('');
          router.push('/' + locale + '/lookup');
        }}>{locale==='ja'?'すべての履歴を管理':'Manage all history'} →</button>}
      </div>}
    </details>
  );
}
