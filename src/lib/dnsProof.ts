// Does a name exist, even though it has no record of the type that was asked
// for? A domain with DKIM keys under names nobody can guess still has the name
// `_domainkey` above them, and many DNS servers tell that apart from nothing.
// Not all: those of twitter.com and mercari.com say "no such name" although
// there are keys below it. So "no such name" proves nothing by itself; only a
// signed statement does.

export type Reply = { status: number; /** Types in the NSEC record of exactly this name, when the zone is signed that way. */ nsec: string[] | null };

/**
 * `random` is the reply about a name beside it that surely does not exist: some
 * servers say "exists, but empty" to everything, and then the answer proves nothing (null).
 */
export function exists(reply: Reply, random: Reply | null): boolean | null {
  if (reply.status !== 0) return null;
  // Signed by Cloudflare and others: a missing name is marked NXNAME (type 128, RFC 9824).
  if (reply.nsec) return !reply.nsec.some((type) => type === 'NXNAME' || type === 'TYPE128');
  return random?.status === 3 ? true : null;
}
