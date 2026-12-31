import * as Sentry from '@sentry/nextjs';
import { errorTrackingOptions } from './lib/errorTracking';

// Runs once when the server starts. The databases are kept current from here,
// so the first GeoLite2 download begins at boot and not at the first visitor's
// request (Next loads route code lazily).
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' || process.env.NEXT_RUNTIME === 'edge') Sentry.init(errorTrackingOptions);
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    // Node gives each address of a host 250 ms to answer before it moves on to
    // the next, too short from Japan for servers in Europe (RIPEstat). The
    // Dockerfile raises it with NODE_OPTIONS; this covers a run without Docker.
    const net = await import('node:net');
    net.setDefaultAutoSelectFamilyAttemptTimeout(Math.max(2_000, net.getDefaultAutoSelectFamilyAttemptTimeout()));
    const { startRefreshing } = await import('./lib/server/geoDatabases');
    const { startSelfChecks } = await import('./lib/server/selfCheck');
    if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build') {
      startRefreshing();
      startSelfChecks();
      const { startMonitoring } = await import('./lib/server/monitor/worker');
      if(process.env.MONITOR_EXTERNAL !== '1')startMonitoring();
    }
  }
}

export const onRequestError = Sentry.captureRequestError;
