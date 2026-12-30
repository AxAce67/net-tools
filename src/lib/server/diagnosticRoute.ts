import { streamType, type Progress } from '../progress';
import { type NextRequest, NextResponse } from 'next/server';
import { CACHE_HEADER, TIMING_HEADER, ERROR_STATUS, type Diagnostic, type DiagnosticData, type CacheState } from '../diagnostics';
import { diagnosticRequest } from './cache';
import { prepare, type Prepared } from './diagnosticInput';
import { fail, rateLimited, respond } from './guard';

type Lookup<K extends Diagnostic> = (
  input: Prepared<K>,
  request: NextRequest,
  notify?: (info: Progress) => void,
) => Promise<DiagnosticData[K]>;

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

    // Only the interactive client opts in. Other callers keep the original JSON and status codes.
    if (['ping', 'propagation', 'route'].includes(tool) && request.headers.get('accept') === streamType) {
      let closed = false;
      const stream = new ReadableStream<Uint8Array>({
        cancel() {
          closed = true;
        },
        async start(controller) {
          const encoder = new TextEncoder();
          function send(frame: object) {
            if (!closed) controller.enqueue(encoder.encode(JSON.stringify(frame) + '\n'));
          }
          try {
            const { result } = diagnosticRequest(tool, input, () => load(input, request, (progress) => send({ progress })));
            send({ result: await result });
          } catch (error) {
            const response = await respond(() => Promise.reject(error), 'lookup_failed', input.domain);
            send({ result: await response.json() });
          } finally {
            if (!closed) controller.close();
          }
        },
      });
      return new NextResponse(stream, {
        headers: { 'Content-Type': streamType, 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no', Vary: 'Accept' },
      });
    }
    const { state, result } = diagnosticRequest(tool, input, () => load(input, request));
    const fallback = tool === 'ssl' || tool === 'http' ? 'connect_failed' : 'lookup_failed';
    return finish(await respond(() => result, fallback, input.domain), state);
  };
}
