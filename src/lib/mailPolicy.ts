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

/** A DKIM record with an empty p= says that the key was withdrawn. */
export function isDkimKey(record: string): boolean {
  return /(^|;)\s*p=\s*[^;\s]/i.test(record);
}
