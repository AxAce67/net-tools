import { only, rcodeName, withoutDot, type DohResult } from './doh.ts';

// DNS names in a referral can share suffixes via pointers. Track the end
// of the original field separately from the expanded name.
function readName(packet: Buffer, start: number) {
  let offset = start;
  let end: number | undefined;
  const labels: string[] = [];
  let length = 1;
  for (let steps = 0; steps < 128; steps++) {
    const size = packet.readUInt8(offset++);
    if (!size) return { name: labels.join('.').toLowerCase(), end: end ?? offset };
    if ((size & 192) === 192) {
      const pointer = ((size & 63) << 8) | packet.readUInt8(offset++);
      if (pointer >= offset - 2) throw Error('bad_pointer');
      end ??= offset;
      offset = pointer;
      continue;
    }
    length += size + 1;
    if (size > 63 || length > 255 || offset + size > packet.length) throw Error('bad_name');
    const label = packet.toString('latin1', offset, offset + size);
    if (!/^[a-z0-9_*-]+$/i.test(label)) throw Error('bad_label');
    labels.push(label);
    offset += size;
  }
  throw Error('bad_name');
}

// A parent referral is in Authority. An authoritative answer from a server
// that also hosts the child is not independent evidence of delegation.
export function referral(packet: Buffer, id: number, child: string): string[] {
  const flags = packet.readUInt16BE(2);
  if (packet.readUInt16BE(0) !== id || (flags & 0xfe0f) !== 0x8000 || packet.readUInt16BE(4) !== 1 || packet.readUInt16BE(6) !== 0) throw Error('no_referral');
  const question = readName(packet, 12);
  if (question.name !== child || packet.readUInt32BE(question.end) !== 0x00020001) throw Error('bad_question');
  let offset = question.end + 4;
  const servers = new Set<string>();
  for (let i = 0; i < packet.readUInt16BE(8); i++) {
    const owner = readName(packet, offset);
    const typeClass = packet.readUInt32BE(owner.end);
    const start = owner.end + 10;
    offset = start + packet.readUInt16BE(owner.end + 8);
    if (offset > packet.length) throw Error('truncated');
    if (typeClass !== 0x00020001 || owner.name !== child) continue;
    const server = readName(packet, start);
    if (!server.name || server.end !== offset) throw Error('bad_ns');
    servers.add(server.name);
  }
  if (!servers.size) throw Error('no_referral');
  return [...servers].sort();
}

type Query = (name: string, type: string) => Promise<DohResult>;
type ParentQuery = (server: string, child: string) => Promise<string[]>;

export async function delegationPath(zone: string, query: Query, askParent: ParentQuery) {
  const labels = zone.split('.');
  // Bound fan-out even for deeply nested names. Never infer across a gap.
  const truncated = labels.length > 7;
  const names = ['.', ...labels.slice(-7).map((_, i) => labels.slice(-i - 1).join('.'))];
  const levels = await Promise.all(names.map(async (name) => {
    const reply = await query(name, 'NS').catch(() => null);
    const status = reply ? rcodeName(reply.status) : 'UNAVAILABLE';
    const ns = reply?.status === 0 ? only(reply, 'NS').filter((r) => withoutDot(r.name).toLowerCase() === withoutDot(name)) : [];
    const servers = [...new Set(ns.map((r) => withoutDot(r.data).toLowerCase()))].sort();
    return { name, status, servers };
  }));
  const zones = levels.filter((level) => level.servers.length || level.status !== 'NOERROR' || level.name === zone || level.name === '.');
  const steps = await Promise.all(zones.map(async (level, i) => {
    const parent = zones[i - 1];
    const server = level.servers.length ? parent?.servers[0] ?? null : null;
    const delegated = server ? await askParent(server, level.name).catch(() => null) : null;
    const agrees = delegated?.length ? JSON.stringify(delegated) === JSON.stringify(level.servers) : null;
    return { ...level, parent: parent?.name ?? null, server, delegated, agrees };
  }));
  return { steps, truncated };
}
