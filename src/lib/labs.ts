import { epoch, schedule } from './schedules.ts';
import { parseAddress, parseCidr, formatAddress, maskOf } from './ip.ts';
import { parseServers, spfRecord, isMailbox, dmarcRecord } from './recordMaker.ts';

export const examples = {
  dnscompare: 'aki.sh github.com',
  asncompare: 'AS13335 AS15169',
  caa: 'github.com',
  bimi: 'google.com',
  mtasts: 'google.com',
  socket: 'wss://example.org/ws',
  cron: '*/15 9-17 * * 1-5',
  epoch: '2030-01-01T09:00:00+09:00',
  v6split: '2001:db8::/48 /52',
  ipformat: '192.0.2.1',
  vlsm: '192.0.2.0/24 100 50 20',
  mss: '1500 80',
  bdp: '100 50 256',
  spf: '192.0.2.0/24 2001:db8::1',
  dmarc: 'none reports@example.org',
  dkim: 'v=DKIM1; k=ed25519; p=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  headers: 'HTTP/2 200\nContent-Type: text/html\nCache-Control: no-store',
  csp: "default-src 'self'; img-src https:; frame-ancestors 'none'",
  cookies: 'session=example; Secure; HttpOnly; SameSite=Lax',
  zone: '@ 3600 IN A 192.0.2.1\nwww IN CNAME example.org.',
  robots: 'User-agent: *\nDisallow: /private/\nAllow: /',
  sitemap: '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://example.org/</loc></url></urlset>',
  ogp: '<meta property="og:title" content="net.aki.sh">\n<meta property="og:description" content="Network tools">',
};
export function localReport(tool: keyof typeof examples, text: string, ja: boolean): string[] {
  const input = text.trim(),
    parts = input.split(/\s+/),
    lines = input
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  const invalid = ja ? '形式や数値を確認してください。' : 'Check format and values.';
  const check = (ok: unknown) => {
    if (!ok) throw Error(invalid);
  };
  check(input && input.length <= 500000 && lines.length <= 5000);
  if (tool === 'ipformat') {
    let a = parseAddress(input);
    const num = /^(IPv[46] )?(0b[01]{1,128}|0x[0-9a-f]{1,32}|[0-9]{1,39})$/i.exec(input);
    if (num) {
      const value = BigInt(num[2]),
        family = num[1] ? (num[1][3] === '6' ? 6 : 4) : value > 4294967295n ? 6 : 4;
      check(value < 1n << BigInt(family === 4 ? 32 : 128));
      a = { family, value };
    }
    if (!a) throw Error(invalid);
    const bits = a.family === 4 ? 32 : 128;
    return [
      'IPv' + a.family + ' · ' + formatAddress(a),
      'BIN · ' + a.value.toString(2).padStart(bits, '0').match(/.{8}/g)?.join(' '),
      'DEC · ' + a.value,
      'HEX · 0x' + a.value.toString(16).padStart(bits / 4, '0'),
    ];
  }
  if (tool === 'cron' || tool === 'epoch') {
    try {
      return tool === 'cron' ? schedule(input, ja) : epoch(input);
    } catch {
      throw Error(invalid);
    }
  }
  if (tool === 'v6split') {
    const net = parseCidr(parts[0]),
      prefix = Number(parts[1]?.replace(/^\//, ''));
    if (
      !net ||
      net.address.family !== 6 ||
      parts.length !== 2 ||
      !/^\/?\d{1,3}$/.test(parts[1]) ||
      prefix <= net.prefix ||
      prefix > 128
    )
      throw Error(invalid);
    const base = net.address.value & maskOf(6, net.prefix),
      count = 1n << BigInt(prefix - net.prefix);
    const subnet = (n: bigint) => formatAddress({ family: 6, value: base + (n << BigInt(128 - prefix)) }) + '/' + prefix;
    return [
      count + (ja ? ' サブネット' : ' subnets'),
      ...Array.from({ length: Math.min(256, Number(count)) }, (_, i) => subnet(BigInt(i))),
      ...(count > 256n ? ['…', subnet(count - 1n)] : []),
    ];
  }
  if (tool === 'vlsm') {
    const block = parseCidr(parts[0]);
    if (!block || block.address.family !== 4) throw Error(invalid);
    const sizes = parts
      .slice(1)
      .map(Number)
      .sort((a, b) => b - a);
    check(sizes.length && sizes.length <= 512);
    let next = block.address.value & maskOf(4, block.prefix);
    const end = next + 2n ** BigInt(32 - block.prefix);
    return sizes.map((n) => {
      check(Number.isSafeInteger(n) && n > 0 && n <= 4294967294);
      const bits = Math.ceil(Math.log2(n + 2)),
        size = 2n ** BigInt(bits);
      if (next + size > end) throw Error(ja ? '指定したネットワークに収まりません。' : 'Insufficient address space.');
      const label = formatAddress({ family: 4, value: next }) + '/' + (32 - bits);
      next += size;
      return label + ' · ' + n + ' / ' + (size - 2n) + (ja ? ' ホスト' : ' hosts');
    });
  }
  if (tool === 'bdp' || tool === 'mss') {
    const [a, b] = parts.map(Number);
    if (tool === 'bdp' && parts.length === 3) {
      const w = Number(parts[2]);
      check(a > 0 && b > 0 && w > 0 && Number.isFinite((w * 8192) / b) && Number.isSafeInteger(Math.ceil(a * b * 125)));
      return [
        ...localReport('bdp', parts.slice(0, 2).join(' '), ja),
        'TCP window ≥ ' + Math.ceil((a * b * 125) / 1024) + ' KiB',
        (ja ? '理論上限' : 'Upper bound') + ' · ' + Math.min(a, (w * 8192) / b / 1000).toLocaleString() + ' Mbps',
      ];
    }
    check(parts.length === 2 && a > 0 && b >= 0 && Number.isFinite(a * b));
    if (tool === 'bdp') return [((a * b) / 8).toLocaleString() + ' kB', (a * b * 125).toLocaleString() + ' B'];
    check(Number.isInteger(a) && Number.isInteger(b) && a <= 65535 && a - b > 60);
    return [
      'MTU · ' + (a - b) + ' B',
      'IPv4 MSS · ' + (a - b - 40) + ' B',
      'IPv6 MSS · ' + (a - b - 60) + ' B',
      ja ? 'TCP オプションなしの概算' : 'Excludes TCP options',
    ];
  }
  if (tool === 'spf') {
    if (!/^v=/i.test(input)) {
      const p = parseServers(input);
      check(!p.wrong.length && p.terms.length);
      return [spfRecord([], [], p.terms, false)];
    }
    check(/^v=spf1$/i.test(parts[0]) && parts.length > 1);
    return parts.slice(1).map((raw, i) => {
      const term = raw.replace(/^[-~?+]/, '');
      if (/^ip[46]:/.test(term)) {
        const addr = term.slice(4);
        check((addr.includes('/') ? parseCidr(addr)?.address : parseAddress(addr))?.family === Number(term[2]));
      } else check(/^(?:all|a|mx|ptr|(?:include|exists|a|mx|ptr):\S+|(?:redirect|exp)=\S+)$/i.test(term));
      if (/^all$/i.test(term)) check(i === parts.length - 2);
      return raw;
    });
  }
  if (tool === 'dmarc' && !/^v=/i.test(input)) {
    check(parts.length <= 2 && ['none', 'quarantine', 'reject'].includes(parts[0]) && (!parts[1] || isMailbox(parts[1])));
    return [dmarcRecord({}, parts[0], parts[1] || '')];
  }
  if (tool === 'dmarc' || tool === 'dkim') {
    const tags = new Map<string, string>();
    for (const token of input
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)) {
      const m = /^([a-z]+)\s*=\s*(.*)$/i.exec(token);
      if (!m || tags.has(m[1])) throw Error(invalid);
      tags.set(m[1], m[2]);
    }
    if (tool === 'dkim') {
      const p = tags.get('p')?.replace(/\s/g, '');
      check((!tags.has('v') || tags.get('v') === 'DKIM1') && p !== undefined);
      return [
        'k · ' + (tags.get('k') || 'rsa'),
        p ? 'p · ' + atob(p).length + ' B' : ja ? '撤回済み' : 'Revoked',
        ...[...tags].filter(([k]) => k !== 'p' && k !== 'k').map((x) => x.join(' · ')),
      ];
    }
    check(
      tags.get('v') === 'DMARC1' && /^v=DMARC1;\s*p=/.test(input) && ['none', 'quarantine', 'reject'].includes(tags.get('p') || ''),
    );
    return [...tags].map((x) => x.join(' · '));
  }
  if (tool === 'zone')
    return lines
      .filter((x) => !x.startsWith(';'))
      .map((line) => {
        const match = /^(\S+)\s+(?:\d+\s+)?(?:IN\s+)?(A|AAAA|NS|TXT|MX|CAA|CNAME|PTR|SRV|SOA)\s+(.+)$/i.exec(line);
        if (!match) return '⚠ ' + line;
        const [, name, type, data] = match,
          t = type.toUpperCase();
        const valid =
          t === 'A' || t === 'AAAA'
            ? parseAddress(data.split(/[;\s]/)[0])?.family === (t === 'A' ? 4 : 6)
            : t !== 'MX' || /^\d+\s+\S+/.test(data);
        return (valid ? '' : '⚠ ') + [name, t, data].join(' · ');
      });
  if (tool === 'sitemap' || tool === 'ogp') {
    check(!/<!ENTITY/i.test(input));
    if (tool === 'ogp') {
      // A template keeps pasted elements inert, including remote resources.
      const template = document.createElement('template');
      template.innerHTML = input;
      const meta = [...template.content.querySelectorAll('meta[property]')].filter((x) =>
        x.getAttribute('property')?.startsWith('og:'),
      );
      check(meta.length);
      return meta.map((x) => x.getAttribute('property') + ' · ' + (x.getAttribute('content') || '—'));
    }
    check(!/<!DOCTYPE/i.test(input));
    const xml = new DOMParser().parseFromString(input, 'application/xml'),
      root = xml.documentElement;
    check(
      ['urlset', 'sitemapindex'].includes(root.localName) &&
        !xml.querySelector('parsererror') &&
        root.children.length &&
        root.children.length <= 5000,
    );
    const seen = new Set<string>();
    return [...root.children].map((el) => {
      const loc = [...el.children].filter((x) => x.localName === 'loc'),
        url = loc[0]?.textContent.trim() || '';
      const flag =
        seen.has(url) ||
        loc.length !== 1 ||
        el.localName !== (root.localName === 'urlset' ? 'url' : 'sitemap') ||
        !/^https?:\/\//i.test(url) ||
        !URL.canParse(url);
      seen.add(url);
      return (flag ? '⚠ ' : '') + (url || 'loc ?');
    });
  }
  if (tool === 'cookies')
    return lines.map((line) => {
      const [pair, ...attrs] = line.replace(/^set-cookie:\s*/i, '').split(';');
      check(/^[^\s=]+=/.test(pair));
      const list = attrs.map((x) => x.trim());
      return [
        pair.split('=')[0],
        ...list.filter((x) => /^(secure|httponly|partitioned|domain=|path=|expires=|max-age=|samesite=)/i.test(x)),
        ...['Secure', 'HttpOnly', 'SameSite']
          .filter((k) => !list.some((x) => x.split('=')[0].toLowerCase() === k.toLowerCase()))
          .map((k) => '— ' + k),
      ].join(' · ');
    });
  const keys = new Set<string>();
  return (tool === 'csp' ? input.split(';') : lines)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((line) => {
      if (tool === 'headers' && line.startsWith('HTTP/')) return line;
      if (tool === 'robots' && line.startsWith('#')) return line;
      const m = (tool === 'csp' ? /^([\w-]+)\s*(.*)$/ : /^([^:\s]+):\s*(.*)$/).exec(line);
      if (!m) return '⚠ ' + line;
      const key = m[1].toLowerCase(),
        duplicate = keys.has(key) && tool !== 'robots';
      keys.add(key);
      return (
        (duplicate ? '⚠ ' : '') + m[1] + ' · ' + (/^(?:authorization|proxy-authorization|cookie|set-cookie)$/.test(key) ? '•••' : m[2])
      );
    });
}
