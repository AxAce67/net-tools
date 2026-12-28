'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';

// State that outlives its page. Switching the language opens the same page at
// another address, which would throw away results, typed text and running
// tests; kept here, they carry over (a running test goes on). It is only in
// this tab's memory and gone with a reload.

const values = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();

/** useState under a name shared by both languages. Keep data in it, not finished sentences. */
export function useKept<T>(key: string, initial: T): [T, (next: T | ((current: T) => T)) => void] {
  const [first] = useState(() => initial);
  const read = () => (values.has(key) ? (values.get(key) as T) : first);
  const subscribe = useCallback(
    (changed: () => void) => {
      const group = listeners.get(key) ?? new Set();
      listeners.set(key, group.add(changed));
      return () => void group.delete(changed);
    },
    [key],
  );
  const value = useSyncExternalStore(subscribe, read, () => first);
  const set = useCallback(
    (next: T | ((current: T) => T)) => {
      const current = values.has(key) ? (values.get(key) as T) : first;
      values.set(key, typeof next === 'function' ? (next as (current: T) => T)(current) : next);
      listeners.get(key)?.forEach((changed) => changed());
    },
    [key, first],
  );
  return [value, set];
}
