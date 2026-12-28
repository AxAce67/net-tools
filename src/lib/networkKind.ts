// What sort of network an address belongs to, from its provider's name and
// what the provider says about itself in PeeringDB. An indication only: a
// phone company also sells home lines, and a cloud also has offices.

export type NetworkKind = 'hosting' | 'mobile' | 'access' | 'carrier' | 'content' | 'education' | 'government' | 'nonprofit' | 'enterprise';

// Networks that are mostly servers, clouds and VPN exits rather than homes.
const DATA_CENTRES =
  /\b(amazon|aws|google cloud|microsoft|azure|digitalocean|linode|akamai|ovh|hetzner|contabo|vultr|choopa|constant company|m247|datacamp|cdn77|leaseweb|oracle|alibaba|tencent|cloudflare|g-core|gcore|packethub|hostinger|ionos|scaleway|psychz|quadranet|colocrossing|zenlayer|hostroyale|tzulo|clouvider|xtom|buyvm|frantech|servers\.com|sakura internet|idc frontier|kagoya|proton|mullvad|nordvpn|expressvpn|surfshark|private internet access|ipxo)/i;

const MOBILE = /\b(mobile|wireless|cellular|docomo)\b/i;

const PEERINGDB: Record<string, NetworkKind> = {
  NSP: 'carrier',
  'Cable/DSL/ISP': 'access',
  Content: 'content',
  Enterprise: 'enterprise',
  'Educational/Research': 'education',
  'Non-Profit': 'nonprofit',
  Government: 'government',
};

export function isDataCentre(org: string): boolean {
  return DATA_CENTRES.test(org);
}

export function networkKind(org: string, peeringDbType: string | null): NetworkKind | null {
  if (isDataCentre(org)) return 'hosting';
  if (MOBILE.test(org)) return 'mobile';
  return (peeringDbType && PEERINGDB[peeringDbType]) || null;
}
