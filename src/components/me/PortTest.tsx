'use client';

import { SaveResult } from '../lookup/SavedResults';
import type { Dictionary } from '@/i18n/dictionaries';
import { fill } from '@/i18n/text';
import SearchBox from '../SearchBox';
import { ErrorBox, Footnote, Hero, Loading, pill } from '../ui';
import { useKept } from '../useKept';

const COMMON = [22, 80, 443, 3389, 25565];

type Result = { ip: string; port: number; result: 'open' | 'closed' | 'filtered'; ms: number } | { error: string };

export default function PortTest({ t, errors }: { t: Dictionary['me']['port']; errors: Record<string, string> }) {
  const [port, setPort] = useKept('port:input', '');
  const [running, setRunning] = useKept('port:running', false);
  const [result, setResult] = useKept<Result | null>('port:result', null);

  async function check(value: string) {
    setPort(value);
    setRunning(true);
    setResult(null);
    try {
      const response = await fetch(`/api/portcheck?port=${encodeURIComponent(value)}`, { cache: 'no-store' });
      const body = await response.json();
      setResult(response.ok ? body : { error: body.error ?? 'lookup_failed' });
    } catch {
      setResult({ error: 'lookup_failed' });
    } finally {
      setRunning(false);
    }
  }

  return (
    <>
      <div className="max-w-md">
        <SearchBox
          id="port"
          value={port}
          onChange={(value) => setPort(value.replace(/[^0-9]/g, ''))}
          onSubmit={() => port && void check(port)}
          inputMode="numeric"
          placeholder={t.placeholder}
          submit={t.check}
          busy={running}
          icon={false}
        />
      </div>
      <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span className="max-sm:w-full">{t.common}</span>
        {COMMON.map((p) => (
          <button key={p} type="button" disabled={running} onClick={() => void check(String(p))} className={pill(false)}>
            {p}
          </button>
        ))}
      </p>

      {running && <div className="mt-4"><Loading label={t.running} /></div>}
      {result && (
        <div className="mt-4">
          {'error' in result ? (
            <ErrorBox message={t.errors[result.error] ?? errors[result.error] ?? errors.lookup_failed} />
          ) : (
            <Hero tone={result.result === 'open' ? 'good' : 'neutral'} note={<>{t.meanings[result.result]} <span className="whitespace-nowrap">{t.address}: {result.ip}</span></>}>
              {fill(t.results[result.result], { port: result.port })}
            </Hero>
          )}
          {!('error' in result) && <SaveResult tool="port" query={String(result.port)} data={{result:result.result,ms:result.ms}}/>}
          <Footnote>{t.note}</Footnote>
        </div>
      )}
    </>
  );
}
