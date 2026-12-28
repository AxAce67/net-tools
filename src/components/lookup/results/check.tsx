'use client';

import Link from 'next/link';
import { fill } from '@/i18n/text';
import type { CheckData } from '@/lib/server/siteCheck';
import { Card, Checks, ScoreRing, Surface, type Tone } from '../../ui';
import type { Tool } from '../tools';
import type { ResultProps } from './shared';

type Item = CheckData['sections'][number]['items'][number];
type Verdict = Item['verdict'];
type Section = CheckData['sections'][number]['id'];

const OK: Record<Verdict, boolean | null | undefined> = { pass: true, warn: null, fail: false, info: undefined, error: undefined };

// Which detailed tool to open for each section.
const DETAIL_TOOLS: Record<Section, Tool[]> = { web: ['ssl', 'http', 'ipv6'], dns: ['dns', 'whois'], mail: ['mail', 'blacklist'] };

const scoreTone = (score: number | null): Tone => (score === null ? 'neutral' : score >= 75 ? 'good' : score >= 50 ? 'warn' : 'bad');

export function CheckResult({ data, t, locale }: ResultProps<CheckData>) {
  const c = t.check;
  const grade = (score: number | null) => (score === null ? '' : score >= 90 ? c.grades.great : score >= 75 ? c.grades.good : score >= 50 ? c.grades.fair : c.grades.poor);
  // What to fix first: problems, then warnings.
  const items = data.sections.flatMap((section) => section.items);
  const todo = [...items.filter((i) => i.verdict === 'fail'), ...items.filter((i) => i.verdict === 'warn')];
  const text = (item: Item) => {
    const entry = (c.items as Record<string, { label: string } & Partial<Record<Verdict, string>>>)[item.id];
    const sentence = item.verdict === 'error' ? c.error : (entry?.[item.verdict] ?? entry?.pass ?? '');
    // Without a detail to show, its brackets go too: "… (issued by {value})".
    const template = item.value === undefined || item.value === null || item.value === '' ? sentence.replace(/ ?[（(][^（()）]*\{value\}[）)]/, '') : sentence;
    return { label: entry?.label ?? item.id, value: fill(template, { value: item.value ?? '' }) };
  };
  return (
    <>
      <Surface className="mb-8 flex flex-row items-center gap-5 py-5 sm:gap-7 sm:py-7">
        <ScoreRing score={data.score} tone={scoreTone(data.score)} />
        <div className="min-w-0">
          <p className="text-2xl font-semibold sm:text-3xl">{grade(data.score)}</p>
          <p className="mt-1.5 text-sm text-muted-foreground">{c.scoreNote}</p>
        </div>
      </Surface>
      {todo.length > 0 && (
        <div className="mb-8">
          <Card title={fill(c.todo, { count: todo.length })}>
            <Checks items={todo.map((item) => ({ ok: OK[item.verdict], ...text(item) }))} />
          </Card>
        </div>
      )}
      {data.sections.map((section) => (
        <Card key={section.id} title={c.sections[section.id]} aside={data.scores[section.id] !== null ? <span className="font-mono">{fill(c.points, { n: data.scores[section.id] ?? 0 })}</span> : undefined}>
          <Checks items={section.items.map((item) => ({ ok: OK[item.verdict], ...text(item) }))} />
          <p className="flex flex-wrap gap-x-4 border-t border-border py-3 text-sm text-muted-foreground">
            <span>{c.details}</span>
            {DETAIL_TOOLS[section.id].map((tool) => (
              <Link key={tool} href={`/${locale}/lookup/${tool}?q=${encodeURIComponent(data.domain)}`}>
                {t.tools[tool].name}
              </Link>
            ))}
          </p>
        </Card>
      ))}
    </>
  );
}
