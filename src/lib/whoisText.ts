// Classic WHOIS answers are free text, laid out differently by every registry.
// Three layouts cover nearly all of them: "Registry Expiry Date: 2027-…",
// JPRS's "[Expires on]  2027/…", and a heading with its lines below it
// ("Registrar:" / "    Gandi SAS").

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
  registrant: ['registrant organization', 'registrant organisation', 'registrant contact organisation', 'registrant name', 'registrant', 'organization', 'org', 'holder'],
  registered: ['creation date', 'created on', 'registered date', 'registered', 'registered on', 'created', 'registration date', 'record created', 'registration time', 'domain created', 'domain name commencement date', 'assigned'],
  expires: ['registry expiry date', 'registrar registration expiration date', 'expires on', 'expiry date', 'expiration date', 'expires', 'expire', 'expire date', 'expiration time', 'paid till', 'valid until', 'validity'],
  updated: ['updated date', 'last updated', 'last updated on', 'last update', 'last modified', 'modification date', 'changed', 'updated'],
  status: ['domain status', 'status', 'state', 'lock status', 'registration status', 'domaintype'],
  nameServers: ['name server', 'nserver', 'nameserver', 'name servers'],
};
const KNOWN = new Set(Object.values(KEYS).flat());

type Section = 'registrar' | 'registrant' | 'nameServers' | 'status' | 'dates' | 'other';

/** Which part of the answer a heading opens; null for a line that is not a heading. */
function sectionOf(heading: string): Section | null {
  if (/^(current )?registr?ar$/.test(heading)) return 'registrar';
  if (/^(registrant|holder|domain owners \/ registrant|registrant contact information)$/.test(heading)) return 'registrant';
  if (/^(name ?servers?( list| information)?|name servers information|nservers|dns servers|domain servers)$/.test(heading)) return 'nameServers';
  if (/^(domain status|flags)$/.test(heading)) return 'status';
  if (heading === 'relevant dates') return 'dates';
  // People other than the holder, and "[Whois] Updated: <now>": nothing in there is about the name itself.
  return /^((administrative|admin|technical|tech|billing|registrar technical) contacts?|domain managers|on-site\(s\)|admin|tech|whois|keys)$/.test(heading) ? 'other' : null;
}

/** Lines of a contact that would be mistaken for the domain's own. */
const OF_CONTACT = new Set(['status', 'state', 'created', 'changed', 'updated', 'registered']);
const NAMES = ['organization', 'organisation', 'organization name', 'org', 'company english name', 'name'];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A date as registries write it, as "2027-01-31"; null when it is not one or its order is unclear. */
export function isoDate(text: string | undefined): string | null {
  const t = (text ?? '').trim();
  const make = (year: string, month: string | number, day: string) => {
    const [m, d] = [Number(month), Number(day)];
    return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
  };
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  let p: RegExpExecArray | null;
  if ((p = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(t) ?? /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(t))) return make(p[1], p[2], p[3]);
  if ((p = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/.exec(t))) return make(p[3], p[2], p[1]); // the day first, as all registries that write it so do
  if ((p = /^(\d{4})-([a-z]{3})[a-z]*-(\d{1,2})/i.exec(t))) return make(p[1], month(p[2]), p[3]);
  if ((p = /^(\d{1,2})(?:st|nd|rd|th)?[- ]([a-z]{3})[a-z]*[- ](\d{4})/i.exec(t))) return make(p[3], month(p[2]), p[1]);
  if ((p = /^(?:[a-z]{3} )?([a-z]{3}) +(\d{1,2}) (?:[\d:]+ (?:[A-Z]+ )?)?(\d{4})/i.exec(t))) return make(p[3], month(p[1]), p[2]);
  return null;
}

/** "REDACTED", "NOT DISCLOSED!" and the registry's own codes for a person ("mmr-171440") are not names. */
const isName = (value: string) => !/^(redacted|not (disclosed|shown|available)|data redacted|hidden|none\b|-$)/i.test(value) && !/^(?=.*\d)(?=.*-)[\w-]+$/.test(value);

export function parseWhois(raw: string): WhoisFields {
  const values = new Map<string, string[]>();
  const add = (key: string, value: string) => values.set(key, [...(values.get(key) ?? []), value]);
  const inSection = { registrar: new Map<string, string>(), registrant: new Map<string, string>() };
  let section: Section | null = null;
  let filled = false; // has the section had a line yet?

  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) {
      if (filled && section !== 'nameServers') section = null;
      continue;
    }
    if (/^\s*[%#>]/.test(line) || /^\[.*\s\]\s*$/.test(line)) continue; // comments and the JPRS banner
    const found = /^\s*(?:[a-z]\.\s*)?\[([^\]]+)\]\s*(.*)$/.exec(line) ?? /^[\s*]*([A-Za-z][A-Za-z /()'.&-]{1,150}?)[.\s]*:(?!\/\/)\s*(.*)$/.exec(line);
    const text = line.trim();
    const value = found?.[2].trim() ?? '';
    const key = (found?.[1] ?? text).replace(/\s+\([^)]*\)\s*$/, '').trim().toLowerCase().replace(/^(paid|registrar)-/, '$1 ');
    const heading = value ? null : sectionOf(key);
    if (heading) {
      section = heading;
      filled = false;
      continue;
    }
    filled = true;
    if (!found) {
      if (section === 'nameServers') {
        if (/^[\w-]+(\.[\w-]+)+\.?(\s|$)/.test(text)) add('name server', text);
        else section = null;
      } else if (section === 'status') add('domain status', text);
      else if (section === 'dates') {
        const [, what, when] = /^(registered on|expires on)\s+(.*)$/i.exec(text) ?? [];
        if (what) add(what.toLowerCase(), when);
      } else if ((section === 'registrar' || section === 'registrant') && !inSection[section].size) inSection[section].set('name', text.replace(/\s*\(https?:.*$/, ''));
      continue;
    }
    if (!value) continue;
    // "DNS:" is a name server for .rs and .mx, but for .dk the domain itself once more.
    if ((section === 'nameServers' && key === 'hostname') || (key === 'dns' && (section === 'nameServers' || value !== values.get('domain')?.[0]))) add('name server', value);
    else if (section === 'registrar' || section === 'registrant' || section === 'other') {
      if (NAMES.includes(key)) {
        if (section !== 'other' && !inSection[section].has(key)) inSection[section].set(key, value);
      } else if (KNOWN.has(key) && !OF_CONTACT.has(key)) {
        section = null; // the section is over
        add(key, value);
      }
    } else add(key, value);
  }

  const all = (field: keyof WhoisFields) => KEYS[field].flatMap((key) => values.get(key) ?? []);
  const day = (field: keyof WhoisFields) => all(field).map(isoDate).find(Boolean) ?? null;
  const named = (field: 'registrar' | 'registrant') => {
    const own = NAMES.flatMap((key) => inSection[field].get(key) ?? []).find(isName);
    return own ?? all(field).find(isName) ?? null;
  };
  const state = values.get('state')?.[0]; // co.jp names: "Connected (2027/01/31)", the day it runs out
  return {
    registrar: named('registrar') ?? all('registrar')[0] ?? null,
    registrant: named('registrant'),
    registered: day('registered'),
    expires: day('expires') ?? isoDate(/\((.+)\)/.exec(state ?? '')?.[1]),
    updated: day('updated'),
    status: [...new Set(all('status').flatMap((s) => s.replace(/\s+\(?https?:.*$/, '').split(/,\s*/)))].filter((s) => s && !/^not available$/i.test(s)),
    nameServers: [...new Set(all('nameServers').map((s) => s.split(/\s/)[0].toLowerCase().replace(/\.$/, '')))].filter((s) => s.includes('.')),
  };
}

const NOBODY = /^\s*(free|available|not registered|no object)/i;
const NOT_FOUND = /no match|not? (data |entries |object )?found|not been registered|does not exist|not_found|no matching record|nothing found|no such domain|no data was found|is available for|^\s*(domain )?status:\s*(free|available)/im;

/**
 * What an answer says about the name. 'unclear' is an answer that neither
 * describes a domain nor says there is none, such as "not permitted": it must
 * not be passed on as "not registered".
 */
export function whoisVerdict(raw: string, fields = parseWhois(raw)): 'registered' | 'free' | 'unclear' {
  const { status, nameServers, ...texts } = fields;
  if (Object.values(texts).some(Boolean) || nameServers.length > 0) return 'registered';
  if (status.some((s) => NOBODY.test(s)) || NOT_FOUND.test(raw)) return 'free';
  return status.length ? 'registered' : 'unclear';
}
