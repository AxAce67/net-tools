'use client';

import { useState } from 'react';
import type { RegionStatus } from '@/lib/server/agents';
import { Badge, ErrorBox, Loading, More, Note } from '../../ui';
import type { ResultProps } from './shared';

type State = { status: 'idle' | 'loading' } | { status: 'failed'; error: string } | { status: 'done'; report: RegionStatus };
type Check = RegionStatus['results'][number]['control'];

// Requested explicitly. A 503 includes the same regional breakdown as a 200.
export default function RegionStatusPanel({ t, common, locale }: Omit<ResultProps<unknown>, 'data'>) {
  const [state, setState] = useState<State>({ status: 'idle' });
  const m = t.measure;

  async function check() {
    setState({ status: 'loading' });
    try {
      const response = await fetch('/api/regions', { cache: 'no-store', signal: AbortSignal.timeout(25_000) });
      const body = await response.json();
      if ((response.ok || response.status === 503) && Array.isArray(body?.results)) setState({ status: 'done', report: body });
      else setState({ status: 'failed', error: body?.error ?? 'lookup_failed' });
    } catch {
      setState({ status: 'failed', error: 'lookup_failed' });
    }
  }

  const cell = (result: Check | null) => {
    if (!result) return '—';
    return result.ok ? `${result.ms} ms` : <span className="text-warn">{m.failed}</span>;
  };
  if (state.status === 'loading') return <Loading label={t.checking} />;
  if (state.status !== 'done') return (
    <div className="mt-2">
      {state.status === 'failed' && <ErrorBox message={t.errors[state.error] ?? m.failed} />}
      <button type="button" className="min-h-10 px-1 text-sm text-primary hover:underline" onClick={check}>{m.status}</button>
    </div>
  );

  const report = state.report;
  return (
    <More label={m.status} open aside={<Badge tone={report.state === 'ok' ? 'good' : 'warn'}>{m.measurement} {report.ready}/{report.results.length}</Badge>}>
      <ul className="divide-y divide-border">
        {report.results.map((row) => {
          const probes = [[m.publicPing, row.publicPing], [m.control, row.control], [m.measurement, row.measurement]] as const;
          return (
            <li key={row.region} className="py-3">
              <h3 className="text-sm font-semibold">{common.regions[row.region]}</h3>
              <dl className="mt-1 grid grid-cols-3 gap-2 text-[13px]">
                {probes.map(([label, result]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">{cell(result)}</dd>
                  </div>
                ))}
              </dl>
              {probes.map(([label, result]) => result?.error && (
                <p key={label} className="mt-1 text-[13px] text-warn">{label} · {t.errors[result.error] ?? m.failed}</p>
              ))}
            </li>
          );
        })}
      </ul>
      <Note>{m.statusNote}</Note>
      <div className="flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
        <time dateTime={report.checkedAt}>{new Date(report.checkedAt).toLocaleString(locale)}</time>
        <button type="button" className="min-h-10 text-primary hover:underline" onClick={check}>{t.refresh}</button>
      </div>
    </More>
  );
}
