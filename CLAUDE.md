# CLAUDE.md

Next.js 16 (App Router) + React 19 + Tailwind 4 site for net.aki.sh. Deployed
by Dokploy from the `Dockerfile` (standalone output); pushing `main` deploys.

## Hosts and the visitor's address
- `net.aki.sh` is proxied by Cloudflare. Traefik sets `X-Real-Ip` to the peer
  (a Cloudflare address) and the visitor is taken from `CF-Connecting-IP`, but
  only when the peer is in Cloudflare's ranges (`src/lib/server/clientIp.ts`).
- `ipv4.net.aki.sh` (A only) and `ipv6.net.aki.sh` (AAAA only) are DNS-only
  and answer `/api/ip` on any path; the page calls them to test each family.
  On jp, IPv6 connections reach Traefik through Docker's proxy, so the IPv6 host
  cannot see the visitor's address, only that IPv6 worked (`source: 'hidden'`);
  the browser then asks Cloudflare's `ipv6.icanhazip.com` (`src/lib/myIp.ts`).
- `src/proxy.ts`: those two hosts, plain-text answers for command-line clients
  on `/`, and the `/ja` / `/en` redirect.

## Code
- `src/lib/ip.ts`: IPv4/IPv6 parsing, formatting (RFC 5952), CIDR math,
  special-purpose ranges. Shared by server and browser. BigInt values are
  written as `BigInt(n)`, not `123n`: Next's build-time type check rejects
  BigInt literals.
- `src/lib/server/geoDatabases.ts` opens, downloads and refreshes the location
  databases: MaxMind GeoLite2 City when `MAXMIND_ACCOUNT_ID` /
  `MAXMIND_LICENSE_KEY` are set (downloaded at run time into `data/`, refreshed
  every 3 days), else DB-IP Lite City; ASN from DB-IP Lite
  (`scripts/fetch-dbip.sh` during the Docker build). `src/instrumentation.ts`
  starts it. `lookup.ts` answers from them (place, provider, reverse DNS). Both
  credits are in the footer (the GeoLite EULA requires it).
- Place of an address: `src/lib/choosePlace.ts` picks between the databases and
  says whether the city is `sure`; if not, pages name only the country and give
  the city as a possibility. Its km figures were measured on 3,456 addresses of
  known position (RIPE Atlas), so do not tune them by feel. `placeHints.ts` has
  prefecture codes in Japanese providers' reverse names (checked on 5,800 names)
  and the clouds' regions (`cloudRanges.ts` fetches their lists daily). Tried and
  dropped: providers' geofeeds (the databases already have them), RIPE IPmap
  (often a continent off, and it would be told the address).
- Lookup tools (`/[locale]/lookup/[tool]`, APIs under `src/app/api/<tool>`): DNS
  (DoH JSON at Cloudflare/Google/NextDNS + the domain's authoritative servers),
  WHOIS (RDAP via IANA bootstrap, port-43 WHOIS for TLDs without RDAP such as
  .jp), SSL/TLS, HTTP, mail (MX/SPF/DKIM/DMARC/MTA-STS), BGP (RIPEstat),
  blocklists (DNSBL through the server's own resolver). `src/lib/server/guard.ts`
  has the input parser, a per-visitor rate limit (300/min; `STRICT`, 60/min, for port checks and TURN; the owner wants it loose), a short cache and
  `lookupRoute()`, which makes a route's GET out of those. Routes stay a few
  lines long; the work and the response type (`DnsData`, `SslData`, …) live in
  the matching file in `src/lib/server/`, and the browser imports that type with
  `import type`.
- A check that could not be made must say so, never look like "no" or "not set":
  `answer()` in `dns.ts` throws on SERVFAIL (`doh()` does not), `mustWork()` stops
  a tool early for names that do not exist or have broken DNSSEC, TLS versions are
  `null` when the server stayed silent, and each blocklist must list its own test
  entry before "not listed" is believed (`works()` in `dnsbl.ts`).
- WHOIS: `whoisVerdict()` tells `free` from `unclear`. A registry that turns this
  server away, stays silent (.es) or has no WHOIS (.gr, .vn) must never read as "not
  registered". `whoisText.ts` was checked against the real answers of about 50
  registries in December 2026.
- Site stack: signals in `stackRules.ts` (headers, HTML, cookies, CNAME/NS/MX,
  reverse names, TXT proofs of ownership). Match HTML by the address of a script or
  file, not by a product's name, which any article may mention. A mail or name
  server under the domain itself is worded as "seems to run its own" (`runBy()`).
- `world.ts` measures ping and DNS from about 20 countries through Globalping
  (public, no account: 250 tests an hour for this server, one per country), so it
  runs only on a button press, is cached and has its own limit per visitor.
- `smtp.ts` checks a domain's mail servers up to STARTTLS. Oracle closes outgoing
  port 25 on jp/us/sg, so it asks `agent/smtp-probe` (Go, no Docker there) on
  sg-server-2 and nl-server over Tailscale. The probe has no code that names a
  sender or recipient, opens only port 25 of public IPv4 addresses, and has an
  hourly limit; never move it to jp-server-2, whose address sends our own mail.
  A mail server that does not answer is "could not check", not "down". A probe
  counts as working only if it reaches a known mail server (its `/health`); with none
  left the tool says it is unavailable (`smtp_unavailable`).
- `src/lib/recordMaker.ts` writes SPF and DMARC records from what is published
  now. An `include:` belongs in `SENDERS` only if the name really has an SPF
  record (`dig TXT`).
- Problem guides (`/guide/<id>`, steps in `src/components/lookup/guides.ts`): the
  steps open the ordinary tools with `&guide=<id>`, and the tool offers the next
  step below its answer. They never run several tools at once.
- Terminal: `curl net.aki.sh/<tool>/<target>` → `src/proxy.ts` → `/api/cli`, which
  calls the tool's own JSON route and words it with `src/lib/cli/views.ts`
  (`print.ts` lays it out and strips control characters from foreign text;
  `commands.ts` says which paths are commands). A new tool needs a view there and
  an entry in `ROUTES`. `curl net.aki.sh` alone must stay the bare address.
  Verdicts and words shared with the pages are in `src/lib/verdicts.ts`.
- "No such name" from DNS does not prove that nothing is below that name:
  twitter.com's servers say it of `_domainkey` although keys exist. Only a signed
  NXNAME does (`src/lib/dnsProof.ts`), so DKIM is `none` only then.
- When jp, us or sg does not answer, `askAll()` says `server_down` and the page "this
  server is unavailable right now"; the owner wants no stand-in measurements.
- What two tools judge is judged in one place: SPF, DMARC and DKIM in
  `src/lib/mailPolicy.ts`, the kind of network in `src/lib/networkKind.ts`.
  Certificate revocation reads the authority's CRL (`src/lib/der.ts`).
- The IP tool pings the address from the three regions and drops the database's
  place when the replies came too fast for it, or when it is anycast
  (`isAnycast`, `placeFits` in `src/lib/routeMap.ts`). `describe()` serves the
  visitor's own address and asks no outside service about it; `describeMore()`
  (PeeringDB, RIPEstat) is for looked-up addresses only.
- Each tool's result view is one file in `src/components/lookup/results/`; what
  they share is in `shared.tsx` there. `src/components/ui.tsx` has the general
  parts (`Checks`, `More`, `RunButton`, `ErrorBox`, `Footnote`, `pill`, …).
- Anything that connects to a host a visitor typed (SSL, HTTP, MTA-STS policy)
  must go through `src/lib/server/safeNet.ts`: `safeFetch()` for HTTP, or
  `assertPublic()` before connecting (Node skips `lookup` for IP literals) and
  `safeLookup` for the connection, so private, loopback, link-local and
  metadata addresses can never be reached. Ports 80 and 443 only; 25 is
  opened by `agent/smtp-probe`, for hosts from MX records.
- `src/lib/query.ts` tells what a visitor typed (domain, IP, AS, URL, CIDR);
  `lookup/tools.ts` maps that to the tools that accept it. `ToolFinder` (the one
  input on `/lookup`) and `ToolFrame` (same target, other tool) both use it.
  `src/lib/whoisText.ts` reads fields out of port-43 WHOIS text.
- Text lives in `src/i18n/ja.ts` and `en.ts`; pages get their slice as props.
  Join pieces with the helpers in `src/i18n/text.ts` (`fill`, `withNote`,
  `listText`) or `common.sep`, so English pages do not get （）、・.
- `scripts/deploy-agent.sh` reads logins and addresses from `scripts/agents.env`
  (not in Git; this repository is public). Addresses of the private network stay
  in `src/lib/server/`, never in files the browser loads.
- Two places, kept apart on purpose: "your connection" (`/`) and "tools"
  (`/lookup`, a plain list; each tool at `/lookup/<tool>` with its own input,
  plus `/subnet`). The header has just those two links, in a floating white bar
  like the one of the NTP page. On wide screens it also has a search box, only on
  pages without one of their own (`QuickSearch` in `AppShell.tsx`). It is one row
  at every width; the sign in it is also `src/app/icon.svg` and `favicon.ico`.
- `src/components/Frame.tsx` is the page of every tool (`ToolFrame`) and
  connection test (`TestFrame`): name, then the search box or button, then the
  answer. The other tools are in a list beside it on wide screens and behind one
  button on smaller ones. Put nothing else above the answer; the owner found the
  earlier rows of tabs hard to use.
- A result opens with a `Hero`: the verdict as a sentence ("この証明書は正しく
  使えます"), never a bare number or code, with the one detail that belongs to it
  as `note`. Nothing below repeats it.
- Then `Checks`: findings with a verdict come first (`ok`), one per line, with
  what to do about it as `hint`; items without `ok` are plain facts and are set
  denser. Amber and red are for things worth fixing. What is normal or only nice
  to have gets `ok: 'info'` (unsigned DNSSEC, answers that differ by location).
- Everything else goes in `More`, closed by default, one `More` per topic so its
  label says exactly what opens; never a generic "details". When the list itself
  is what was asked for (subdomains, DNS records, an AS's prefixes, the
  blocklists), show it directly (`FilterList` adds a filter box past 20 items);
  only TXT strings that merely prove ownership are folded.
- Names and addresses of web sites in results open the site itself in a new tab
  (`SiteLink`; `HostLink` adds a button that looks the name up here). IPs, AS
  numbers, name servers and mail servers link to their tool with `ToolLink`. On
  phones, `Table` with `stack` turns each row into label/value lines; use it for
  any table with more than two wide columns.
- Text is 13px at the smallest and anything to press at least 34px high (links
  inside a line of text aside).
- `/api/selfcheck`: once a day (and 2 minutes after a start) the server runs the
  lookups with known answers in `src/lib/selfCheckCases.ts`; 503 lists what still
  fails after three tries. A new outside source needs a case there.
- API errors must not be 502 or 504: Cloudflare replaces their body, and the page
  could not tell the visitor why it failed.
- Look (the owner changed this from black and white in December 2026): close to
  Google's products. Pale ground, white cards with large round corners, pill
  buttons and tabs, one blue for whatever can be pressed; green, amber and red
  only for verdicts, each with its own icon. No shadows beyond the map buttons.
  Do not copy Google's logo or exact colours. Tokens in `src/app/globals.css`
  use shadcn/ui's names, each as `light-dark(light, dark)`. The device's setting
  decides until the header button is pressed (`src/components/theme.ts`).
- Switching the language must feel instant and lose nothing: results, typed text
  and running tests live in `useKept` (not `useState`), as data and never as
  finished sentences; `LookupTool` keeps its answers for five minutes.
- Map: MapLibre in `WorldMap.tsx` (frame), `mapEngine.ts` (loaded only where a
  map is shown), `mapStyle.ts` (looks) and `mapLayout.ts` (geometry). The world is
  one file on this site, a zoom 0-6 extract of Protomaps' OpenStreetMap basemap
  that `scripts/prepare-map.sh` downloads from this repository's `map-<date>`
  release before `dev` and `build`. No map service is contacted, and
  "© OpenStreetMap" must stay visible on the map.
- Components: shadcn/ui parts as generated in `src/components/shadcn/` (add more
  with `npx shadcn@latest add <name>`), wrapped by our own in
  `src/components/ui.tsx`; pages use the wrappers. `Checks` and `Table` bring
  their own card unless they are already in one (`Surface`). Icons are Lucide,
  one per tool in `src/components/icons.ts`.

- Waiting looks the same everywhere (`ui.tsx`): `Loading` (spinner, what is being
  done, elapsed seconds), `Waiting` (the same with the outline of the answer) where
  the answer replaces the page, `Pending` in place of a single value. Never "…" or
  words inside a button. `RunButton` turns into `Loading` by itself.
- `Flag` goes before a country's name, not where the country is doubtful.
- Code is not run through Prettier (the files are hand-formatted; a default
  Prettier run rewrites everything).

## Checks
- `npm test` (Node's test runner on the `*.test.ts` files in `src/lib`, `src/lib/cli`, `src/components`, `src/components/me` and `src/i18n`; files they import need relative imports with `.ts`), `npm run lint`, `npm run typecheck`, `npm run build`.
- Security headers (CSP etc.) are set in `next.config.ts`; a new browser-side
  connection target must be added to its `connect-src` list.
- DB-IP data refreshes itself monthly at run time (`geoDatabases.ts`), so `data/`
  must stay writable by the app user (see Dockerfile).

## Commits
Author `Aki <155136461+AxAce67@users.noreply.github.com>`; no Claude co-author
lines or "Generated with" footers.
