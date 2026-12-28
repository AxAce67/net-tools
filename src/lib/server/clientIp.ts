import { cidrContains, parseAddress, parseCidr, type Address } from '@/lib/ip';

// Requests arrive through Traefik, which sets X-Real-Ip to the peer it saw.
// For net.aki.sh that peer is Cloudflare, and the visitor is in
// CF-Connecting-IP; that header is trusted only when the peer really is a
// Cloudflare address, so nobody can claim another IP by sending it directly.
// The ipv4./ipv6. test hosts skip Cloudflare: over IPv4 the peer is the visitor,
// over IPv6 Docker's proxy hides the visitor behind a private IPv4 address
// (the page then asks Cloudflare for it, see src/lib/myIp.ts).

// https://www.cloudflare.com/ips/
const CLOUDFLARE = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32',
].map((cidr) => parseCidr(cidr)!);

function isCloudflare(address: Address): boolean {
  return CLOUDFLARE.some((cidr) => cidrContains(cidr, address));
}

export type ClientIp = {
  address: Address | null;
  /** How the address was learned; 'hidden' when only the family is known. */
  source: 'cloudflare' | 'direct' | 'hidden';
};

export function clientIp(headers: Headers, host: string): ClientIp {
  const peer = parseAddress(headers.get('x-real-ip') ?? '');
  if (peer && isCloudflare(peer)) {
    const visitor = parseAddress(headers.get('cf-connecting-ip') ?? '');
    if (visitor) return { address: visitor, source: 'cloudflare' };
  }
  // On the IPv6-only host a non-IPv6 peer can only be Docker's proxy.
  if (host.startsWith('ipv6.') && peer?.family !== 6) return { address: null, source: 'hidden' };
  return { address: peer, source: 'direct' };
}
