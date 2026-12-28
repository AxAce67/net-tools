'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText, withNote } from '@/i18n/text';
import type { WorldDns, WorldPing } from '@/lib/server/world';
import { Card, Checks, ErrorBox, Footnote, Loading, Table } from '../../ui';
import { Button } from '../../shadcn/button';
import { useKept } from '../../useKept';
import { fetchTool } from '../tools';

type State<Data> = { status: 'idle' } | { status: 'loading' } | { status: 'error'; error: string } | { status: 'done'; data: Data };

/** The same question from about twenty countries, on request: the outside service behind it allows only so many. */
export default function World({ kind, host, extra, t, locale }: { kind: 'ping' | 'dns'; host: string; /** IP family or record type. */ extra: Record<string, string>; t: Dictionary['lookup']; locale: Locale }) {
  const w = t.world;
  const [state, setState] = useKept<State<WorldPing | WorldDns>>(`world:${JSON.stringify([kind, host, extra])}`, { status: 'idle' });

  async function run() {
    setState({ status: 'loading' });
    const result = await fetchTool<WorldPing | WorldDns>(`/api/world?kind=${kind}`, host, extra);
    setState(result.ok ? { status: 'done', data: result.data } : { status: 'error', error: result.error });
  }

  if (state.status === 'loading') return <div className="mt-4"><Loading label={w.running} /></div>;
  if (state.status !== 'done') {
    return (
      <div className="mt-4 space-y-3">
        <Button type="button" variant="outline" onClick={run} className="h-11 rounded-full bg-card px-6 shadow-none">
          {w.run}
        </Button>
        {state.status === 'error' && <ErrorBox message={t.errors[state.error] ?? t.errors.lookup_failed} />}
      </div>
    );
  }

  const names = new Intl.DisplayNames([locale], { type: 'region' });
  const english = new Intl.DisplayNames(['en'], { type: 'region' });
  const place = (r: { country: string; city: string }) => {
    // Singapore and Hong Kong are place and city at once.
    const isCity = (english.of(r.country) ?? '').startsWith(r.city);
    return withNote(locale, names.of(r.country) ?? r.country, isCity ? null : r.city);
  };
  return (
    <div className="mt-6">
      {state.data.kind === 'ping' ? <Pings data={state.data} place={place} w={w} /> : <Answers data={state.data} place={place} w={w} none={t.measure.none} note={t.measure.differsNote} locale={locale} />}
      <Footnote>
        {w.source} <a href="https://globalping.io" target="_blank" rel="noopener noreferrer">Globalping</a>
      </Footnote>
    </div>
  );
}

type Part<Data> = { data: Data; place: (result: { country: string; city: string }) => string; w: Dictionary['lookup']['world'] };

/** From the nearest place to the farthest, then those without an answer. */
function Pings({ data, place, w }: Part<WorldPing>) {
  const order = (r: WorldPing['results'][number]) => (r.failed ? 1e9 : (r.ms ?? 1e8));
  const measured = data.results.filter((r) => !r.failed);
  return (
    <Card title={measured.length ? fill(w.reached, { n: measured.filter((r) => r.ms !== null).length, total: measured.length }) : w.nobody}>
      <Table
        columns={[w.place, w.time]}
        rows={[...data.results].sort((a, b) => order(a) - order(b)).map((r) => [
          <span key="p">
            {place(r)}
            <span className="block text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{r.network}</span>
          </span>,
          r.failed ? w.failed : r.ms === null ? w.noReply : `${r.ms.toFixed(1)} ms`,
        ])}
        nowrap={[1]}
      />
    </Card>
  );
}

/** One line per different answer, the most common first. */
function Answers({ data, place, w, none, note, locale }: Part<WorldDns> & { none: string; /** Why answers may differ. */ note: string; locale: Locale }) {
  const failed = data.results.filter((r) => r.failed);
  const groups = new Map<string, WorldDns['results']>();
  for (const result of data.results) if (!result.failed) groups.set(result.values.join('\n'), [...(groups.get(result.values.join('\n')) ?? []), result]);
  const sorted = [...groups.values()].sort((a, b) => b.length - a.length);
  const where = (results: WorldDns['results']) => listText(locale, results.map(place));
  return (
    <Card title={!sorted.length ? w.nobody : sorted.length === 1 ? fill(w.same, { n: sorted[0].length }) : fill(w.differs, { n: sorted.length })}>
      <Checks
        items={[
          ...sorted.map((results) => ({
            ok: 'info' as const,
            label: fill(w.places, { n: results.length }),
            value: results[0].values.length ? <span className="block font-mono text-sm">{results[0].values.map((value, i) => <span key={i} className="block break-all">{value}</span>)}</span> : none,
            hint: where(results),
          })),
          ...(failed.length ? [{ ok: 'info' as const, label: fill(w.places, { n: failed.length }), value: w.failed, hint: where(failed) }] : []),
        ]}
      />
      {sorted.length > 1 && <Footnote>{note}</Footnote>}
    </Card>
  );
}
