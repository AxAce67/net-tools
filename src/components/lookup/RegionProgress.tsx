import type { Dictionary } from '@/i18n/dictionaries';
import { AGENTS } from '@/lib/agents';
import type { Progress } from '@/lib/progress';
import { Card, Row } from '../ui';

export default function RegionProgress({
  rows,
  t,
  common,
}: {
  rows: Progress[];
  t: Dictionary['lookup'];
  common: Dictionary['common'];
}) {
  return (
    <div role="status" aria-live="polite">
      <Card title={t.checking} aside={rows.length + ' / ' + AGENTS.length}>
        <progress max={AGENTS.length} value={rows.length} aria-label={t.checking} className="h-2 w-full accent-primary" />
        {AGENTS.map(({ region }) => {
          const r = rows.find((row) => row.region === region);
          return (
            <Row key={region} label={common.regions[region]}>
              <span className="break-all text-sm tabular-nums">
                {!r
                  ? t.checking
                  : r.error
                    ? (t.errors[r.error] ?? t.measure.failed)
                    : r.hops != null
                      ? r.hops + ' hops'
                      : r.lossPct != null
                        ? (r.meanMs == null ? '—' : r.meanMs.toFixed(2) + ' ms') + ' · ' + r.lossPct + '%'
                        : r.values?.join(', ') || r.rcode || t.measure.none}
              </span>
            </Row>
          );
        })}
      </Card>
    </div>
  );
}
