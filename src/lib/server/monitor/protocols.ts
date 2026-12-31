import { randomBytes } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { connect } from 'node:net';
import { connect as tls } from 'node:tls';
import { WebSocket } from 'ws';
import { pinnedLookup, resolvePublic } from '../safeNet';
import { encodeQuestion } from '../dnsTcp';

const timeout = 7500;
function varint(n: number): Buffer {
  return n < 128 ? Buffer.from([n]) : Buffer.concat([Buffer.from([(n & 127) | 128]), varint(n >>> 7)]);
}
function minecraft(host: string) {
  const name = Buffer.from(host);
  const hello = Buffer.concat([Buffer.from([0]), varint(767), varint(name.length), name, Buffer.from([99, 221, 1])]);
  return Buffer.concat([varint(hello.length), hello, Buffer.from([1, 0])]);
}
function playerStatus(data: Buffer) {
  let index = 0;
  function read() {
    let value = 0;
    for (let shift = 0; shift < 21; shift += 7) {
      if (index >= data.length) return null;
      const b = data[index++];
      value |= (b & 127) << shift;
      if (b < 128) return value;
    }
    throw Error();
  }
  const size = read();
  if (size === null || data.length < index + size) return;
  const end = index + size;
  if (read() !== 0) throw Error();
  const length = read();
  if (length === null || length + index !== end) throw Error();
  const { players, version } = JSON.parse(data.toString('utf8', index, end));
  if (typeof version?.name !== 'string') throw Error();
  return version.name.slice(0, 48) + (Number.isInteger(players?.online) ? ' · ' + players.online + ' online' : '');
}

export async function protocol(host: string, mode: string, path: string): Promise<string> {
  if (mode === 'websocket') {
    const url = new URL('wss://' + host + path);
    if (url.hostname !== host) throw Error();
    const lookup = await pinnedLookup(host);
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url, {
        lookup,
        handshakeTimeout: timeout,
        maxPayload: 65536,
        perMessageDeflate: false,
        followRedirects: false,
      });
      const timer = setTimeout(() => ws.terminate(), timeout);
      const token = randomBytes(8);
      ws.once('open', () => ws.ping(token));
      ws.on('pong', (p) => {
        if (p.equals(token)) {
          resolve('WSS · Pong');
          ws.terminate();
        }
      });
      ws.on('error', reject);
      ws.on('close', () => {
        clearTimeout(timer);
        reject(Error());
      });
    });
  }
  const [{ address, family }] = await resolvePublic(host);
  if (mode === 'ntp' || mode === 'udp') {
    const ntp = mode === 'ntp';
    const id = randomBytes(2).readUInt16BE();
    const packet = ntp ? Buffer.alloc(48) : encodeQuestion(host, 1, id);
    if (ntp) {
      packet[0] = 35;
      randomBytes(8).copy(packet, 40);
    }
    return new Promise((resolve, reject) => {
      const socket = createSocket(family === 6 ? 'udp6' : 'udp4');
      const timer = setTimeout(() => {
        socket.close();
        reject(Error());
      }, timeout);
      socket.once('close', () => clearTimeout(timer));
      socket.once('error', (e) => {
        socket.close();
        reject(e);
      });
      socket.once('message', (b) => {
        socket.close();
        if (
          ntp &&
          b.length >= 48 &&
          (b[0] & 7) === 4 &&
          b[0] >>> 6 !== 3 &&
          b[1] > 0 &&
          b[1] < 16 &&
          b.subarray(24, 32).equals(packet.subarray(40)) &&
          b.readBigUInt64BE(40) !== 0n
        )
          resolve('Stratum ' + b[1]);
        else if (!ntp && b.length >= 12 && b.readUInt16BE() === id && b[2] & 128) resolve('DNS · RCODE ' + (b[3] & 15));
        else reject(Error());
      });
      socket.connect(ntp ? 123 : 53, address, () => socket.send(packet));
    });
  }
  return new Promise((resolve, reject) => {
    const game = mode === 'minecraft';
    const socket = game
      ? connect({ host: address, port: 25565 })
      : tls({ host: address, port: mode === 'smtp' ? 465 : 993, servername: host, rejectUnauthorized: true });
    const timer = setTimeout(() => socket.destroy(), timeout);
    socket.once('close', () => {
      clearTimeout(timer);
      reject(Error());
    });
    socket.on('error', reject);
    if (game) socket.once('connect', () => socket.write(minecraft(host)));
    let data = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      if (data.length + chunk.length > 131072) {
        socket.destroy();
        return;
      }
      data = Buffer.concat([data, chunk]);
      try {
        if (game) {
          const info = playerStatus(data);
          if (info === undefined) return;
          resolve(info);
        } else {
          if (!data.includes(10)) return;
          if (!(mode === 'smtp' ? /^220[ -]/ : /^\* OK\b/i).test(data.toString())) throw Error();
          resolve(mode === 'smtp' ? 'SMTP · 220' : 'IMAP · OK');
        }
      } catch {
        reject(Error());
      }
      socket.destroy();
    });
  });
}
