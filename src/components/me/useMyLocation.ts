'use client';

import { useEffect, useState } from 'react';
import { fetchMyIp, type MyIp } from '@/lib/myIp';

type MyLocation = NonNullable<MyIp['location']>;

/** The visitor's approximate location, from this site's own IP lookup; null until (or unless) it is known. */
export function useMyLocation(): MyLocation | null {
  const [location, setLocation] = useState<MyLocation | null>(null);
  useEffect(() => {
    fetchMyIp()
      .then((me) => setLocation(me.location ?? null))
      .catch(() => {});
  }, []);
  return location;
}
