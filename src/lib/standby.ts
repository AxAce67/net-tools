import type { Checks } from './monitor.ts';
export type StandbyJob = { id: string; host: string; minutes: number; checks: Checks };
export type StandbyState = {
  synced: number;
  healthy: number;
  jobs: StandbyJob[];
  due: Record<string, number>;
  outbox: { id: string; at: number; good: boolean; ms: number | null }[];
};
export function dueJobs(s: StandbyState, now: number) {
  if (!s.synced || now - s.synced > 86400000 || now - s.healthy < 120000) return [];
  return s.jobs
    .filter((j) => !['heartbeat','browser','domain','propagation'].includes(j.checks.mode) && (s.due[j.id] || 0) <= now)
    .sort((a, b) => (s.due[a.id] || 0) - (s.due[b.id] || 0))
    .slice(0, 8);
}
