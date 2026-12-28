'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from 'cn';
import { pill } from '../../ui';

/** Pills that change one URL parameter (IP family, record type). */
export default function Choice({ name, options, current }: { name: string; options: { value: string; label: string }[]; current: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <p className="mb-3 flex flex-wrap gap-1.5 sm:gap-2">
      {options.map((option) => {
        const next = new URLSearchParams(params.toString());
        if (option.value) next.set(name, option.value);
        else next.delete(name);
        const active = option.value === current;
        return (
          <Link key={option.value} href={`${pathname}?${next}`} aria-current={active ? 'true' : undefined} className={cn(pill(active), 'max-sm:px-2.5')}>
            {option.label}
          </Link>
        );
      })}
    </p>
  );
}
