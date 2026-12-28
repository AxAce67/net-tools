'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import type { Dictionary } from '@/i18n/dictionaries';
import { fill } from '@/i18n/text';
import { bitsOf, classify, expandAddress, formatAddress, maskOf, parseCidr, type Address, type Family } from '@/lib/ip';
import { Card, Checks, ClearButton, CopyButton, Row, type Check } from './ui';
import { useKept } from './useKept';

const SPLIT_LIST_LIMIT = 64;

function addr(family: Family, value: bigint): Address {
  return { family, value };
}

/** The reverse DNS zone that holds the network, rounded out to an octet (IPv4) or nibble (IPv6). */
function reverseZone(network: Address, prefix: number): { zone: string; aligned: boolean } {
  if (network.family === 4) {
    const octets = Math.floor(prefix / 8);
    const parts = formatAddress(network).split('.').slice(0, octets).reverse();
    return { zone: [...parts, 'in-addr.arpa'].join('.'), aligned: prefix % 8 === 0 };
  }
  const nibbles = Math.floor(prefix / 4);
  const hex = expandAddress(network).replace(/:/g, '').slice(0, nibbles).split('').reverse();
  return { zone: [...hex, 'ip6.arpa'].join('.'), aligned: prefix % 4 === 0 };
}

function binary(value: bigint, prefix: number) {
  const bits = value.toString(2).padStart(32, '0');
  return (
    <span className="font-mono text-xs">
      {Array.from({ length: 4 }, (_, octet) => (
        <span key={octet}>
          {octet > 0 && '.'}
          {bits
            .slice(octet * 8, octet * 8 + 8)
            .split('')
            .map((bit, i) => (
              <span key={i} className={octet * 8 + i < prefix ? 'text-foreground' : 'text-muted-foreground'}>
                {bit}
              </span>
            ))}
        </span>
      ))}
    </span>
  );
}

export default function SubnetCalculator({
  t,
  common,
  scopes,
}: {
  t: Dictionary['subnet'];
  common: Dictionary['common'];
  scopes: Record<string, string>;
}) {
  const [input, setInput] = useKept('subnet:input', '192.168.10.25/22');
  const [splitPrefix, setSplitPrefix] = useKept<number | null>('subnet:split', null);
  // /subnet?q=10.0.0.0/22, as the list of tools links here.
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('q');
    if (q) setInput(q);
  }, [setInput]);
  const cidr = useMemo(() => parseCidr(input), [input]);

  const result = useMemo(() => {
    if (!cidr) return null;
    const { family } = cidr.address;
    const bits = bitsOf(family);
    const mask = maskOf(family, cidr.prefix);
    const all = (BigInt(1) << BigInt(bits)) - BigInt(1);
    const network = cidr.address.value & mask;
    const last = network | (~mask & all);
    const total = BigInt(1) << BigInt(bits - cidr.prefix);
    let first = network;
    let lastHost = last;
    let hosts = total;
    if (family === 4 && cidr.prefix <= 30) {
      first = network + BigInt(1);
      lastHost = last - BigInt(1);
      hosts = total - BigInt(2);
    }
    return { family, bits, mask, network, last, total, first, lastHost, hosts };
  }, [cidr]);

  const copied = (label: string, text: string): Check => ({
    label,
    value: (
      <span className="flex items-center gap-1">
        <span className="min-w-0 break-all font-mono text-sm">{text}</span>
        <CopyButton text={text} labels={common} small />
      </span>
    ),
  });
  const plain = (label: string, value: ReactNode): Check => ({ label, value });

  function facts(address: Address, prefix: number, r: NonNullable<typeof result>): Check[] {
    const network = addr(r.family, r.network);
    const { zone, aligned } = reverseZone(network, prefix);
    const v4 = address.family === 4;
    return [
      copied(v4 ? t.firstHost : t.firstAddress, formatAddress(addr(r.family, r.first))),
      copied(v4 ? t.lastHost : t.lastAddress, formatAddress(addr(r.family, r.lastHost))),
      ...(v4 ? [plain(t.hosts, r.hosts.toLocaleString())] : []),
      plain(t.total, <span className="break-all">{r.total.toLocaleString()}</span>),
      copied(t.network, formatAddress(network)),
      ...(v4
        ? [copied(t.broadcast, formatAddress(addr(4, r.last))), copied(t.mask, formatAddress(addr(4, r.mask))), copied(t.wildcard, formatAddress(addr(4, ~r.mask & BigInt(0xffffffff))))]
        : [copied(t.expanded, expandAddress(network))]),
      plain(t.scope, scopes[classify(network)] ?? classify(network)),
      plain(t.reverse, <span className="break-all font-mono text-sm">{zone}{!aligned && <span className="text-muted-foreground"> (/{prefix})</span>}</span>),
    ];
  }

  const maxSplit = result ? Math.min(result.bits, (cidr?.prefix ?? 0) + 16) : 0;
  const effectiveSplit = cidr && result ? Math.min(Math.max(splitPrefix ?? cidr.prefix + 1, cidr.prefix + 1), maxSplit) : 0;

  return (
    <>
      <label className="block px-1 text-sm text-muted-foreground" htmlFor="cidr">
        {t.input}
      </label>
      <div className="relative mt-1.5 mb-6">
        <input
          id="cidr"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={t.placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          className="h-14 w-full rounded-full border border-input bg-card px-5 pr-12 text-base outline-none focus:border-primary focus:ring-1 focus:ring-primary"
        />
        <ClearButton show={input.length > 0} onClear={() => setInput('')} label={common.clear} targetId="cidr" />
      </div>
      {input.trim() && !cidr && <p className="px-1 text-[15px]">{t.invalid}</p>}

      {cidr && result && (
        <>
          <Card title={`${formatAddress(addr(result.family, result.network))}/${cidr.prefix}`}>
            <Checks items={facts(cidr.address, cidr.prefix, result)} />
            {result.family === 4 && <Row label={t.binary}>{binary(cidr.address.value, cidr.prefix)}</Row>}
          </Card>

          {cidr.prefix < result.bits && (
            <Card
              title={t.split.title}
              aside={
                <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  {t.split.prefix}
                  <select
                    value={effectiveSplit}
                    onChange={(event) => setSplitPrefix(Number(event.target.value))}
                    className="h-9 rounded-full border border-input bg-card px-3 text-sm text-foreground"
                  >
                    {Array.from({ length: maxSplit - cidr.prefix }, (_, i) => cidr.prefix + 1 + i).map((p) => (
                      <option key={p} value={p}>
                        /{p}
                      </option>
                    ))}
                  </select>
                </label>
              }
            >
              {(() => {
                const count = BigInt(1) << BigInt(effectiveSplit - cidr.prefix);
                const step = BigInt(1) << BigInt(result.bits - effectiveSplit);
                const shown = count < BigInt(SPLIT_LIST_LIMIT) ? Number(count) : SPLIT_LIST_LIMIT;
                return (
                  <>
                    <div className="border-b border-border py-2 text-[13px] text-muted-foreground">{fill(t.split.count, { count: count.toLocaleString() })}</div>
                    <ol className="divide-y divide-border">
                      {Array.from({ length: shown }, (_, i) => (
                        <li key={i} className="flex gap-4 py-1.5 font-mono text-sm">
                          <span className="w-10 shrink-0 text-right text-muted-foreground">{i + 1}</span>
                          <span className="break-all">
                            {formatAddress(addr(result.family, result.network + BigInt(i) * step))}/{effectiveSplit}
                          </span>
                        </li>
                      ))}
                    </ol>
                    {count > BigInt(shown) && (
                      <div className="border-t border-border py-2 text-[13px] text-muted-foreground">{fill(t.split.more, { count: (count - BigInt(shown)).toLocaleString() })}</div>
                    )}
                  </>
                );
              })()}
            </Card>
          )}
        </>
      )}
    </>
  );
}
