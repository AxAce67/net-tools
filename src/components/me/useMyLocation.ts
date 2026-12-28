'use client';

import { useEffect } from 'react';
import { fetchMyIp, type MyIp } from '@/lib/myIp';
import { useKept } from '../useKept';

type MyLocation = NonNullable<MyIp['location']>;

/** The visitor's approximate location, from this site's own IP lookup; null until (or unless) it is known. */
export function useMyLocation(): MyLocation | null {
  const [location, setLocation] = useKept<MyLocation | null>('me:location', null);
  useEffect(() => {
    fetchMyIp()
      .then((me) => setLocation(me.location ?? null))
      .catch(() => {});
  }, [setLocation]);
  return location;
}
