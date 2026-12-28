'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import SearchBox from '../SearchBox';
import { TOOL_ICONS } from '../icons';
import { PageHeader, Surface } from '../ui';
import { useKept } from '../useKept';
import { useRouter } from 'next/navigation';
import { GUIDES, stepHref, type Guide } from './guides';

/** One problem: what to look at, in which order. Submitting the box opens the first step. */
export default function GuideView({ guide, t, common, locale, mailheader }: { guide: Guide; t: Dictionary['lookup']; common: Dictionary['common']; locale: Locale; mailheader: string }) {
  const router = useRouter();
  const [input, setInput] = useKept('finder', '');
  const text = input.trim();
  const g = t.guides[guide];
  const steps = GUIDES[guide];
  return (
    <div className="max-w-3xl">
      <PageHeader title={g.name} lead={g.lead} />
      <SearchBox id="guide-input" value={input} onChange={setInput} onSubmit={() => text && router.push(stepHref(locale, guide, steps[0], text))} placeholder={g.placeholder} submit={t.guideStart} clear={common.clear} />
      <Surface className="mt-4 px-2 sm:px-3">
        <ol>
          {steps.map((step, i) => {
            const Icon = TOOL_ICONS[step];
            return (
              <li key={step}>
                <Link href={stepHref(locale, guide, step, text)} className="flex min-h-16 items-center gap-3 rounded-2xl px-3 py-2 text-foreground hover:bg-accent hover:no-underline">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-[15px] font-semibold text-secondary-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-snug">{g.steps[i]}</span>
                    <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                      <Icon aria-hidden className="size-3.5" />
                      {step === 'mailheader' ? mailheader : t.tools[step].name}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ol>
      </Surface>
    </div>
  );
}
