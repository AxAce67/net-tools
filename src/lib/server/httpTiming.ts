// Round the boundaries first so the displayed phases add up to the total.
export function httpTiming(start: number, resolved: number, connected: number, secure: number | null, headers: number) {
  const elapsed = (time: number) => Math.round(time - start);
  const dns = elapsed(resolved);
  const tcp = elapsed(connected) - dns;
  const tls = secure === null ? null : elapsed(secure) - elapsed(connected);
  const wait = elapsed(headers) - elapsed(secure ?? connected);
  return { dns, tcp, tls, wait, total: elapsed(headers) };
}
