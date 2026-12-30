import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
export type Channel = 'discord' | 'webhook';
export function destination(raw: string, channel: Channel) {
  if (!raw || raw.length > 1500 || /[\s\\]/.test(raw)) throw Error('endpoint');
  const u = new URL(raw);
  if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash || !u.hostname.includes('.')) throw Error('endpoint');
  if (channel === 'discord') {
    if (u.hostname !== 'discord.com' || !/^\/api\/(?:v\d+\/)?webhooks\/\d{15,22}\/[A-Za-z0-9_-]{20,}$/.test(u.pathname))
      throw Error('discord');
    u.search = '?wait=true';
  }
  return u;
}
function key(secret: string) {
  return createHmac('sha256', secret).update('net-monitor:destinations:v1').digest();
}
export function seal(url: string, scope: string, secret: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv);
  cipher.setAAD(Buffer.from(scope));
  const body = Buffer.concat([cipher.update(url, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
export function unseal(value: string, scope: string, secret: string) {
  const b = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key(secret), b.subarray(0, 12));
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([cipher.update(b.subarray(28)), cipher.final()]).toString('utf8');
}
export type Payload = { id: string; event: string; host: string; time: string; detail: string };
export function payload(channel: Channel, event: Payload) {
  if (channel === 'webhook') return event;
  return {
    content: `**net.aki.sh Monitor · ${event.event}**\n${event.host} · ${event.time}\n${event.detail}`,
    allowed_mentions: { parse: [] },
    flags: 4,
  };
}
