'use client';

import Link from 'next/link';
import { fill } from '@/i18n/text';
import type { CheckData } from '@/lib/server/siteCheck';
import { Card, Checks, More, Note, ScoreRing, Surface, type Check, type Tone } from '../../ui';
import type { Tool } from '../tools';
import type { ResultProps } from './shared';

type Item = CheckData['sections'][number]['items'][number];
type Verdict = Item['verdict'];
type Section = CheckData['sections'][number]['id'];

const OK: Record<Verdict, Check['ok']> = { pass: true, warn: null, fail: false, info: 'info', error: 'info' };

// Worth having, but nothing is wrong without them.
const OPTIONAL = new Set(['ipv6', 'securityTxt', 'dnssec', 'nsIpv6', 'caa', 'mtaSts', 'tlsRpt', 'mxIpv6']);

// Which detailed tool to open for each section.
const DETAIL_TOOLS: Record<Section, Tool[]> = { web: ['ssl', 'http', 'ipv6'], dns: ['dns', 'whois'], mail: ['mail', 'blacklist'] };

const mark = (item: Item) => (item.verdict === 'warn' && OPTIONAL.has(item.id) ? 'info' : OK[item.verdict]);

const scoreTone = (score: number | null): Tone => (score === null ? 'neutral' : score >= 75 ? 'good' : score >= 50 ? 'warn' : 'bad');

export function CheckResult({ data, t, locale }: ResultProps<CheckData>) {
  const c = t.check;
  const grade = (score: number | null) => (score === null ? '' : score >= 90 ? c.grades.great : score >= 75 ? c.grades.good : score >= 50 ? c.grades.fair : c.grades.poor);
  const items = data.sections.flatMap((section) => section.items);
  // What to fix first: problems, then warnings.
  const open = [...items.filter((i) => i.verdict === 'fail'), ...items.filter((i) => i.verdict === 'warn')];
  const lists = [
    { title: c.todo, items: open.filter((i) => !OPTIONAL.has(i.id)) },
    { title: c.optional, items: open.filter((i) => OPTIONAL.has(i.id)) },
  ];
  const text = (item: Item) => {
    const entry = (c.items as Record<string, { label: string } & Partial<Record<Verdict, string>>>)[item.id];
    const sentence = item.verdict === 'error' ? c.error : (entry?.[item.verdict] ?? entry?.pass ?? '');
    // Without a detail to show, its brackets go too: "… (issued by {value})".
    const template = item.value === undefined || item.value === null || item.value === '' ? sentence.replace(/ ?[（(][^（()）]*\{value\}[）)]/, '') : sentence;
    const value = item.id === 'https' ? (t.ssl.errors[item.value ?? ''] ?? item.value) : item.value;
    return { label: entry?.label ?? item.id, value: fill(template, { value: value ?? '' }) };
  };
  return (
    <>
      <Surface className="flex flex-row items-center gap-5 py-5 sm:gap-7 sm:py-6">
        <ScoreRing score={data.score} tone={scoreTone(data.score)} />
        <div className="min-w-0">
          <p className="text-[22px] font-semibold leading-snug sm:text-[26px]">{grade(data.score)}</p>
          <p className="mt-1 text-[15px]">{lists[0].items.length ? fill(c.summary, { count: lists[0].items.length }) : c.summaryClean}</p>
          <p className="mt-1.5 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
            {data.sections.map((section) => data.scores[section.id] !== null && <span key={section.id}>{c.sections[section.id]} {fill(c.points, { n: data.scores[section.id] ?? 0 })}</span>)}
          </p>
        </div>
      </Surface>
      <div className="mt-8 space-y-8">
        {lists.map((list) => list.items.length > 0 && (
          <Card key={list.title} title={list.title} aside={list.items.length}>
            <Checks items={list.items.map((item) => ({ ok: mark(item), ...text(item), hint: c.advice[item.id] }))} />
          </Card>
        ))}
      </div>
      <div className="mt-8">
        <More label={c.all} aside={items.length}>
          {data.sections.map((section) => (
            <Card key={section.id} title={c.sections[section.id]}>
              <Checks items={section.items.map((item) => ({ ok: mark(item), ...text(item) }))} />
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
