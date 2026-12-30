import { mappingChanged } from '@/lib/measurement';
import { fetchMyIp, IPV4_URL, IPV6_URL } from '@/lib/myIp';

// Browsers can reveal addresses through WebRTC: the STUN server sees the
// public address the connection really leaves from, which a VPN or proxy may
// not cover.

/** Every ICE candidate line the browser offers. */
async function gather(): Promise<string[]> {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }] });
  const candidates: string[] = [];
  pc.createDataChannel('probe');
  pc.onicecandidate = (event) => {
    if (event.candidate?.candidate) candidates.push(event.candidate.candidate);
  };
  await pc.setLocalDescription(await pc.createOffer());
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 5_000);
    pc.onicegatheringstatechange = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    };
  });
  pc.close();
  return candidates;
}

/** The addresses this site sees, over IPv4 and IPv6 where available. */
export async function siteAddresses(): Promise<string[]> {
  // A family that is not available gives null.
  const answers = await Promise.all([undefined, IPV4_URL, IPV6_URL].map((url) => fetchMyIp(url).catch(() => null)));
  return [...new Set(answers.flatMap((answer) => answer?.ip ?? []))];
}

/** What WebRTC reveals: public addresses (from STUN) and local ones; null if WebRTC is off. */
export async function webrtcAddresses(): Promise<{ publicIps: string[]; localIps: string[]; mdns: boolean; changed: boolean } | null> {
  if (typeof RTCPeerConnection === 'undefined') return null;
  const candidates = await gather().catch(() => []);
  if (!candidates.length) return null;
  const publicIps = new Set<string>();
  const localIps = new Set<string>();
  let mdns = false;
  for (const line of candidates) {
    const parts = line.split(' ');
    const address = parts[4];
    const type = parts[parts.indexOf('typ') + 1];
    if (!address) continue;
    if (address.endsWith('.local')) mdns = true;
    else if (type === 'srflx') publicIps.add(address);
    else if (type === 'host') localIps.add(address);
  }
  return { publicIps: [...publicIps], localIps: [...localIps], changed:mappingChanged(candidates), mdns };
}
