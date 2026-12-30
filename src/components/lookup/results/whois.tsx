'use client';

import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, withNote } from '@/i18n/text';
import type { WhoisData } from '@/lib/server/rdap';
import { expiryTone } from '@/lib/verdicts';
import { Card, Checks, Flag, Hero, More, Note, Row, Table } from '../../ui';
import { date, daysUntil, Lines, Mono, ToolLink, type ResultProps } from './shared';

type Contact = Extract<WhoisData['result'], { source: 'rdap' }>['contacts'][number];

function Contacts({ contacts, abuse, w, sep }: { contacts: Contact[]; abuse: string | null; w: Dictionary['lookup']['whois']; sep: string }) {
  if (!contacts.length && !abuse) return null;
  return (
    <Card title={w.contacts}>
      {contacts.length > 0 && (
        <Table
          columns={[w.type, w.name, w.handle]}
          rows={contacts.map((c) => [c.roles.map((r) => w.roles[r] ?? r).join(sep) || '—', [...new Set([c.name, c.org].filter(Boolean))].join(' / '), c.handle ?? ''])}
          mono={[2]}
          stack
        />
      )}
      {abuse && <Row label={w.roles.abuse} mono>{abuse}</Row>}
    </Card>
  );
}

const DAY = 86_400_000;

/** A registry's status code in words; the code itself only where there are none for it. */
function Status({ code, meanings }: { code: string; meanings: Record<string, string> }) {
  // "clientTransferProhibited https://icann.org/epp#…", "client transfer prohibited"
  const name = code.replace(/\(?https?:.*$/, '').trim();
  return (
    <span className="block" title={name}>
      {meanings[name.replace(/[\s_-]/g, '').toLowerCase()] ?? name}
    </span>
  );
}

/** What matters about a registered name: how long it still runs, and since when it exists. */
function DomainSummary({ name, registrar, registrant, registered, expires, updated, nameServers, status, dnssec, t, locale }: {
  name: string;
  registrar: string | null;
  registrant?: string | null;
  registered?: string | null;
  expires?: string | null;
  updated?: string | null;
  nameServers: string[];
  status: string[];
  dnssec?: boolean | null;
  t: Dictionary['lookup'];
  locale: Locale;
}) {
  const w = t.whois;
  const days = expires ? daysUntil(expires) : null;
  const tone = expiryTone(days);
  const years = registered ? Math.floor((Date.now() - new Date(registered).getTime()) / (365.25 * DAY)) : null;
  return (
    <>
      {days === null ? (
        <Hero note={w.noExpiry}>{name}</Hero>
      ) : (
        <Hero tone={tone} note={fill(w.until, { date: date(expires, locale) ?? '' })}>{fill(days >= 0 ? w.left : w.over, { days: Math.abs(days) })}</Hero>
      )}
      <Checks
        items={[
          { label: w.registered, value: registered ? withNote(locale, date(registered, locale) ?? '—', years ? fill(w.years, { count: years }) : null) : '—' },
          ...(updated ? [{ label: w.updated, value: date(updated, locale) }] : []),
          { label: w.registrar, value: registrar || (locale === 'ja' ? '回答に記載なし' : 'Not provided') },
          ...(registrant !== undefined ? [{ label: w.roles.registrant, value: registrant || (locale === 'ja' ? '回答に記載なし' : 'Not provided') }] : []),
          ...(dnssec === null || dnssec === undefined ? [] : [{ label: w.dnssec, value: dnssec ? t.dns.signed : t.dns.unsigned }]),
          { label: w.nameServers, value: nameServers.length ? <Lines items={nameServers.map((host) => <ToolLink key={host} tool="dns" q={host} />)} /> : '—' },
          { label: w.status, value: status.length ? status.map((code) => <Status key={code} code={code} meanings={w.statuses} />) : '—' },
        ]}
      />
    </>
  );
}

export function WhoisResult({ data, t, common, locale }: ResultProps<WhoisData>) {
  const w = t.whois;
  const r = data.result;
  if (r.source === 'whois') {
    return (
      <>
        <DomainSummary name={r.name} {...r.fields} t={t} locale={locale} />
        <More label={withNote(locale, w.raw, r.server)}>
          <pre className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed">{r.raw}</pre>
        </More>
      </>
    );
  }
  const abuse = r.abuse ? [r.abuse.email, r.abuse.phone].filter(Boolean).join(' / ') : null;
  const source = (
    <Note>
      {w.source}:{' '}
      <a href={r.url} rel="noopener" className="break-all font-mono">
        {r.url}
      </a>
    </Note>
  );
  if (r.kind === 'domain') {
    return (
      <>
        <DomainSummary name={r.name} registrar={r.registrar} registered={r.events.registration} expires={r.events.expiration} updated={r.events['last changed']} nameServers={r.nameServers} status={r.status} dnssec={r.dnssec} t={t} locale={locale} />
        {(r.contacts.length > 0 || abuse) && (
          <div className="mt-5">
            <Contacts contacts={r.contacts} abuse={abuse} w={w} sep={common.sep} />
          </div>
        )}
        {source}
      </>
    );
  }
  return (
    <>
      <Hero note={r.range}>{r.name ?? data.query}</Hero>
      <Checks
        items={[
          { label: w.country, value: r.country ? <><Flag code={r.country} />{withNote(locale, new Intl.DisplayNames(locale, { type: 'region', fallback: 'code' }).of(r.country.toUpperCase()) ?? r.country, r.country)}</> : '—' },
          { label: w.handle, value: <Mono>{r.handle ?? '—'}</Mono> },
          ...(r.kind === 'ip' && r.cidrs.length ? [{ label: 'CIDR', value: <Lines items={r.cidrs} /> }] : []),
          ...(r.kind === 'ip' && r.type ? [{ label: w.type, value: r.type }] : []),
          { label: w.registered, value: date(r.events.registration, locale) ?? '—' },
          { label: w.updated, value: date(r.events['last changed'], locale) ?? '—' },
        ]}
      />
      <div className="mt-5">
        <Contacts contacts={r.contacts} abuse={abuse} w={w} sep={common.sep} />
      </div>
      {source}
    </>
  );
}
