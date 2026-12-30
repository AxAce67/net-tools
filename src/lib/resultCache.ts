// Keep completed results bounded. Concurrent callers share one operation,
// including during a refresh. A rejected operation is always retryable.
export function resultCache<T>(capacity: number, now = Date.now) {
  const results = new Map<string, { value: T; expires: number }>();
  const pending = new Map<string, Promise<T>>();

  function request(key: string, ttlMs: number, load: () => Promise<T>) {
    if (ttlMs <= 0) return { state: 'bypass', result: Promise.resolve().then(load) } as const;
    const hit = results.get(key);
    if (hit && hit.expires > now()) return { state: 'hit', result: Promise.resolve(hit.value) } as const;
    results.delete(key);
    const running = pending.get(key);
    if (running) return { state: 'shared', result: running } as const;
    const task = Promise.resolve().then(load).then((value) => {
      if (results.size >= capacity) results.delete(results.keys().next().value!);
      results.set(key, { value, expires: now() + ttlMs });
      return value;
    }).finally(() => pending.delete(key));
    pending.set(key, task);
    return { state: 'miss', result: task } as const;
  }

  function get(key: string, ttlMs: number, load: () => Promise<T>) {
    return request(key, ttlMs, load).result;
  }

  return { get, request, forget: (key: string) => results.delete(key) };
}
