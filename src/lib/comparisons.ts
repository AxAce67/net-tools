import { formatAddress, parseAddress } from './ip.ts';

export function recordValue(type: string, value: string) {
  const text = value.trim();
  if (type === 'A' || type === 'AAAA') {
    const ip = parseAddress(text);
    return ip && ip.family === (type === 'A' ? 4 : 6) ? formatAddress(ip) : null;
  }
  if (type === 'TXT') return text;
  return text.toLowerCase().replace(/\.$/, '').replace(/\s+/g, ' ');
}

export function answerGroups(rows: { name: string; a: string[]; aaaa: string[]; error?: unknown }[]) {
  return (['a', 'aaaa'] as const).flatMap((key) => {
    const groups = new Map<string, string[]>();
    for (const row of rows) {
      if (row.error) continue;
      const values = [...new Set(row[key].map((v) => recordValue(key.toUpperCase(), v) ?? v))].sort().join(', ');
      groups.set(values, [...(groups.get(values) ?? []), row.name]);
    }
    return groups.size > 1 ? [{ type: key.toUpperCase(), groups: [...groups] }] : [];
  });
}

export function pathChanges(current: { path: number[] }[], prior: { path: number[] }[]) {
  const keys = (rows: typeof current) => new Set(rows.map((p) => p.path.join(' → ')));
  const a = keys(current),
    b = keys(prior);
  return { added: [...a].filter((p) => !b.has(p)), removed: [...b].filter((p) => !a.has(p)) };
}
