// Names seen in Certificate Transparency logs: every public TLS certificate
// is logged, so this lists the host names a domain has had certificates for.
// crt.sh first (complete but slow), Cert Spotter if crt.sh does not answer.

const MAX_NAMES = 1000;

async function getJson<T>(url: string, timeoutMs: number): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`http_${response.status}`);
  return response.json() as Promise<T>;
}

async function fromCrtSh(domain: string): Promise<string[]> {
  const rows = await getJson<{ name_value: string }[]>(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json&exclude=expired&deduplicate=Y`, 25_000);
  return rows.flatMap((row) => row.name_value.split('\n'));
}

async function fromCertSpotter(domain: string): Promise<string[]> {
  const rows = await getJson<{ dns_names: string[] }[]>(`https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(domain)}&include_subdomains=true&expand=dns_names`, 15_000);
  return rows.flatMap((row) => row.dns_names);
}

/** Sort key that keeps the names of one subdomain together: "a.b.example.com" -> "com.example.b.a". */
const byParent = (name: string) => name.split('.').reverse().join('.');

export async function findSubdomains(domain: string) {
  // When crt.sh is overloaded it can also answer with an empty list, so
  // "nothing" is checked with Cert Spotter as well.
  let source = 'crt.sh';
  let found = await fromCrtSh(domain).catch(() => null);
  if (!found?.length) {
    const other = await fromCertSpotter(domain).catch((error: unknown) => {
      if (!found) throw error;
      return [];
    });
    if (other.length) source = 'Cert Spotter';
    found = other;
  }
  // A certificate can also cover unrelated names (example.com next to
  // notexample.com), so only the domain itself and names under it count.
  const names = [...new Set(found.map((name) => name.trim().toLowerCase()))]
    .filter((name) => name === domain || name.endsWith(`.${domain}`))
    .sort((a, b) => byParent(a).localeCompare(byParent(b)));
  return { domain, source, names: names.slice(0, MAX_NAMES), total: names.length };
}

export type SubdomainsData = Awaited<ReturnType<typeof findSubdomains>>;
