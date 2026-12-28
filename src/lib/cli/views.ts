import type { Dictionary } from '../../i18n/ja.ts';
import type { Locale } from '../../i18n/locales.ts';
import { fill, listText, withNote } from '../../i18n/text.ts';
import { AGENTS } from '../agents.ts';
import { date, daysUntil, ttlText } from '../dates.ts';
import { classify, expandAddress, formatAddress, parseCidr } from '../ip.ts';
import { dmarcStrength, spfStrength, type Strength } from '../mailPolicy.ts';
import { guessedPlace, placeName, probePlace, providerName } from '../place.ts';
import { average, isAnycast } from '../routeMap.ts';
import type { BgpData } from '../server/bgp.ts';
import type { DnsData } from '../server/dnsCheck.ts';
import type { BlacklistData } from '../server/dnsbl.ts';
import type { HttpData } from '../server/httpCheck.ts';
import type { Ipv6Data } from '../server/ipv6Check.ts';
import type { IpInfoData } from '../server/lookup.ts';
import type { MailData } from '../server/mail.ts';
import type { PingData, PropagationData, RouteData } from '../server/measure.ts';
import type { WhoisData } from '../server/rdap.ts';
import type { CheckData } from '../server/siteCheck.ts';
import type { SmtpData } from '../server/smtp.ts';
import type { StackData } from '../server/stack.ts';
import type { SubdomainsData } from '../server/subdomains.ts';
import type { SslData } from '../server/tls.ts';
import type { WorldDns, WorldPing } from '../server/world.ts';
import { subnetOf } from '../subnet.ts';
import { checkLists, checkMark, checkText, companyName, dnsConsistent, expiryTone, gradeOf, issuerName, rpkiTone, runBy, scoreTone, smtpVerdict, type CheckItem, type Ok } from '../verdicts.ts';
import type { Block, Line, Page } from './print.ts';

// Each tool's answer for a terminal: the same verdict and words as its view in
// src/components/lookup/results, with what those fold away left out or listed.

type Context = { t: Dictionary; locale: Locale };
type View<Data> = (data: Data, context: Context) => Page;

const bare = (name: string) => name.replace(/\.$/, '');
const orDash = (items: string[]) => (items.length ? items : ['—']);
const ms = (value: number) => `${value.toFixed(1)} ms`;

export const check: View<CheckData> = (data, { t }) => {
  const c = t.lookup.check;
  const { todo, optional } = checkLists(data);
  const line = (item: CheckItem, hint: boolean): Line => ({ ok: checkMark(item), ...checkText(item, t.lookup), hint: hint ? c.advice[item.id] : null });
  return {
    tone: scoreTone(data.score),
    headline: `${data.score ?? '—'} / 100  ${gradeOf(data.score, c)}`,
    note: [todo.length ? fill(c.summary, { count: todo.length }) : c.summaryClean],
    blocks: [
      { title: c.todo, lines: todo.map((item) => line(item, true)) },
      { title: c.optional, lines: optional.map((item) => line(item, true)) },
      ...data.sections.map((section) => ({ title: `${c.sections[section.id]}${data.scores[section.id] === null ? '' : `  ${fill(c.points, { n: data.scores[section.id]! })}`}`, lines: section.items.map((item) => line(item, false)) })),
    ],
  };
};

export const stack: View<StackData> = (data, { t, locale }) => {
  const s = t.lookup.stack;
  const names = (...categories: string[]) => data.findings.filter((f) => categories.includes(f.category)).map((f) => companyName(f.name, locale));
  const list = (items: string[]) => (items.length ? items.join(t.common.sep) : s.unknown);
  const orgs = [...new Set(data.networks.map((n) => (n.org ? withNote(locale, n.org, n.asn ? `AS${n.asn}` : null) : n.ip)))];
  const protocols = [data.protocols.http3 ? 'HTTP/3' : data.protocols.http2 ? 'HTTP/2' : '', data.protocols.tls?.replace('TLSv', 'TLS ') ?? '', data.protocols.hsts ? 'HSTS' : ''].filter(Boolean);
  const carriers = names('cdn', 'hosting');
  const extras = names('service', 'analytics', 'library', 'security');
  return {
    headline: carriers[0] ?? orgs[0] ?? s.unknown,
    note: carriers.length || orgs.length ? s.heroNote : null,
    blocks: [
      {
        lines: [
          ...(carriers.length > 1 ? [{ label: s.delivery, value: list(carriers.slice(1)) }] : []),
          { label: s.network, value: orgs.length ? orgs : s.unknown },
          { label: s.software, value: list(names('server', 'framework', 'cms')) },
          { label: s.dns, value: runBy('dns', data, s, locale) },
          { label: s.mail, value: runBy('mail', data, s, locale) },
          { label: s.certificate, value: data.certificate ? fill(s.certValue, { issuer: issuerName(data.certificate, locale), days: data.certificate.daysLeft }) : s.unknown },
          { label: s.protocols, value: list(protocols) },
          ...(extras.length ? [{ label: s.extras, value: list(extras) }] : []),
        ],
      },
      { title: s.evidenceTitle, rows: data.findings.map((f) => [companyName(f.name, locale), s.categories[f.category] ?? f.category, f.evidence]) },
      { title: s.servicesTitle, rows: data.services.map((x) => [x.name, x.evidence]) },
    ],
    foot: s.note,
  };
};

/** `pings` are of the first address, to tell whether many machines answer for it. */
export const ipinfo: View<IpInfoData & { pings?: PingData['results'] }> = (data, { t, locale }) => {
  const x = t.lookup.ipinfo;
  const only = data.addresses.length === 1 ? data.addresses[0] : null;
  return {
    headline: only ? (providerName(only.asn, locale) ?? only.ip) : (data.domain ?? ''),
    note: only ? (data.domain ? `${data.domain} (${only.ip})` : only.ip) : null,
    blocks: data.addresses.map((info, i) => {
      const anycast = i === 0 && !!data.pings && isAnycast(data.pings);
      return {
        title: only ? undefined : info.ip,
        lines: [
          { label: x.place, value: anycast ? x.anycast : (placeName(info.location, info.country, locale) ?? t.common.unknown), hint: anycast ? null : guessedPlace(info.location, locale, t.common.guess) },
          ...(only ? [] : [{ label: x.provider, value: providerName(info.asn, locale) ?? t.common.unknown }]),
          ...(info.kind ? [{ label: x.kind, value: x.kinds[info.kind] }] : []),
          { label: x.network, value: info.network ?? t.common.unknown },
          { label: x.hostname, value: info.hostname ?? (info.hostnameFailed ? x.hostnameFailed : x.none), hint: info.hostname && info.hostnameConfirmed !== null ? (info.hostnameConfirmed ? x.confirmedYes : x.confirmedNo) : null },
          ...(info.abuse.length ? [{ label: x.abuse, value: info.abuse }] : []),
        ],
      };
    }),
    foot: x.approx,
  };
};

export const ping: View<PingData> = (data, { t }) => {
  const m = t.lookup.measure;
  const measured = data.results.filter((r) => !r.error);
  const replies = measured.flatMap((r) => (average(r.times) === null ? [] : [{ region: r.region, avg: average(r.times)! }]));
  const fastest = [...replies].sort((a, b) => a.avg - b.avg)[0];
  return {
    tone: !measured.length ? 'warn' : !replies.length ? 'bad' : replies.length < measured.length ? 'warn' : 'good',
    headline: !measured.length ? m.failed : !replies.length ? m.reachNone : replies.length < measured.length ? m.reachSome : replies.length < AGENTS.length ? m.reachMeasured : m.reachAll,
    note: fastest ? fill(m.fastest, { region: t.common.regions[fastest.region], ms: fastest.avg.toFixed(1) }) : measured.length ? m.silent : null,
    blocks: [
      {
        lines: data.results.map((r): Line => {
          const avg = average(r.times);
          return {
            ok: r.error ? 'info' : r.received === r.sent ? true : r.received ? null : false,
            label: t.common.regions[r.region],
            value: r.error ? (t.lookup.errors[r.error] ?? m.failed) : avg === null ? m.noReply : ms(avg),
            hint: avg === null ? r.address : [r.address, `${m.min} ${Math.min(...r.times!).toFixed(1)}`, `${m.max} ${Math.max(...r.times!).toFixed(1)}`, fill(m.received, { received: r.received ?? 0, sent: r.sent ?? 0 })].filter(Boolean).join(' / '),
          };
        }),
      },
    ],
  };
};

export const route: View<RouteData> = (data, { t }) => {
  const m = t.lookup.measure;
  return {
    headline: data.host,
    blocks: data.results.map((r) => ({
      title: `${m.routeFrom} ${t.common.regions[r.region]}`,
      ...(r.error || !r.hubs ? { lines: [{ value: t.lookup.errors[r.error ?? ''] ?? m.failed }] } : { rows: [['#', m.hopHost, m.loss, 'ms'], ...r.hubs.map((h) => [`${h.hop}`, h.host ?? '???', `${Math.round(h.loss)}%`, h.loss === 100 ? '—' : h.avg.toFixed(1)])] }),
    })),
  };
};

export const propagation: View<PropagationData> = (data, { t }) => {
  const m = t.lookup.measure;
  const answered = data.results.filter((r) => !r.error);
  const same = answered.every((r) => (r.values ?? []).join('|') === (answered[0]?.values ?? []).join('|'));
  return {
    tone: answered.length && same ? 'good' : 'warn',
    headline: !answered.length ? m.failed : !same ? m.differs : answered.length < data.results.length ? m.sameMeasured : m.same,
    note: !answered.length ? null : !same ? m.differsNote : answered.length < data.results.length ? null : m.sameNote,
    blocks: [{ title: data.type, lines: data.results.map((r) => ({ label: t.common.regions[r.region], value: r.error ? (t.lookup.errors[r.error] ?? m.failed) : r.values?.length ? r.values : m.none })) }],
  };
};

export const world: View<WorldPing | WorldDns> = (data, { t, locale }) => {
  const w = t.lookup.world;
  const place = (r: { country: string; city: string }) => probePlace(r, locale);
  const foot = `${w.source} Globalping`;
  if (data.kind === 'ping') {
    const measured = data.results.filter((r) => !r.failed);
    const order = (r: WorldPing['results'][number]) => (r.failed ? 1e9 : (r.ms ?? 1e8));
    return {
      headline: measured.length ? fill(w.reached, { n: measured.filter((r) => r.ms !== null).length, total: measured.length }) : w.nobody,
      blocks: [{ rows: [...data.results].sort((a, b) => order(a) - order(b)).map((r) => [place(r), r.failed ? w.failed : r.ms === null ? w.noReply : ms(r.ms), r.network]) }],
      foot,
    };
  }
  const answers = new Set(data.results.filter((r) => !r.failed).map((r) => r.values.join('\n')));
  const answered = data.results.filter((r) => !r.failed).length;
  return {
    headline: !answered ? w.nobody : answers.size === 1 ? fill(w.same, { n: answered }) : fill(w.differs, { n: answers.size }),
    note: answers.size > 1 ? t.lookup.measure.differsNote : null,
    blocks: [{ lines: data.results.map((r) => ({ label: place(r), value: r.failed ? w.failed : r.values.length ? r.values : t.lookup.measure.none })) }],
    foot,
  };
};

export const dns: View<DnsData> = (data, { t, locale }) => {
  const d = t.lookup.dns;
  if (data.kind === 'ip') {
    return { headline: data.ptr.length ? bare(data.ptr[0].data) : d.none, note: d.ptr, blocks: [{ rows: data.ptr.map((a) => [data.name, 'PTR', bare(a.data), ttlText(a.ttl, locale)]) }] };
  }
  const { records, dnssec } = data;
  const addresses = [...(records.A ?? []), ...(records.AAAA ?? [])].map((a) => a.data);
  const some = Object.values(records).some((answers) => answers?.length);
  const consistent = dnsConsistent(data);
  return {
    tone: dnssec.broken ? 'bad' : undefined,
    headline: dnssec.broken ? d.broken : (addresses[0] ?? (data.status === 'SERVFAIL' ? t.lookup.errors.dns_failed : data.status === 'NXDOMAIN' ? t.lookup.errors.unknown_name : d.noAddress)),
    note: dnssec.broken ? d.brokenNote : addresses.length > 1 ? fill(d.moreAddresses, { domain: data.domain, count: addresses.length - 1 }) : addresses.length ? fill(d.address, { domain: data.domain }) : null,
    blocks: [
      some && !dnssec.broken && {
        lines: [
          { ok: dnssec.signed ? dnssec.validated : 'info', label: d.dnssec, value: dnssec.signed ? listText(locale, [d.signed, dnssec.validated ? d.validated : d.notValidated]) : d.unsigned },
          { ok: consistent ? true : 'info', label: d.compare, value: consistent ? d.same : d.differs },
        ],
      },
      { title: d.records, rows: Object.entries(records).flatMap(([type, answers]) => (answers === null ? [[type, '', t.common.unknown]] : answers.map((a) => [type, ttlText(a.ttl, locale), a.data]))) },
    ],
  };
};

export const whois: View<WhoisData> = (data, { t, locale }) => {
  const w = t.lookup.whois;
  const r = data.result;
  if (r.source === 'rdap' && r.kind !== 'domain') {
    return {
      headline: r.name ?? data.query,
      note: r.range,
      blocks: [
        {
          lines: [
            { label: w.country, value: r.country ? (new Intl.DisplayNames(locale, { type: 'region', fallback: 'code' }).of(r.country.toUpperCase()) ?? r.country) : '—' },
            { label: w.handle, value: r.handle ?? '—' },
            ...(r.kind === 'ip' && r.cidrs.length ? [{ label: 'CIDR', value: r.cidrs }] : []),
            { label: w.registered, value: date(r.events.registration, locale) ?? '—' },
            { label: w.updated, value: date(r.events['last changed'], locale) ?? '—' },
          ],
        },
        contacts(r.contacts, r.abuse, t),
      ],
      foot: `${w.source}: ${r.url}`,
    };
  }
  const f =
    r.source === 'whois'
      ? r.fields
      : { registrar: r.registrar, registrant: null, registered: r.events.registration, expires: r.events.expiration, updated: r.events['last changed'], nameServers: r.nameServers, status: r.status, dnssec: r.dnssec };
  const days = f.expires ? daysUntil(f.expires) : null;
  const meaning = (code: string) => {
    const name = code.replace(/\(?https?:.*$/, '').trim();
    return w.statuses[name.replace(/[\s_-]/g, '').toLowerCase() as keyof typeof w.statuses] ?? name;
  };
  const secure = (f as { dnssec?: boolean | null }).dnssec;
  return {
    tone: expiryTone(days),
    headline: days === null ? r.name : fill(days >= 0 ? w.left : w.over, { days: Math.abs(days) }),
    note: days === null ? w.noExpiry : fill(w.until, { date: date(f.expires, locale) ?? '' }),
    blocks: [
      {
        lines: [
          { label: w.registered, value: date(f.registered, locale) ?? '—' },
          ...(f.updated ? [{ label: w.updated, value: date(f.updated, locale)! }] : []),
          ...(f.registrar ? [{ label: w.registrar, value: f.registrar }] : []),
          ...(f.registrant ? [{ label: w.roles.registrant, value: f.registrant }] : []),
          ...(secure === null || secure === undefined ? [] : [{ label: w.dnssec, value: secure ? t.lookup.dns.signed : t.lookup.dns.unsigned }]),
          { label: w.nameServers, value: orDash(f.nameServers) },
          { label: w.status, value: orDash(f.status.map(meaning)) },
        ],
      },
      r.source === 'rdap' && contacts(r.contacts, r.abuse, t),
    ],
    foot: `${w.source}: ${r.source === 'rdap' ? r.url : r.server}`,
  };
};

type Rdap = Extract<WhoisData['result'], { source: 'rdap' }>;

function contacts(list: Rdap['contacts'], abuse: Rdap['abuse'], t: Dictionary): Block {
  const w = t.lookup.whois;
  return {
    title: w.contacts,
    lines: [
      ...list.map((c) => ({ label: c.roles.map((role) => w.roles[role] ?? role).join(t.common.sep) || '—', value: [...new Set([c.name, c.org].filter(Boolean))].join(' / ') || (c.handle ?? '—') })),
      ...(abuse ? [{ label: w.roles.abuse, value: [abuse.email, abuse.phone].filter(Boolean).join(' / ') }] : []),
    ],
  };
}

export const ssl: View<SslData> = (data, { t, locale }) => {
  const s = t.lookup.ssl;
  const leaf = data.chain.at(0);
  const weak = data.versions.TLSv1 || data.versions['TLSv1.1'];
  const unsure = !weak && (data.versions.TLSv1 === null || data.versions['TLSv1.1'] === null); // the server stayed silent
  const over = !!leaf && leaf.daysLeft < 0;
  const bad = !leaf || !data.authorized || over || data.revoked === true;
  const reason = data.revoked ? s.errors.CERT_REVOKED : (s.errors[data.authorizationError ?? ''] ?? data.authorizationError);
  return {
    tone: bad ? 'bad' : leaf.endsSoon ? 'warn' : 'good',
    headline: over ? s.over : bad ? s.invalid : leaf.endsSoon ? s.soon : s.valid,
    note: over || !bad ? fill(over ? s.sinceDate : s.untilDate, { date: date(leaf!.validTo, locale) ?? '', days: Math.abs(leaf!.daysLeft) }) : reason,
    blocks: [
      {
        lines: [
          { ok: weak ? null : unsure ? 'info' : true, label: s.versions, value: weak ? s.weak : unsure ? t.common.unknown : s.modernOnly, hint: weak ? t.lookup.check.advice.oldTls : null },
          ...(data.authorized ? [{ ok: data.revoked === null ? ('info' as const) : !data.revoked, label: s.revocation, value: data.revoked === null ? s.revokedUnknown : data.revoked ? s.revoked : s.notRevoked }] : []),
          { ok: data.postQuantum ? true : 'info', label: s.quantum, value: data.postQuantum === null ? t.common.unknown : data.postQuantum ? s.quantumYes : s.quantumNo },
        ],
      },
      {
        title: s.certDetails,
        lines: [
          { label: s.issuer, value: leaf ? issuerName(leaf, locale) : '—' },
          { label: s.checked, value: leaf?.organization ? withNote(locale, leaf.organization, leaf.country) : s.domainOnly },
          { label: s.address, value: data.address ?? '—' },
          { label: s.protocol, value: data.protocol ?? '—' },
          { label: s.cipher, value: data.cipher ?? '—' },
          { label: s.keyExchange, value: data.keyExchange ?? '—' },
          { label: s.key, value: leaf?.keyType || '—' },
          { label: s.serial, value: leaf?.serial ?? '—' },
          { label: s.fingerprint, value: leaf?.fingerprint256 ?? '—' },
        ],
      },
      { title: s.chain, rows: data.chain.map((c) => [c.subject, date(c.validTo, locale) ?? '', c.issuer]) },
      { title: s.san, lines: leaf ? [{ value: leaf.san }] : [] },
    ],
  };
};

export const http: View<HttpData> = (data, { t }) => {
  const h = t.lookup.http;
  const last = data.hops[data.hops.length - 1];
  const header = (name: string) => last.headers.find(([key]) => key === name)?.[1] ?? '—';
  const present = data.security.filter((x) => x.present).length;
  const works = data.final.status < 400;
  return {
    tone: data.challenged ? 'warn' : works ? 'good' : 'bad',
    headline: data.challenged ? h.challenged : works ? h.ok : fill(h.notOk, { status: data.final.status }),
    note: [data.final.url, [data.final.status, `${data.hops.reduce((sum, hop) => sum + hop.ms, 0)} ms`].join(t.common.sep)],
    blocks: [
      {
        lines: [
          ...(data.httpsRedirect !== null ? [{ ok: data.httpsRedirect, label: h.httpsRedirect, value: data.httpsRedirect ? h.toHttps : h.noHttps, hint: data.httpsRedirect ? null : t.lookup.check.advice.redirect }] : []),
          { ok: present >= 4 ? true : null, label: h.security, value: fill(h.securityCount, { n: present, total: data.security.length }) },
          ...(data.challenged ? [{ ok: 'info' as const, label: h.whatNow, value: h.challengedNote }] : []),
          { label: 'HTTP/3', value: data.http3 ? h.http3 : h.noHttp3 },
          { label: h.server, value: data.final.server ?? '—' },
          { label: h.compression, value: header('content-encoding') },
          { label: h.cache, value: header('cache-control') },
        ],
      },
      data.hops.length > 1 && { title: h.redirects, rows: data.hops.map((hop) => [`${hop.status}`, `${hop.ms} ms`, hop.url]) },
      { title: h.security, rows: data.security.map((x) => [x.name, x.present ? h.present : h.missing, h.hints[x.name] ?? '']) },
    ],
  };
};

const STRENGTH: Record<Strength, Ok> = { good: true, weak: null, broken: false, missing: false };

export const mail: View<MailData> = (data, { t, locale }) => {
  const m = t.lookup.mail;
  const [spf, dmarc] = [STRENGTH[spfStrength(data.spf)], STRENGTH[dmarcStrength(data.dmarc?.policy ?? null)]];
  const guarded = spf === true && dmarc === true;
  const open = spf === false && dmarc === false;
  return {
    tone: guarded ? 'good' : open ? 'bad' : 'warn',
    headline: open ? m.open : guarded ? m.protected : m.gaps,
    blocks: [
      {
        lines: [
          { ok: data.mx.records.length || data.mx.nullMx ? true : 'info', label: m.short.mx, value: data.mx.nullMx ? m.nullMx : data.mx.records.length ? data.mx.records.map((r) => `${r.priority} ${r.host}`) : m.noMx },
          { ok: spf, label: m.short.spf, value: !data.spf ? m.short.missing : spf === true ? m.short.present : spf === false ? m.short.broken : m.short.weak, hint: data.spf ? data.spf.record : t.lookup.check.advice.spf },
          { ok: data.dkim.state === 'found' ? true : data.dkim.state === 'none' && data.mx.records.length ? null : 'info', label: m.short.dkim, value: data.dkim.found.length ? withNote(locale, m.short.present, listText(locale, data.dkim.found.map((k) => k.selector))) : m.dkimStates[data.dkim.state], hint: data.dkim.state === 'none' ? t.lookup.check.advice.dkim : data.dkim.state === 'found' || data.dkim.state === 'off' ? null : `?selector=…  ${t.lookup.cli.selector}` },
          { ok: dmarc, label: m.short.dmarc, value: !data.dmarc ? m.short.missing : (m.policies[data.dmarc.policy] ?? data.dmarc.policy), hint: data.dmarc?.record ?? t.lookup.check.advice.dmarc },
          ...(data.spf?.services.length ? [{ label: m.senders, value: listText(locale, data.spf.services) }] : []),
          { label: m.mtaSts, value: data.mtaSts.record ? (data.mtaSts.enforced ? data.mtaSts.record : m.mtaStsOff) : m.notSet },
          { label: m.tlsRpt, value: data.tlsRpt ?? m.notSet },
          { label: m.bimi, value: data.bimi ?? m.notSet },
        ],
      },
    ],
  };
};

export const smtp: View<SmtpData & { enforced?: boolean }> = ({ servers, total }, { t, locale }) => {
  const s = t.lookup.smtp;
  const words = { unknown: ['info', s.unknown, s.unknownHint], plain: [null, s.plain, s.plainHint], broken_tls: [false, s.broken, s.brokenHint] } as const;
  return {
    ...smtpVerdict(servers, s),
    blocks: [
      {
        lines: servers.map((server): Line => {
          if (server.state !== 'encrypted') {
            const [ok, value, hint] = words[server.state];
            return { ok, label: server.host, value, hint };
          }
          const cert = server.certificate!;
          if (!cert.trusted) return { ok: 'info', label: server.host, value: s.untrusted, hint: t.lookup.ssl.errors[cert.error ?? ''] ?? cert.error };
          return { ok: true, label: server.host, value: s.encrypted, hint: [server.protocol, fill(s.certificate, { issuer: cert.issuer, date: date(cert.validTo, locale) ?? '' }), server.dane && s.dane].filter(Boolean).join(' / ') };
        }),
      },
    ],
    foot: `${total > servers.length ? fill(s.firstOnly, { n: servers.length, total }) : ''}${s.note}`,
  };
};

export const ipv6: View<Ipv6Data> = (data, { t }) => {
  const x = t.lookup.ipv6;
  const group = (hosts: Ipv6Data['mx']) => {
    const n = hosts.filter((h) => h.aaaa.length).length;
    return { ok: (!hosts.length ? 'info' : n === hosts.length ? true : n ? null : false) as Ok, value: fill(x.some, { n, total: hosts.length }) };
  };
  const one = (label: string, addresses: string[]) => ({ ok: addresses.length > 0, label, value: addresses.length ? x.yes : x.no });
  const lines = [one(x.web, data.web), ...(data.www ? [one(x.www, data.www)] : []), { label: x.mail, ...(data.mx.length ? group(data.mx) : { ok: 'info' as const, value: x.noMx }) }, { label: x.dns, ...group(data.ns) }];
  const counted = lines.filter((line) => line.ok !== 'info');
  const good = counted.filter((line) => line.ok === true).length;
  return {
    tone: good === counted.length ? 'good' : good ? 'warn' : 'bad',
    headline: good === counted.length ? x.all : good ? x.part : x.nothing,
    note: fill(x.outOf, { n: good, total: counted.length }),
    blocks: [{ lines }, { title: x.aaaa, lines: [{ label: data.domain, value: orDash(data.web) }, ...(data.www ? [{ label: `www.${data.domain}`, value: orDash(data.www) }] : []), ...[...data.mx, ...data.ns].map((h) => ({ label: h.host, value: orDash(h.aaaa) }))] }],
    foot: x.note,
  };
};

export const subdomains: View<SubdomainsData> = (data, { t }) => {
  const x = t.lookup.subdomains;
  return {
    headline: data.total ? fill(x.found, { count: data.total }) : x.none,
    note: data.total > data.names.length ? fill(t.lookup.shownOf, { shown: data.names.length, total: data.total }) : null,
    blocks: [{ lines: data.names.length ? [{ value: data.names }] : [] }],
    foot: `${x.note} ${data.complete ? '' : `${x.incomplete} `}${x.source}: ${data.source}`,
  };
};

export const bgp: View<BgpData> = (data, { t }) => {
  const b = t.lookup.bgp;
  if (data.kind === 'asn') {
    return {
      headline: `AS${data.asn}`,
      note: data.holder,
      blocks: [
        {
          lines: [
            { ok: data.announced ? undefined : null, label: b.announced, value: data.announced ? [`IPv4 ${data.v4.length}`, `IPv6 ${data.v6.length}`].join(t.common.sep) : b.notAnnouncedAs },
            ...(data.upstreams !== null ? [{ label: b.neighbours, value: [`${b.upstreams} ${data.upstreams}`, `${b.downstreams} ${data.downstreams}`].join(t.common.sep) }] : []),
          ],
        },
        { title: b.via, rows: data.via.map((as) => [`AS${as.asn}`, as.holder ?? t.common.unknown]) },
        { title: b.announced, lines: data.announced ? [{ value: [...data.v4, ...data.v6] }] : [] },
      ],
      foot: b.source,
    };
  }
  const first = data.addresses.at(0)?.origins[0];
  return {
    headline: first ? `AS${first.asn} ${first.holder ?? ''}` : b.notAnnounced,
    note: first ? b.from : null,
    blocks: data.addresses.map((address) => ({
      title: address.ip,
      lines: address.origins.length
        ? [
            { label: b.prefix, value: address.prefix ?? '—' },
            ...address.origins.flatMap((origin): Line[] => [
              { label: b.origin, value: `AS${origin.asn} ${origin.holder ?? ''}` },
              { ok: origin.rpki === 'valid' ? true : rpkiTone(origin.rpki) === 'bad' ? false : 'info', label: b.rpki, value: b.rpkiStatus[origin.rpki ?? 'unknown'] ?? origin.rpki ?? '' },
            ]),
          ]
        : [{ value: b.notAnnounced }],
    })),
    foot: b.source,
  };
};

export const blacklist: View<BlacklistData> = (data, { t, locale }) => {
  const b = t.lookup.blacklist;
  const groups = [...(data.kind === 'domain' ? [{ title: b.domainLists, results: data.domain.results }] : []), ...(data.ip ? [{ title: fill(b.ipLists, { ip: data.ip.ip }), results: data.ip.results }] : [])];
  const all = groups.flatMap((group) => group.results);
  const listed = all.filter((r) => r.status === 'listed');
  const unavailable = all.filter((r) => r.status === 'unavailable').length;
  return {
    tone: listed.length ? 'bad' : all.length > unavailable ? 'good' : 'neutral',
    headline: listed.length ? fill(b.summaryListed, { count: listed.length }) : all.length > unavailable ? b.summaryClean : b.unavailable,
    note: listed.length ? listText(locale, listed.map((r) => r.list)) : fill(b.checked, { count: all.length - unavailable }),
    blocks: groups.map((group) => ({ title: group.title, lines: group.results.map((r) => ({ ok: r.status === 'clean' ? true : r.status === 'listed' ? false : ('info' as const), label: r.list, value: b[r.status], hint: r.status === 'listed' ? (r.reason ?? r.codes.join(', ')) : null })) })),
    foot: unavailable ? b.note : null,
  };
};

/** Null when the text is not a range. */
export function subnet(text: string, { t }: Context): Page | null {
  const s = t.subnet;
  const cidr = parseCidr(text);
  if (!cidr) return null;
  const r = subnetOf(cidr);
  const at = (value: bigint) => formatAddress({ family: r.family, value });
  const v4 = r.family === 4;
  return {
    headline: `${at(r.first)} – ${at(r.lastHost)}`,
    blocks: [
      {
        lines: [
          { label: s.network, value: `${at(r.network)}/${cidr.prefix}` },
          ...(v4 ? [{ label: s.broadcast, value: at(r.last) }, { label: s.mask, value: at(r.mask) }, { label: s.wildcard, value: at(r.last - r.network) }, { label: s.hosts, value: r.hosts.toLocaleString('en') }] : [{ label: s.expanded, value: expandAddress({ family: r.family, value: r.network }) }]),
          { label: s.total, value: r.total.toLocaleString('en') },
          { label: s.scope, value: t.lookup.ipinfo.scopes[classify(cidr.address)] ?? classify(cidr.address) },
        ],
      },
    ],
  };
}

export const port: View<{ ip: string; port: number; result: 'open' | 'closed' | 'filtered' }> = (data, { t }) => {
  const p = t.me.port;
  return { tone: data.result === 'open' ? 'good' : 'neutral', headline: fill(p.results[data.result], { port: data.port }), note: p.meanings[data.result], blocks: [{ lines: [{ label: p.address, value: data.ip }] }] };
};

export function help({ t, locale }: Context, tools: readonly string[]): Page {
  const c = t.lookup.cli;
  const prefix = locale === 'ja' ? 'net.aki.sh/ja' : 'net.aki.sh';
  const names = t.lookup.tools as Record<string, { description: string }>;
  const command = (path: string, about: string) => [`curl ${prefix}/${path}`, about];
  return {
    headline: c.title,
    blocks: [
      {
        rows: [
          ['curl net.aki.sh', c.ip],
          command('github.com', c.guess),
          ...tools.map((tool) => command(`${tool}/${tool === 'ipinfo' ? '1.1.1.1' : tool === 'bgp' ? 'AS13335' : 'github.com'}`, names[tool].description)),
          command('route/github.com', c.route),
          command('smtp/github.com', c.smtp),
          command('world/github.com', c.world),
          command('subnet/10.0.0.0/22', t.subnet.short),
          command('port/443', c.port),
        ],
      },
      {
        title: c.options,
        rows: [
          ['?type=MX', c.type],
          ['?family=6', c.family],
          ['?selector=google', c.selector],
          ['?plain', c.plain],
          ["/http?q=https://…", c.url],
          locale === 'ja' ? ['net.aki.sh/dns/…', '英語で表示'] : ['net.aki.sh/ja/dns/…', 'in Japanese'],
          ['/api/dns?q=…', c.json],
        ],
      },
    ],
  };
}
