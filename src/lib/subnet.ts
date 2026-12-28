import { bitsOf, maskOf, type Cidr } from './ip.ts';

/** The range a CIDR covers. In IPv4 the first and last address of a range are not for hosts, except in /31 and /32. */
export function subnetOf({ address, prefix }: Cidr) {
  const { family } = address;
  const bits = bitsOf(family);
  const mask = maskOf(family, prefix);
  const network = address.value & mask;
  const total = BigInt(1) << BigInt(bits - prefix);
  const last = network + total - BigInt(1);
  const reserved = family === 4 && prefix <= 30;
  const edge = BigInt(reserved ? 1 : 0);
  return { family, bits, mask, network, last, total, first: network + edge, lastHost: last - edge, hosts: total - edge * BigInt(2) };
}
