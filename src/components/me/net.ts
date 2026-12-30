// Browser-side measurements against the regional agents' public endpoints.

/** Median round trip (ms) of a tiny request, after one warm-up to open the connection. */
export async function latency(base: string, samples = 5): Promise<number | null> {
  const once = async (timeout = 5_000) => {
    const start = performance.now();
    const response=await fetch(`${base}/ping?n=${Math.random()}`, { cache: 'no-store', signal: AbortSignal.timeout(timeout) });
    if(response.status!==204)throw Error('invalid ping');
    return performance.now() - start;
  };
  try {
    // The first request also sets up TLS, which can take seconds far away.
    await once(15_000);
    const times: number[] = [];
    for (let i = 0; i < samples; i++) times.push(await once());
    return median(times);
  } catch {
    return null;
  }
}

/** Middle value. */
export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Jitter: the average change between one round trip and the next. */
export function jitter(values: number[]): number | null {
  if (values.length < 2) return null;
  let sum = 0;
  for (let i = 1; i < values.length; i++) sum += Math.abs(values[i] - values[i - 1]);
  return sum / (values.length - 1);
}

/**
 * Keep sending tiny requests (one every 200 ms) until stop() and collect the
 * round trips. Run during a download or upload, this shows how much a busy
 * line delays everything else (bufferbloat). `url` should be on a different
 * connection from the transfer (the browser shares one HTTP/2 connection per
 * host, and a request on it would just wait behind the transfer's data);
 * the speed test uses this site's /cdn-cgi/trace, answered by Cloudflare.
 */
export function sampleLatency(url: string) {
  const samples: number[] = [];
  let running = true;
  const loop = (async () => {
    while (running) {
      const start = performance.now();
      try {
        const response=await fetch(`${url}${url.includes('?') ? '&' : '?'}n=${Math.random()}`, { cache: 'no-store', signal: AbortSignal.timeout(3_000) });
        if(response.ok && running)samples.push(performance.now() - start);
      } catch {
        // lost or too slow: counts as nothing
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  })();
  return {
    samples,
    stop: async () => {
      running = false;
      await loop;
      return samples;
    },
  };
}

const STREAMS = 4;
const DURATION_MS = 8_000;

/** Report progress at most every 250 ms; redrawing on every chunk slows the download itself. */
function throttled(report: (mbps: number) => void) {
  let last = 0;
  return (mbps: number) => {
    const now = performance.now();
    if (now - last >= 250) {
      last = now;
      report(mbps);
    }
  };
}

const mbps = (bytes: number, start: number) => (bytes * 8) / ((performance.now() - start) / 1000) / 1e6;

/** Download throughput in Mbit/s: several parallel streams for a fixed time. Null when nothing got through. */
export async function download(base: string, report: (mbps: number) => void): Promise<number | null> {
  const onProgress = throttled(report);
  let bytes = 0;
  const start = performance.now();
  const deadline = start + DURATION_MS;
  const controller = new AbortController();
  const timeout=setTimeout(()=>controller.abort(),DURATION_MS);
  const stream = async () => {
    while (performance.now() < deadline) {
      const response = await fetch(`${base}/down?bytes=25000000&n=${Math.random()}`, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return; // over the agent's transfer budget: trying again would only fail faster
      const reader = response.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        onProgress(mbps(bytes, start));
        if (performance.now() >= deadline) {
          await reader.cancel();
          break;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: STREAMS }, () => stream().catch(() => {})));
  clearTimeout(timeout);
  controller.abort();
  return bytes ? mbps(bytes, start) : null;
}

/** Upload throughput in Mbit/s, same idea with POSTed blocks. */
export async function upload(base: string, report: (mbps: number) => void): Promise<number | null> {
  const onProgress = throttled(report);
  const block = new Uint8Array(2 * 1024 * 1024);
  crypto.getRandomValues(block.subarray(0, 65536));
  let bytes = 0;
  const start = performance.now();
  const deadline = start + DURATION_MS;
  const stream = async () => {
    while (performance.now() < deadline) {
      const response = await fetch(`${base}/up?n=${Math.random()}`, { method: 'POST', signal:AbortSignal.timeout(Math.max(1,Math.ceil(deadline-performance.now()))), body: block, headers: { 'Content-Type': 'application/octet-stream' }, cache: 'no-store' });
      if (!response.ok) return; // refused blocks do not count
      bytes += block.length;
      onProgress(mbps(bytes, start));
    }
  };
  await Promise.all(Array.from({ length: STREAMS }, () => stream().catch(() => {})));
  return bytes ? mbps(bytes, start) : null;
}

/**
 * Packet loss in percent, or null when it cannot be measured. Two WebRTC
 * connections in this page are forced through a TURN relay (Cloudflare), and
 * one sends `count` numbered UDP packets to the other without retries; the
 * share that never arrives is lost on the way out to the relay or back.
 */
export async function packetLoss(count = 500, intervalMs = 10, signal?: AbortSignal): Promise<number | null> {
  if (typeof RTCPeerConnection === 'undefined') return null;
  const credentials = await fetch('/api/turn', { cache: 'no-store', signal })
    .then((r) => (r.ok ? (r.json() as Promise<{ iceServers: RTCIceServer[] }>) : null))
    .catch(() => null);
  if (signal?.aborted || !credentials?.iceServers.length) return null;
  const config: RTCConfiguration = { iceServers: credentials.iceServers, iceTransportPolicy: 'relay' };
  const sender = new RTCPeerConnection(config);
  const receiver = new RTCPeerConnection(config);
  sender.onicecandidate = (e) => e.candidate && void receiver.addIceCandidate(e.candidate).catch(() => {});
  receiver.onicecandidate = (e) => e.candidate && void sender.addIceCandidate(e.candidate).catch(() => {});
  const channel = sender.createDataChannel('loss', { ordered: false, maxRetransmits: 0 });
  const received = new Set<number>();
  receiver.ondatachannel = (e) => {
    e.channel.onmessage = (m) => received.add(Number(m.data));
  };
  const close = () => {
    sender.close();
    receiver.close();
  };
  signal?.addEventListener('abort', close, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const opened = new Promise<void>((resolve, reject) => {
      channel.onopen = () => resolve();
      channel.onclose = () => reject(new Error('closed'));
      timer = setTimeout(() => reject(new Error('timeout')), 10_000);
    });
    opened.catch(() => {}); // if a step below fails first, nobody awaits this any more
    await sender.setLocalDescription(await sender.createOffer());
    await receiver.setRemoteDescription(sender.localDescription!);
    await receiver.setLocalDescription(await receiver.createAnswer());
    await sender.setRemoteDescription(receiver.localDescription!);
    await opened;
    for (let i = 0; i < count; i++) {
      if (signal?.aborted || channel.readyState !== 'open') return null;
      channel.send(String(i));
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    // Give the last packets time to arrive.
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    if (signal?.aborted || channel.readyState !== 'open') return null;
    return ((count - received.size) / count) * 100;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', close);
    close();
  }
}
