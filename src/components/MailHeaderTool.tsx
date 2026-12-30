'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { useKept } from './useKept';
import { fill, withNote } from '@/i18n/text';
import { classify, parseAddress } from '@/lib/ip';
import { analyse } from '@/lib/mailHeader';
import { Button } from './shadcn/button';
import { Card, Checks, ClearButton, ErrorBox, Footnote, More, Table } from './ui';

// Paste the headers of an e-mail and see its path, delays and the receiving
// server's SPF / DKIM / DMARC verdicts. Read in the browser only.

/** A duration in words. Negative when the clocks of two servers disagree. */
function seconds(value: number | null, t: Dictionary['mailheader']) {
  if (value === null) return '—';
  if (Math.abs(value) < 60) return fill(t.sec, { n: value });
  if (Math.abs(value) < 3600) return fill(t.min, { m: Math.trunc(value / 60), s: Math.abs(value % 60) });
  return fill(t.hour, { h: Math.trunc(value / 3600), m: Math.floor((Math.abs(value) % 3600) / 60) });
}

const isPublic = (ip: string | null) => {
  const address = ip ? parseAddress(ip) : null;
  return !!address && classify(address) === 'global';
};

export default function MailHeaderTool({ t, locale }: { t: Dictionary['mailheader']; locale: Locale }) {
  const [text, setText] = useKept('mail:text', '');
  const [shown, setShown] = useKept('mail:shown', '');
  const result = useMemo(() => (shown ? analyse(shown) : null), [shown]);

  const authItem = (method: 'spf' | 'dkim' | 'dmarc') => {
    const found = result?.auth.find((a) => a.method === method);
    return {
      ok: !found ? ('info' as const) : found.result === 'pass' ? true : ['none', 'neutral'].includes(found.result) ? null : false,
      label: method.toUpperCase(),
      value: found ? withNote(locale, t.results[found.result] ?? found.result, found.detail) : t.notStated,
    };
  };
  const slowest = result?.hops.reduce<{ i: number; delay: number } | null>((best, hop, i) => (hop.delay !== null && (!best || hop.delay > best.delay) ? { i, delay: hop.delay } : best), null);
  const origin = result?.hops.find((h) => isPublic(h.ip));
  const replyDiffers = !!result?.domains.replyTo && result.domains.replyTo !== result.domains.from;
  const returnDiffers = !!result?.domains.returnPath && !!result.domains.from && result.domains.returnPath !== result.domains.from;

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setShown(text);
        }}
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 text-sm">
          <label htmlFor="mail-headers">{locale === 'ja' ? '本文の前の空行までを貼り付けてください。' : 'Paste the headers up to the blank line before the body.'}</label>
          {!text && <button type="button" className="min-h-10 text-primary" onClick={() => setText([
            'Received: from relay.example.org by mx.example.net; Wed, 30 Dec 2026 12:00:03 +0000',
            'Received: from mail.example.org by relay.example.org; Wed, 30 Dec 2026 12:00:00 +0000',
            'Authentication-Results: mx.example.net; spf=pass smtp.mailfrom=example.org; dkim=pass header.d=example.org; dmarc=pass header.from=example.org',
            'From: Sender <sender@example.org>',
            'To: Reader <reader@example.net>',
            'Subject: Example',
          ].join('\n'))}>{locale === 'ja' ? 'サンプルを入力' : 'Use sample headers'}</button>}
        </div>
        <div className="relative">
          <textarea
            id="mail-headers"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            spellCheck={false}
            placeholder={t.placeholder}
            className="block w-full rounded-lg border border-input bg-card p-5 pr-11 font-mono text-[13px] text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
          />
          <span className="absolute right-1.5 top-1.5 block size-10">
            <ClearButton
              show={text.length > 0}
              onClear={() => {
                setText('');
                setShown('');
              }}
              label={t.clear}
              targetId="mail-headers"
            />
          </span>
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-4">
          <Button type="submit" disabled={!text.trim()} className="h-11 rounded-full px-6">
            {t.analyse}
          </Button>
          <span className="text-[13px] text-muted-foreground">{t.private}</span>
        </p>
      </form>
      <div className="mt-5">
        <More label={t.howTo.title}>
          <ul className="list-disc space-y-1 pl-5 text-[15px]">
            {t.howTo.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </More>
      </div>

      {result && (
        <div className="mt-10">
          {result.headers.length === 0 ? (
            <ErrorBox message={t.nothing} />
          ) : (
            <>
              <Checks
                items={[
                  authItem('spf'),
                  authItem('dkim'),
                  authItem('dmarc'),
                  { label: t.travel, value: result.total !== null ? fill(t.travelValue, { time: seconds(result.total, t), hops: result.hops.length }) : fill(t.hopsOnly, { hops: result.hops.length }) },
                  ...(slowest && slowest.delay >= 60 ? [{ ok: null, label: t.slowest, value: fill(t.slowestValue, { n: slowest.i + 1, time: seconds(slowest.delay, t) }) }] : []),
                  ...(origin?.ip
                    ? [{ label: t.origin, value: <Link href={`/${locale}/lookup/ipinfo?q=${encodeURIComponent(origin.ip)}`} className="font-mono">{origin.ip}</Link> }]
                    : []),
                  ...(replyDiffers ? [{ ok: null, label: t.replyTo, value: fill(t.replyDiffers, { reply: result.domains.replyTo ?? '', from: result.domains.from ?? '' }) }] : []),
                  ...(returnDiffers ? [{ label: t.returnPath, value: fill(t.returnDiffers, { returnPath: result.domains.returnPath ?? '', from: result.domains.from ?? '' }) }] : []),
                ]}
              />
              <Footnote>{t.authNote}</Footnote>

              {result.hops.length > 0 && (
                <Card title={t.path}>
                  <Table
                    columns={['#', t.cols.from, t.cols.by, t.cols.with, t.cols.time, t.cols.delay]}
                    rows={result.hops.map((hop, i) => [
                      String(i + 1),
                      <span key="f" className="break-all font-mono text-[13px]">
                        {hop.from ?? '—'}
                        {hop.ip && (
                          <span className="block">
                            {isPublic(hop.ip) ? <Link href={`/${locale}/lookup/ipinfo?q=${encodeURIComponent(hop.ip)}`}>{hop.ip}</Link> : hop.ip}
                          </span>
                        )}
                      </span>,
                      <span key="b" className="break-all font-mono text-[13px]">{hop.by ?? '—'}</span>,
                      hop.with ?? '—',
                      hop.date ? new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'medium' }).format(hop.date) : '—',
                      <span key="d" className={hop.delay !== null && hop.delay >= 60 ? 'font-semibold' : ''}>{i === 0 ? '—' : seconds(hop.delay, t)}</span>,
                    ])}
                    nowrap={[0, 3, 4, 5]}
                    stack
                  />
                </Card>
              )}

              <Card title={t.summaryTitle}>
                <Table
                  columns={[t.cols.name, t.cols.value]}
                  rows={(
                    [
                      ['From', result.summary.from],
                      ['To', result.summary.to],
                      ['Subject', result.summary.subject],
                      ['Date', result.summary.date],
                      ['Reply-To', result.summary.replyTo],
                      ['Return-Path', result.summary.returnPath],
                      ['Message-ID', result.summary.messageId],
                      [t.mailer, result.summary.mailer],
                    ] as [string, string | null][]
                  )
                    .filter(([, v]) => v)
                    .map(([k, v]) => [k, <span key={k} className="break-all">{v}</span>])}
                  nowrap={[0]}
                />
              </Card>

              <More label={fill(t.allHeaders, { n: result.headers.length })}>
                <Table columns={[t.cols.name, t.cols.value]} rows={result.headers.map((h) => [h.name, <span key="v" className="break-all font-mono text-[13px]">{h.value}</span>])} nowrap={[0]} />
              </More>
            </>
          )}
        </div>
      )}
    </>
  );
}
