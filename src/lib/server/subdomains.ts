// Names seen in Certificate Transparency logs: every public TLS certificate
// is logged, so this lists the host names a domain has had certificates for.
// crt.sh first (complete but slow), Cert Spotter if crt.sh does not answer.

const MAX_NAMES = 1000;
const MAX_PAGES = 4;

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

export async function findSubdomains(domain: string) {
  // When crt.sh is overloaded it can also answer with an empty list, so
  // "nothing" is checked with Cert Spotter as well.
  let source = 'crt.sh';
  let complete = true;
  let found = await fromCrtSh(domain).catch(() => null);
  if (!found?.length) {
    const other = await fromCertSpotter(domain).catch((error: unknown) => {
      if (!found) throw error;
      return { names: [], complete: true };
    });
    if (other.names.length) source = 'Cert Spotter';
    ({ names: found, complete } = other);
  }
  // A certificate can also cover unrelated names (example.com next to
  // notexample.com), so only the domain itself and names under it count.
  const names = [...new Set(found.map((name) => name.trim().toLowerCase()))]
    .filter((name) => name === domain || name.endsWith(`.${domain}`))
    .sort((a, b) => byParent(a).localeCompare(byParent(b)));
  return { domain, source, names: names.slice(0, MAX_NAMES), total: names.length, complete };
}

export type SubdomainsData = Awaited<ReturnType<typeof findSubdomains>>;
