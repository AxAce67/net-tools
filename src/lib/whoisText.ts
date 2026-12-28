// Classic WHOIS answers are free text. The common fields are picked out of the
// two usual layouts: "Registry Expiry Date: 2027-…" and JPRS's "[Expires on]  2027/…".

export type WhoisFields = {
  registrar: string | null;
  registrant: string | null;
  registered: string | null;
  expires: string | null;
  updated: string | null;
  status: string[];
  nameServers: string[];
};

const KEYS: Record<keyof WhoisFields, string[]> = {
  registrar: ['registrar', 'registrar name', 'sponsoring registrar'],
  registrant: ['registrant organization', 'registrant name', 'registrant', 'organization', 'holder'],
  registered: ['creation date', 'created on', 'registered date', 'created', 'registered', 'registration date', 'registered on'],
  expires: ['registry expiry date', 'registrar registration expiration date', 'expires on', 'expiry date', 'expiration date', 'expires', 'paid-till'],
  updated: ['updated date', 'last updated', 'last update', 'last modified', 'changed'],
  status: ['domain status', 'status', 'state', 'lock status'],
  nameServers: ['name server', 'nserver', 'nameserver', 'name servers'],
};

/** "2027/01/31 01:02 (JST)" and "2027-01-31T…Z" as a date the browser can read; null when it is neither. */
function isoDate(text: string | undefined): string | null {
  const parts = /^(\d{4})[-/.](\d{2})[-/.](\d{2})/.exec(text ?? '');
  return parts ? `${parts[1]}-${parts[2]}-${parts[3]}` : null;
}

export function parseWhois(raw: string): WhoisFields {
  const values = new Map<string, string[]>();
  for (const line of raw.split(/\r?\n/)) {
    if (/^\s*[%#>]/.test(line) || /\]\s*$/.test(line)) continue; // comments and the JPRS banner
    const found = /^\s*(?:[a-z]\.\s*)?\[([^\]]+)\]\s*(.*)$/.exec(line) ?? /^\s*([A-Za-z][A-Za-z /-]{1,60}):\s*(.*)$/.exec(line);
    const value = found?.[2].trim();
    if (!found || !value) continue;
    const key = found[1].trim().toLowerCase();
    values.set(key, [...(values.get(key) ?? []), value]);
  }
  const all = (field: keyof WhoisFields) => KEYS[field].flatMap((key) => values.get(key) ?? []);
  const state = values.get('state')?.[0]; // co.jp names: "Connected (2027/01/31)", the day it runs out
  return {
    registrar: all('registrar')[0] ?? null,
    registrant: all('registrant')[0] ?? null,
    registered: isoDate(all('registered')[0]),
    expires: isoDate(all('expires')[0]) ?? isoDate(/\((.+)\)/.exec(state ?? '')?.[1]),
    updated: isoDate(all('updated')[0]),
    status: [...new Set(all('status').map((s) => s.replace(/\s+\(?https?:.*$/, '')))],
    nameServers: [...new Set(all('nameServers').map((s) => s.split(/\s/)[0].toLowerCase().replace(/\.$/, '')))],
  };
}

/** Does the answer describe a registered domain? ("No match", "Status: free" and the like do not.) */
export function isRegistered(fields: WhoisFields): boolean {
  const { status, nameServers, ...texts } = fields;
  return Object.values(texts).some(Boolean) || nameServers.length > 0 || status.some((s) => !/^(free|available|not registered|no object)/i.test(s));
}
