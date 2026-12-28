// How strong a domain's SPF and DMARC are. The mail tool and the domain check
// both judge with this, so they cannot disagree.

export type Strength = 'good' | 'weak' | 'broken' | 'missing';

/** `all` is what the record ends in, after following redirect=. */
export type Spf = { count: number; lookups: number; limit: number; all: string | null };

export function spfStrength(spf: Spf | null): Strength {
  if (!spf) return 'missing';
  // Two records or too many lookups make receivers give up; "+all" lets anyone send.
  if (spf.count > 1 || spf.lookups > spf.limit || spf.all === '+' || spf.all === '') return 'broken';
  return spf.all === '-' || spf.all === '~' ? 'good' : 'weak';
}

/** The policy that applies: for a subdomain that inherits the record, sp= comes before p=. */
export function dmarcPolicy(tags: Record<string, string>, inherited: boolean): string {
  return ((inherited && tags.sp) || tags.p || 'none').toLowerCase();
}

export function dmarcStrength(policy: string | null): Strength {
  return policy === null ? 'missing' : policy === 'reject' || policy === 'quarantine' ? 'good' : 'weak';
}

/** An empty p= says that the key was withdrawn. Domains that answer every name alike send their DMARC record here, which has a p= too. */
export function isDkimKey(record: string): boolean {
  const version = /(?:^|;)\s*v=\s*([^;\s]*)/i.exec(record)?.[1];
  return (version === undefined || version.toUpperCase() === 'DKIM1') && /(^|;)\s*p=\s*[^;\s]/i.test(record);
}

/** "v=DKIM1; p=": this key is no longer valid. */
export const isWithdrawnKey = (record: string) => /^\s*v=DKIM1\b/i.test(record) && !isDkimKey(record);

/** `hidden`: there are keys, but under a name that only the mails themselves tell; `off`: every name answers that its key is withdrawn, as domains without mail do; `unknown`: it could not be seen whether there are any. */
export type DkimState = 'found' | 'hidden' | 'off' | 'none' | 'unknown';

export function dkimState(found: boolean, keysExist: boolean | null, withdrawn = false): DkimState {
  return found ? 'found' : withdrawn ? 'off' : keysExist === null ? 'unknown' : keysExist ? 'hidden' : 'none';
}
