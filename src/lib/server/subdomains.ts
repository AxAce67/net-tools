// Names seen in Certificate Transparency logs: every public TLS certificate
// is logged, so this lists the host names a domain has had certificates for.
// From crt.sh (complete but slow) or Cert Spotter.

const MAX_NAMES = 1000;
const MAX_PAGES = 4;
const PATIENCE_MS = 5_000;

async function get(url: string, timeoutMs: number): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`http_${response.status}`);
  return response;
}

async function fromCrtSh(domain: string): Promise<string[]> {
  const rows = (await (await get(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json&exclude=expired&deduplicate=Y`, 25_000)).json()) as { name_value: string }[];
  return rows.flatMap((row) => row.name_value.split('\n'));
}

/** Cert Spotter answers in pages; `complete` is false when there were more than we read. */
async function fromCertSpotter(domain: string): Promise<{ names: string[]; complete: boolean }> {
  const names: string[] = [];
  const query = new URLSearchParams({ domain, include_subdomains: 'true', expand: 'dns_names' });
  for (let page = 0; page < MAX_PAGES; page++) {
    let rows: { id: string; dns_names: string[] }[];
    try {
      rows = await (await get(`https://api.certspotter.com/v1/issuances?${query}`, 15_000)).json();
    } catch (error) {
      if (page === 0) throw error;
      return { names, complete: false };
    }
    if (!rows.length) return { names, complete: true };
    names.push(...rows.flatMap((row) => row.dns_names));
    query.set('after', rows[rows.length - 1].id);
  }
  return { names, complete: false };
}

/** Sort key that keeps the names of one subdomain together: "a.b.example.com" -> "com.example.b.a". */
const byParent = (name: string) => name.split('.').reverse().join('.');

type Found = { source: string; names: string[]; complete: boolean };

/**
 * crt.sh, joined by Cert Spotter when it is slow, fails or finds nothing (an
 * overloaded crt.sh can also answer with an empty list, so "none" needs the
 * word of both). The first with names wins.
 */
function search(domain: string): Promise<Found> {
  return new Promise((resolve, reject) => {
    let second: Promise<Found> | null = null;
    const askSecond = () => {
      clearTimeout(timer);
      second ??= fromCertSpotter(domain).then((found) => ({ source: 'Cert Spotter', ...found }));
      return second;
    };
    const first = fromCrtSh(domain).then((names): Found => ({ source: 'crt.sh', names, complete: true }));
    const timer = setTimeout(() => askSecond().then((found) => found.names.length && resolve(found)).catch(() => {}), PATIENCE_MS);
    first
      .then((found) => (found.names.length ? found : askSecond()))
      .catch(askSecond)
      .then(resolve, reject);
  });
}

export async function findSubdomains(domain: string) {
  const { source, names: found, complete } = await search(domain).catch(() => {
    // A failed provider request says nothing about the domain itself.
    throw new Error('ct_unavailable');
  });
  // A certificate can also cover unrelated names (example.com next to
  // notexample.com), so only the domain itself and names under it count.
  const names = [...new Set(found.map((name) => name.trim().toLowerCase()))]
    .filter((name) => name === domain || name.endsWith(`.${domain}`))
    .sort((a, b) => byParent(a).localeCompare(byParent(b)));
  return { domain, source, names: names.slice(0, MAX_NAMES), total: names.length, complete };
}

export type SubdomainsData = Awaited<ReturnType<typeof findSubdomains>>;
