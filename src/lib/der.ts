// Just enough DER (the binary form of certificates) to tell whether a
// certificate was revoked: the addresses of its revocation list, and whether
// that list (a CRL, RFC 5280) holds its serial number.

type Node = { tag: number; start: number; end: number };

function nodeAt(buf: Uint8Array, at: number): Node {
  const tag = buf[at];
  let start = at + 2;
  let length = buf[at + 1];
  if (length === undefined) throw new Error('bad_der');
  if (length & 0x80) {
    const bytes = length & 0x7f;
    if (bytes === 0 || bytes > 4) throw new Error('bad_der');
    length = 0;
    for (let i = 0; i < bytes; i++) length = length * 256 + buf[start++];
  }
  const end = start + length;
  if (!(end <= buf.length)) throw new Error('bad_der');
  return { tag, start, end };
}

function* children(buf: Uint8Array, parent: Node): Generator<Node> {
  for (let at = parent.start; at < parent.end; ) {
    const node = nodeAt(buf, at);
    yield node;
    at = node.end;
  }
}

const SEQUENCE = 0x30;
const INTEGER = 0x02;
const OCTETS = 0x04;
const URI = 0x86; // [6] in a GeneralName
const CRL_POINTS = '551d1f'; // 2.5.29.31

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Where a certificate says its revocation list is (http addresses only). */
export function crlUrls(cert: Uint8Array): string[] {
  const tbs = children(cert, nodeAt(cert, 0)).next().value;
  const extensions = tbs && [...children(cert, tbs)].find((n) => n.tag === 0xa3);
  if (!extensions) return [];
  const [list] = children(cert, extensions);
  for (const extension of children(cert, list)) {
    const parts = [...children(cert, extension)];
    if (hex(cert.subarray(parts[0].start, parts[0].end)) !== CRL_POINTS) continue;
    const value = parts.find((n) => n.tag === OCTETS);
    const urls: string[] = [];
    const walk = (node: Node) => {
      if (node.tag === URI) urls.push(new TextDecoder().decode(cert.subarray(node.start, node.end)));
      else if (node.tag & 0x20) for (const child of children(cert, node)) walk(child);
    };
    if (value) walk(nodeAt(cert, value.start));
    return urls.filter((url) => url.startsWith('http://') || url.startsWith('https://'));
  }
  return [];
}

function timeOf(buf: Uint8Array, node: Node): number {
  const text = new TextDecoder().decode(buf.subarray(node.start, node.end));
  // UTCTime has a two-digit year (50–99 are 19xx).
  const full = node.tag === 0x17 ? (Number(text.slice(0, 2)) >= 50 ? '19' : '20') + text : text;
  const [, y, mo, d, h, mi, s] = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?/.exec(full) ?? [];
  return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
}

/** Is this serial number (hex) in the list? `null` when the list is out of date, so it says nothing about today. */
export function isRevoked(crl: Uint8Array, serial: string, now = Date.now()): boolean | null {
  const [tbs] = children(crl, nodeAt(crl, 0));
  const parts = [...children(crl, tbs)];
  const isTime = (n: Node) => n.tag === 0x17 || n.tag === 0x18;
  const times = parts.filter(isTime);
  if (!times.length) throw new Error('bad_der');
  if (times[1] && timeOf(crl, times[1]) < now) return null;
  const after = parts[parts.lastIndexOf(times[times.length - 1]) + 1];
  if (after?.tag !== SEQUENCE) return false; // nothing revoked
  const wanted = serial.toLowerCase().replace(/^0+/, '');
  for (const entry of children(crl, after)) {
    const number = nodeAt(crl, entry.start);
    if (number.tag === INTEGER && hex(crl.subarray(number.start, number.end)).replace(/^0+/, '') === wanted) return true;
  }
  return false;
}
