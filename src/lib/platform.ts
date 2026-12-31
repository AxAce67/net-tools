export type Check = 'up' | 'down' | 'unknown';
export type WebSample = { at: string; state: Check; success: number; failed: number };
export function overall(states: Check[]): Check {
  if (states.includes('down')) return 'down';
  return states.length && states.every((s) => s === 'up') ? 'up' : 'unknown';
}

// A missing sample does not close an incident or establish continuous downtime.
export function webHistory(samples: WebSample[], now: number) {
  const today = Math.floor(now / 86400000);
  const days = Array.from({ length: 30 }, (_, i) => ({
    date: new Date((today - 29 + i) * 86400000).toISOString().slice(0, 10),
    up: 0,
    down: 0,
    unknown: 0,
  }));
  const incidents: { first: string; last: string; count: number; recovery: string | null }[] = [];
  let previous = 0;
  for (const sample of samples) {
    const time = Date.parse(sample.at);
    const day = days[Math.floor(time / 86400000) - today + 29];
    if (!day) continue;
    day[sample.state]++;
    const last = incidents.at(-1);
    if (sample.state === 'down') {
      if (last && !last.recovery && previous && time - previous <= 660000) {
        last.last = sample.at;
        last.count++;
      } else incidents.push({ first: sample.at, last: sample.at, count: 1, recovery: null });
    } else if (sample.state === 'up' && last && !last.recovery) {
      for (let i = incidents.length - 1; i >= 0 && !incidents[i].recovery; i--) incidents[i].recovery = sample.at;
    }
    previous = sample.state === 'down' ? time : 0;
  }
  const latest = samples.at(-1);
  const stale = !latest || now - Date.parse(latest.at) >= 660000;
  return { latest, stale, days, incidents: incidents.reverse().slice(0, 30), total: incidents.length };
}
export type WebHistory = ReturnType<typeof webHistory>;
