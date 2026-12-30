import type { NextRequest, NextResponse } from 'next/server';
import { CACHE_HEADER, TIMING_HEADER, ERROR_STATUS, type Diagnostic, type DiagnosticData, type CacheState } from '../diagnostics';
import { diagnosticRequest } from './cache';
import { prepare, type Prepared } from './diagnosticInput';
import { fail, rateLimited, respond } from './guard';

type Lookup<K extends Diagnostic> = (input: Prepared<K>, request: NextRequest) => Promise<DiagnosticData[K]>;

// Keep the JSON wire format stable. Timing covers this request, including
// validation and any wait for an in-flight result, never an earlier run.
export function diagnosticRoute<K extends Diagnostic>(tool: K, load: Lookup<K>) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const start = performance.now();
    function finish(response: NextResponse, state: CacheState = 'bypass') {
      response.headers.set(CACHE_HEADER, state);
      response.headers.set(TIMING_HEADER, `diagnostic;dur=${(performance.now() - start).toFixed(1)}`);
      return response;
    }

    if (rateLimited(request)) return finish(fail('rate_limited', ERROR_STATUS.rate_limited));
    const input = prepare(tool, request.nextUrl.searchParams);
    if ('error' in input) return finish(fail(input.error, ERROR_STATUS[input.error]));

    const { state, result } = diagnosticRequest(tool, input, () => load(input, request));
    const fallback = tool === 'ssl' || tool === 'http' ? 'connect_failed' : 'lookup_failed';
    return finish(await respond(() => result, fallback, input.domain), state);
  };
}
