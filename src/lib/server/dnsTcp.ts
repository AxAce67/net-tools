import { referral } from './delegation';
import { connect } from 'node:net';
import { formatAddress, parseAddress } from '@/lib/ip';

// A minimal DNS-over-TCP client for A/AAAA and NS questions to one server. Used to
// ask a domain's authoritative servers directly: outbound UDP port 53 is
// blocked where this runs, and Node's resolver cannot be told to use TCP.

const TYPES = { A: 1, NS: 2, AAAA: 28 } as const;

export function encodeQuestion(name: string, type: number, id: number): Buffer {
  const labels = name.split('.').filter(Boolean).map((label) => {
    const bytes = Buffer.from(label, 'ascii');
    return Buffer.concat([Buffer.from([bytes.length]), bytes]);
  });
  const header = Buffer.alloc(12);
  header.writeUInt16BE(id, 0);
  header.writeUInt16BE(0x0000, 2); // standard query, no recursion wanted
  header.writeUInt16BE(1, 4); // one question
  const tail = Buffer.alloc(4);
  tail.writeUInt16BE(type, 0);
  tail.writeUInt16BE(1, 2); // class IN
  return Buffer.concat([header, ...labels, Buffer.from([0]), tail]);
}

function skipName(buf: Buffer, offset: number): number {
  while (offset < buf.length) {
    const len = buf[offset];
    if (len === 0) return offset + 1;
    if ((len & 0xc0) === 0xc0) return offset + 2; // compression pointer ends the name
    offset += len + 1;
  }
  throw new Error('bad_name');
}

export function parseAnswers(buf: Buffer, id: number, type: number, ttls?: number[]): string[] {
  if (buf.readUInt16BE(0) !== id) throw new Error('bad_id');
  const rcode = buf.readUInt16BE(2) & 0x000f;
  if (rcode !== 0 && rcode !== 3) throw new Error(`rcode_${rcode}`);
  const questions = buf.readUInt16BE(4);
  const answers = buf.readUInt16BE(6);
  let offset = 12;
  for (let i = 0; i < questions; i++) offset = skipName(buf, offset) + 4;
  const out: string[] = [];
  for (let i = 0; i < answers; i++) {
    offset = skipName(buf, offset);
    const rrType = buf.readUInt16BE(offset);
    const length = buf.readUInt16BE(offset + 8);
    if(offset+10+length>buf.length)throw Error('truncated');
    if(rrType===type&&((type===TYPES.A&&length===4)||(type===TYPES.AAAA&&length===16)))ttls?.push(buf.readUInt32BE(offset+4));
    const data = buf.subarray(offset + 10, offset + 10 + length);
    if (rrType === type && type === TYPES.A && length === 4) out.push([...data].join('.'));
    if (rrType === type && type === TYPES.AAAA && length === 16) {
      const groups = Array.from({ length: 8 }, (_, g) => data.readUInt16BE(g * 2).toString(16));
      out.push(formatAddress(parseAddress(groups.join(':'))!));
    }
    offset += 10 + length;
  }
  return out;
}

export function queryTcp(server: string, name: string, type: keyof typeof TYPES, timeoutMs = 4_000): Promise<string[]> {
  const id = Math.floor(Math.random() * 0xffff);
  const question = encodeQuestion(name, TYPES[type], id);
  const framed = Buffer.concat([Buffer.from([question.length >> 8, question.length & 0xff]), question]);
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = connect({ host: server, port: 53, timeout: timeoutMs }, () => socket.write(framed));
    const deadline = setTimeout(() => socket.destroy(new Error('timeout')), timeoutMs);
    socket.once('close', () => clearTimeout(deadline));
    socket.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
      const all = Buffer.concat(chunks);
      if (all.length >= 2 && all.length >= 2 + all.readUInt16BE(0)) {
        socket.destroy();
        try {
          const packet = all.subarray(2, 2 + all.readUInt16BE(0));
          resolve(type === 'NS' ? referral(packet, id, name) : parseAnswers(packet, id, TYPES[type]));
        } catch (error) {
          reject(error);
        }
      }
    });
    socket.on('timeout', () => socket.destroy(new Error('timeout')));
    socket.on('error', reject);
    socket.on('close', () => reject(new Error('closed')));
  });
}
