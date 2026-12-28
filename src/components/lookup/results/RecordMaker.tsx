'use client';

import type { ReactNode } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import type { Locale } from '@/i18n/locales';
import { fill, listText } from '@/i18n/text';
import { dmarcRecord, isMailbox, parseServers, SENDERS, sendersOf, spfRecord } from '@/lib/recordMaker';
import type { MailData } from '@/lib/server/mail';
import { CopyButton, Footnote, pill, Row } from '../../ui';
import { useKept } from '../../useKept';

// Two small forms that end in a TXT record to paste into the DNS settings.

type Props = { data: MailData; t: Dictionary['lookup']; common: Dictionary['common']; locale: Locale };

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="mt-3">
      <legend className="mb-2 text-sm text-muted-foreground">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint && <p className="mt-2 text-sm text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}

function Option({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={pill(on, true)}>
      {children}
    </button>
  );
}

function TextInput({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      placeholder={placeholder}
      spellCheck={false}
      autoCapitalize="off"
      autoCorrect="off"
      autoComplete="off"
      className="h-11 w-full max-w-md rounded-full border border-input bg-transparent px-4 text-base outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary"
    />
  );
}

function Result({ name, value, present, t, common }: { name: string; value: string; /** The same record is published already. */ present: boolean; t: Dictionary['lookup']; common: Dictionary['common'] }) {
  const labels = { copy: common.copy, copied: common.copied };
  return (
    <div className="mt-5 rounded-2xl bg-muted px-4 py-1">
      <Row label={t.cols.type}>TXT</Row>
      <Row label={t.cols.name}>
        <span className="flex items-center justify-between gap-3">
          <span className="min-w-0 break-all font-mono text-[13px]">{name}</span>
          <CopyButton text={name} labels={labels} />
        </span>
      </Row>
      <Row label={t.cols.value}>
        <span className="flex items-center justify-between gap-3">
          <span className="min-w-0 break-all font-mono text-[13px]">{value}</span>
          <CopyButton text={value} labels={labels} />
        </span>
        {present && <span className="block text-sm text-muted-foreground">{t.maker.same}</span>}
      </Row>
    </div>
  );
}

export function SpfMaker({ data, t, common, locale }: Props) {
  const k = t.maker;
  const present = data.spf?.records ?? [];
  const [form, setForm] = useKept(`spf:${data.domain}`, { senders: sendersOf(present, data.mx.records.map((r) => r.host)), servers: '', strict: data.spf?.all === '-' });
  const { terms, wrong } = parseServers(form.servers);
  const record = spfRecord(present, form.senders, terms, form.strict);
  return (
    <>
      <Field label={k.senders}>
        {SENDERS.map((s) => (
          <Option key={s.id} on={form.senders.includes(s.id)} onClick={() => setForm((f) => ({ ...f, senders: f.senders.includes(s.id) ? f.senders.filter((id) => id !== s.id) : [...f.senders, s.id] }))}>
            {s.name}
          </Option>
        ))}
      </Field>
      <Field label={k.servers} hint={wrong.length ? fill(k.notAddress, { text: listText(locale, wrong) }) : undefined}>
        <TextInput label={k.servers} value={form.servers} onChange={(servers) => setForm((f) => ({ ...f, servers }))} placeholder="192.0.2.1, 2001:db8::1" />
      </Field>
      <Field label={k.others}>
        <Option on={!form.strict} onClick={() => setForm((f) => ({ ...f, strict: false }))}>{k.soft}</Option>
        <Option on={form.strict} onClick={() => setForm((f) => ({ ...f, strict: true }))}>{k.strict}</Option>
      </Field>
      <Result name={data.domain} value={record} present={present.length === 1 && present[0] === record} t={t} common={common} />
      <Footnote>{record === 'v=spf1 -all' ? k.noMail : present.length > 1 ? k.spfReplaceAll : present.length ? k.replace : k.rootName}</Footnote>
    </>
  );
}

export function DmarcMaker({ data, t, common }: Props) {
  const k = t.maker;
  // A parent's record is not this name's own: start afresh, with the policy that applies now.
  const present = data.dmarc?.from === data.domain ? data.dmarc : null;
  const silent = data.mx.nullMx && !data.spf?.services.length;
  const [form, setForm] = useKept(`dmarc:${data.domain}`, { policy: data.dmarc && data.dmarc.policy !== 'none' ? data.dmarc.policy : silent ? 'reject' : 'none', reports: (present?.tags.rua ?? '').replace(/mailto:/gi, '') });
  const reports = form.reports.split(',').map((to) => to.trim()).filter(Boolean);
  const wrong = reports.filter((to) => !/^https?:/i.test(to) && !isMailbox(to.replace(/!\d+[kmgt]?$/i, '')));
  const record = dmarcRecord(present?.tags ?? {}, form.policy, wrong.length ? '' : form.reports);
  const elsewhere = !wrong.length && reports.some((to) => !`.${to.split('@')[1]}`.toLowerCase().endsWith(`.${data.domain}`));
  return (
    <>
      <Field label={k.policy} hint={k.policyHints[form.policy]}>
        {(['none', 'quarantine', 'reject'] as const).map((policy) => (
          <Option key={policy} on={form.policy === policy} onClick={() => setForm((f) => ({ ...f, policy }))}>
            {t.mail.policies[policy]}
          </Option>
        ))}
      </Field>
      <Field label={k.reports} hint={wrong.length ? k.notMailbox : elsewhere ? k.elsewhere : undefined}>
        <TextInput label={k.reports} value={form.reports} onChange={(value) => setForm((f) => ({ ...f, reports: value }))} placeholder={`dmarc@${data.domain}`} />
      </Field>
      <Result name={`_dmarc.${data.domain}`} value={record} present={present?.record === record} t={t} common={common} />
      {present && <Footnote>{k.replace}</Footnote>}
    </>
  );
}
