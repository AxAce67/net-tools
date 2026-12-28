'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { pill } from '../../ui';

/** Pills that change one URL parameter (IP family, record type). */
export default function Choice({ name, options, current }: { name: string; options: { value: string; label: string }[]; current: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <p className="mb-4 flex flex-wrap gap-2">
      {options.map((option) => {
        const next = new URLSearchParams(params.toString());
        if (option.value) next.set(name, option.value);
        else next.delete(name);
        const active = option.value === current;
        return (
          <Link key={option.value} href={`${pathname}?${next}`} aria-current={active ? 'true' : undefined} className={pill(active)}>
            {option.label}
          </Link>
        );
      })}
    </p>
  );
}
