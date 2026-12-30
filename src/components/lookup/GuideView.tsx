'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import SearchBox from '../SearchBox';
import { TOOL_ICONS } from '../icons';
import { PageHeader, pill, Surface } from '../ui';
import { useKept } from '../useKept';
import { useRouter } from 'next/navigation';
import { GUIDES, stepHref, type Guide } from './guides';

/** One problem: what to look at, in which order. Submitting the box opens the first step. */
export default function GuideView({ guide, t, common, locale, mailheader }: { guide: Guide; t: Dictionary['lookup']; common: Dictionary['common']; locale: Locale; mailheader: string }) {
  const router = useRouter();
  const [input, setInput] = useKept('guide:input', '');
  const text = input.trim();
  const g = t.guides[guide];
  const [scope, setScope] = useState('all');
  const steps = GUIDES[guide].filter((step) => guide !== 'moved' || scope === 'all' || (scope === 'web' ? step !== 'mail' : step !== 'ssl'));
  const href = (step: typeof steps[number]) => stepHref(locale, guide, step, text) + (guide === 'moved' && scope !== 'all' ? '&scope=' + scope : '');
  return (
    <div className="max-w-3xl">
      <PageHeader title={g.name} lead={g.lead} />
      <SearchBox id="guide-input" value={input} onChange={setInput} onSubmit={() => text && router.push(href(steps[0]))} placeholder={g.placeholder} submit={t.guideStart} clear={common.clear} />
      <p className="mt-3 px-1 text-sm text-muted-foreground">{({
        site: ['HTTP のエラーに応じて、名前解決・証明書・到達性の確認に進めます。', 'Follow the HTTP error to check DNS, certificates or reachability.'],
        receive: ['受信先の @ より後ろのドメインを入力してください。', 'Enter the domain after @ in the recipient address.'],
        junk: ['差出人のドメインを入力します。送信 IP はメールヘッダーで確認できます。', 'Enter the sender domain. Check the headers for the actual sending IP.'],
        moved: ['DNS の反映画面で移行先の値を入力し、各拠点の回答と照合できます。', 'Enter the new value on the propagation page to compare it with each region.'],
        owner: ['登録者、配信事業者、経路を広告する事業者はそれぞれ異なる場合があります。', 'The registrant, hosting provider and routing operator may differ.'],
      })[guide][locale === 'ja' ? 0 : 1]}</p>
      {guide === 'moved' && <div className="mt-3 flex gap-2">
        {['all', 'web', 'mail'].map((id, i) => <button key={id} type="button" aria-pressed={scope === id}
          onClick={() => setScope(id)} className={pill(scope === id)}>{(locale === 'ja' ? ['すべて', 'Web', 'メール'] : ['All', 'Web', 'Email'])[i]}</button>)}
      </div>}
      <Surface className="mt-4 px-2 sm:px-3">
        <ol>
          {steps.map((step, i) => {
            const Icon = TOOL_ICONS[step];
            return (
              <li key={step}>
                <Link href={href(step)} className="flex min-h-16 items-center gap-3 rounded-md px-2 py-2 text-foreground hover:bg-accent hover:no-underline">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-medium text-secondary-foreground">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold leading-snug">{g.steps[(GUIDES[guide] as readonly string[]).indexOf(step)]}</span>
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
