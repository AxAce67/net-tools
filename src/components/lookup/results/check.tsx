'use client';

import Link from 'next/link';
import { fill } from '@/i18n/text';
import type { CheckData } from '@/lib/server/siteCheck';
import { checkLists, checkMark, checkText, gradeOf, scoreTone } from '@/lib/verdicts';
import { Card, Checks, More, Note, ScoreRing, Surface } from '../../ui';
import { detailFor } from '../guides';
import type { Tool } from '../tools';
import type { ResultProps } from './shared';

type Section = CheckData['sections'][number]['id'];

// Which detailed tool to open for each section.
const DETAIL_TOOLS: Record<Section, Tool[]> = { web: ['ssl', 'http', 'ipv6'], dns: ['dns', 'whois'], mail: ['mail', 'blacklist'] };

export function CheckResult({ data, t, locale }: ResultProps<CheckData>) {
  const c = t.check;
  const { items, todo, optional } = checkLists(data);
  const unknown = items.filter((item) => item.verdict === 'error');
  const detail = (id: string) => detailFor(id, data.sections.find((section) => section.items.some((item) => item.id === id))?.id ?? '');
  const pending = locale === 'ja' ? '判定できなかった項目' : 'Inconclusive checks';
  const lists = [
    { title: c.todo, items: todo },
    { title: pending, items: unknown },
    { title: c.optional, items: optional },
  ];
  return (
    <>
      <Surface className="flex flex-row items-center gap-5 py-5 sm:gap-7 sm:py-6">
        <ScoreRing score={data.score} tone={scoreTone(data.score)} />
        <div className="min-w-0">
          <p className="text-[22px] font-semibold leading-snug sm:text-[26px]">{gradeOf(data.score, c)}</p>
          <p className="mt-1 text-[15px]">{lists[0].items.length ? fill(c.summary, { count: lists[0].items.length }) : c.summaryClean}</p>
          <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
            {!!unknown.length && <span className="text-warn">{pending} · {unknown.length}</span>}
            {data.sections.map((section) => data.scores[section.id] !== null && <span key={section.id}>{c.sections[section.id]} {fill(c.points, { n: data.scores[section.id] ?? 0 })}</span>)}
          </p>
        </div>
      </Surface>
      <div className="mt-5 space-y-5">
        {lists.map((list) => list.items.length > 0 && (
          <Card key={list.title} title={list.title} aside={list.items.length}>
            <Checks items={list.items.map((item) => ({ ok: checkMark(item), ...checkText(item, t), hint: <>
              {item.verdict !== 'error' && c.advice[item.id]}
              <Link className="block w-fit py-1" href={`/${locale}/lookup/${detail(item.id)}?q=${encodeURIComponent(data.domain)}`}>
                {t.tools[detail(item.id)].name} {locale === 'ja' ? 'で確認' : 'details'} →
              </Link>
            </> }))} />
          </Card>
        ))}
      </div>
      <div className="mt-4">
        <More label={c.all} aside={items.length}>
          {data.sections.map((section) => (
            <Card key={section.id} title={c.sections[section.id]}>
              <Checks items={section.items.map((item) => ({ ok: checkMark(item), ...checkText(item, t) }))} />
              <p className="flex flex-wrap items-center gap-x-4 border-t border-border py-2 text-sm text-muted-foreground">
                <span>{c.details}</span>
                {DETAIL_TOOLS[section.id].map((tool) => (
                  <Link key={tool} href={`/${locale}/lookup/${tool}?q=${encodeURIComponent(data.domain)}`} className="py-1.5">
                    {t.tools[tool].name}
                  </Link>
                ))}
              </p>
            </Card>
          ))}
          <Note>{c.scoreNote}</Note>
        </More>
      </div>
    </>
  );
}
