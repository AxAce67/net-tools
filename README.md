# net.aki.sh

Network tools in Japanese and English: **https://net.aki.sh**

- **Your connection**: IP address, IPv4/IPv6 reachability, provider and place,
  device clock, browser details and request headers, plus tests for speed,
  latency, VPN, DNS leaks, WebRTC and open ports.
- **Tools** for a domain, IP address, AS number or URL: domain check, site
  stack, DNS and its propagation, WHOIS, SSL/TLS, HTTP, mail, BGP, blocklists,
  IPv6, subdomains, ping and route from Osaka, Phoenix and Singapore.
- A mail header analyzer and an IPv4/IPv6 subnet calculator that run entirely
  in the browser.

From a terminal:

```sh
curl net.aki.sh          # your IP address (-4 / -6 pick the family)
curl net.aki.sh/github.com            # looks it up with the tool that fits
curl net.aki.sh/dns/github.com        # any tool: ssl, whois, mail, ping, …
curl net.aki.sh/help                  # all of them
curl net.aki.sh/api/ip                # JSON instead of text
```

## Development

Next.js (App Router), React, Tailwind CSS, shadcn/ui and Lucide icons.

```sh
npm install
sh scripts/fetch-dbip.sh   # DB-IP Lite databases into data/
npm run dev
```

Before pushing: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

| Path | What is there |
|---|---|
| `src/app` | pages (`[locale]`) and the JSON APIs (`api`) |
| `src/components` | the interface; `lookup/results` has one view per tool |
| `src/lib/server` | the lookups themselves |
| `src/i18n` | all texts, `ja.ts` and `en.ts` |
| `agent` | the small server that measures from each region |

Optional environment variables: `MAXMIND_ACCOUNT_ID` / `MAXMIND_LICENSE_KEY`
(GeoLite2 instead of DB-IP for places), `CF_TURN_KEY_ID` / `CF_TURN_KEY_TOKEN`
(packet loss in the speed test), `DNSBL_RESOLVER` (DNS server for blocklists).
Ping, route, propagation and the DNS leak test need the agents.

## Data

GeoLite2 by [MaxMind](https://www.maxmind.com) and [IP Geolocation by
DB-IP](https://db-ip.com) (CC BY 4.0), both read locally; the map is
© [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL),
as prepared by [Protomaps](https://protomaps.com), drawn with
[MapLibre](https://maplibre.org).

## License

The code is under the [MIT License](LICENSE). The flags
(`src/app/flags.woff2`) are [Twemoji](https://github.com/twitter/twemoji) graphics,
CC BY 4.0. The databases and map data above
keep their own licences.

## Interpreting results

The lookup page keeps up to 32 successful responses in memory for one minute.
Refresh asks the API again. Server and upstream caches still apply. The time
shown is when the browser received the response, and the duration includes
network time. Copy result copies the displayed lookup's JSON snapshot with
its query, parameters, receipt time and duration. The JSON link makes a new
request. Review the query and result for private information before sharing.

Diagnostic history is opt-in per result. The browser stores up to 20 snapshots
(1 million UTF-16 code units total) in localStorage, evicting oldest saves first.
Queries, options and response data can contain sensitive information. Compare
uses the same tool, exact input and options. DNS and propagation comparisons
ignore TTL and answer order by default. HTTP comparisons omit timing and raw
headers by default. Expand the comparison options to include those fields.
Opening a lookup can make another request. Viewing saved JSON is local.

For domain queries, `/api/dns?q=example.org` returns `statuses` per record
type. The top-level `status` describes the A query. A successful query with
no records returns an empty array. A failed query returns `null` for that
record type, with a DNS response code or `UNAVAILABLE` in `statuses`.
The DNSSEC fields `signed`, `validated` and `zone` can be null when the
corresponding evidence is unavailable. DNS comparison needs at least two
responses. The web and terminal views share these rules in `src/lib/verdicts.ts`.

Run `npm test` for offline regression tests, including partial DNS failures
and cache behavior. Run `(cd agent/smtp-probe && go test ./...)` for the SMTP
probe. A live check of regional measurements needs access to the agents.

## Diagnostic engine

The 14 lookup tools plus route, SMTP and world measurements share the
contract in `src/lib/diagnostics.ts`. It defines payload types, accepted
targets, URL options, cache lifetimes and public error codes. The browser
imports no server implementation. When adding a tool, register it there,
create a `diagnosticRoute` handler and add its web and CLI renderers.

- `src/lib/server/diagnosticInput.ts` parses and normalizes the input before
  caching. HTTP retains the full URL. Other URL lookups use the host.
- `src/lib/server/diagnosticRoute.ts` applies the visitor limit, runs the
  lookup and adds metadata on success and failure. The CLI forwards it.
- `src/lib/server/cache.ts` shares in-flight work and successful results by
  diagnostic, target kind, normalized target and options within one process.
  IP information for literal addresses skips the result cache. World
  measurements charge their separate allowance only on a new lookup.

The JSON body retains the tool's result or `{ "error": "invalid" }` style
of failure. `Server-Timing: diagnostic;dur=12.3` reports milliseconds spent
in the current diagnostic handler, including waits. It excludes CLI formatting,
supplemental CLI measurements and browser/network overhead. Copied results
include this as `serverMs`, the browser duration as `elapsedMs` and the
following `X-Diagnostic-Cache` state as `cache`.

| State | Meaning |
|---|---|
| `miss` | Started a lookup eligible for caching |
| `shared` | Waited for a matching lookup already running |
| `hit` | Reused a completed result |
| `bypass` | No whole-result cache, or rejected before lookup |

These states cover the whole diagnostic. Individual data sources can have
their own caches. The connection tests under `/me` retain their own APIs.

With the app running locally, use Node 24 to check the HTTP contract.
Override `PORT` if the app is not on localhost port 3000.

```sh
node scripts/check-diagnostics.mjs
node scripts/check-diagnostics.mjs --live  # also queries DNS for example.org
```

### DNS, HTTP and TLS details

- Domain DNS results include `delegation.steps`. For each observed zone, the
  server compares exact-owner NS records from the resolver with a non-recursive
  TCP referral from one parent server. A null `agrees` means no comparison
  was possible, including at the root. A mismatch reflects this sample only.
  The path covers up to seven levels below the root. Outbound TCP 53 is
  needed for direct referrals.
- HTTP `hops[].timing` gives milliseconds for name resolution and address
  checks, TCP setup, TLS negotiation (null for plaintext), and sending the
  request through receiving response headers. Each hop uses a new connection
  pinned to checked public addresses. The bars share a scale across hops.
  `totalMs` includes all four phases over all hops. The existing `hop.ms`
  excludes name resolution. Neither includes body transfer or the HTTP/3
  advertisement lookup.
- TLS `chain[].validity` describes the time window when checked. `link`
  describes verification against the next issuer certificate available to
  Node. A missing issuer can leave the last link unavailable on a trusted
  connection. The separate `authorized` field reports TLS authorization.

Run `node scripts/check-diagnostics.mjs --details` against the local app
for live checks using example.org and the HTTP-to-HTTPS redirect on github.com.

### Regional measurements

Open the status panel on the ping or DNS propagation page, or request
`GET /api/regions`. Each app process shares one report for 60 seconds.
The report contains a UTC timestamp, the number of regions that passed
the DNS measurement (`ready`), and three checks per region.

| Check | Expected response |
|---|---|
| `publicPing` | HTTP 204 from the public HTTPS endpoint |
| `control` | Private health endpoint confirms its configured region |
| `measurement` | The regional resolver returns 1.1.1.1 among the A records for one.one.one.one |

Times in the report include the round trip from the app. A failed health
check skips the DNS request (`measurement: null`). HTTP 200 indicates
`ok`. HTTP 503 includes the same JSON breakdown for `degraded` or
`unavailable` (no working DNS measurement). The daily self-check uses
this endpoint alongside its existing ping and DNS checks.

Only the designated jp server and authorized containers can request private
measurements. Development machines may see a healthy control endpoint and
`forbidden` on the actual check. Keep the agent allowlist intact. To verify
the local checkout on an authorized host with Node 24, run from the repo root

```sh
node --input-type=module -e "import { regionStatus } from './src/lib/server/agents.ts'; console.log(JSON.stringify(await regionStatus(), null, 2))"
```

Ping results include `lossPct`, `medianMs` and `jitterMs`. Jitter is the mean
absolute change between consecutive received RTT samples. It is null with
fewer than two replies. A silent target can have 100% loss. A failed agent
has an error code and no loss estimate. Four packets are a short sample.

### Extended measurements

These checks run on demand in the result pages. `GET /api/insights` accepts
`kind` and a single `q` target, with 20 requests per visitor per minute.
Successful investigations are reused for 30 seconds except paths (10 minutes)
and clock (fresh server timestamps and a shared NTP sample for 15 seconds).

| Kind | Where | Measurement |
| --- | --- | --- |
| dns | DNS | Three A queries over DoH to each of Cloudflare, Google, Quad9 and NextDNS. Timing includes network, session setup and resolver caching. AD describes the last reply. |
| protocols | HTTP | Verified TCP GET and QUIC HEAD to the final host's HTTPS root, pinned to one public IP. Response protocol and TTFB are observed separately. No redirect following. |
| paths | BGP | Five most frequent AS paths to the current prefix at three hourly snapshots from RIPE RIS. Counts are observations. They do not represent traffic share. |
| clock | Latency | Compare the browser with Osaka and Osaka with ntp-sg.aki.sh and ntp-us.aki.sh. Docker sets NTP_VIA_AGENT=1 to use the private JP host agent (deploy it first). Local development queries those fixed peers directly. The fastest valid peer supplies the correction unless the half-RTT ranges disagree beyond 2 ms of rounding tolerance. A single valid peer is usable without cross-checking. This is a network estimate, not a UTC accuracy guarantee. No target parameter. |
| regions | HTTP, TLS | Three agents perform a certificate-validated HTTPS HEAD at the domain root. |
| mtu | Ping | Four fixed ICMP sizes from each agent, optionally with family=4 or 6. Responses give lower bounds only. |

The app image builds the HTTP protocol helper automatically. For a local
build use Go 1.27 and set the executable path in the app's environment:

```sh
mkdir -p "$HOME/.local/bin"
(cd agent/web-probe && go test ./... && go build -o "$HOME/.local/bin/net-web-probe" .)
export WEB_PROBE_BIN="$HOME/.local/bin/net-web-probe"
npm run dev
```

The helper limits concurrent subprocesses to four in each app instance.
Gzip sizes appear only for complete bodies up to 256 KiB compressed and
2 MiB decoded. A missing reply cannot distinguish a network restriction from
a server limitation. OCSP stapling indicates presence only. Revocation checks
remain separate.

Regional HTTPS and MTU require rebuilding the private measurement agents
using the existing deployment procedure. Keep the JP-only caller policy.
The local preview cannot request private probes directly. Ping and MTR
sessions run up to 10 and 3 rounds respectively and stop scheduling when
the page goes away. P95 uses nearest rank over actual replies. Jitter uses
adjacent replies within each round. Intermediate hops can suppress ICMP.
The WAN IPv4 field on the WebRTC page is evaluated only in the browser.

### Browser utilities

The calculators, IDN, URL and HAR tools process input locally. MAC vendor
lookup uses a bundled snapshot of the IEEE MA-L registry (24-bit assignments).
To refresh the snapshot, review and commit the generated JSON after running

```sh
curl -fsSL https://standards-oui.ieee.org/oui/oui.csv -o /tmp/ieee-oui.csv
python3 scripts/update-oui.py /tmp/ieee-oui.csv
```

Ping, route and propagation clients can request `Accept: application/x-ndjson`
to receive one progress frame per region followed by a result frame. Ordinary
requests retain the JSON format. Check the final frame for errors even on HTTP 200.

## Public API, offline tools and optional monitoring

See [Developers](https://net.aki.sh/en/developers) and the
[OpenAPI document](https://net.aki.sh/api/v1/openapi.json). The public
GET endpoints share a sliding 30 requests/minute budget per IP per process.
The underlying tools retain their own limits. API and CLI clients should
handle 429 and wait at least one minute before trying again.

In Settings, save the offline pack for the current language while connected.
Open Tools for cached calculators, local parsers and saved history.
Refresh the pack after updates. Previous local monitor readings can be exported or cleared in Monitor. DNS answers can rotate. A change is not proof of an incident.
Missing expiry dates may reflect registry policy.

For unattended checks, run the optional client on your own server with
Node 22.18 or later and a private home directory. For example in crontab

    */15 * * * * cd /path/to/net-tools && /usr/bin/node --experimental-strip-types scripts/watch.mjs example.org

Replace the domain with one you manage. The script sends the domain to
the public DNS, WHOIS and TLS API endpoints, keeps 12 snapshots per
domain in ~/.net-aki-watch (or NET_WATCH_DIR) and emits JSON changes
on stdout including failures, recoveries and 30/7/0 day thresholds.
Route stdout through your own alert service or cron mail. It installs
no schedules and sends no email itself. Treat event data as untrusted
text. Remove the cron entry to stop, then remove the host file to forget it.

### Continuous monitoring

Open `/{locale}/monitor` to sign in by email. Local monitor data
stays in the browser until you select and submit a domain. Each account
can schedule 25 monitors at 5, 15 or 60 minute intervals.
HTTP 200–399 counts as success, including redirects without following
them. Uptime is successes divided by completed checks. Missing intervals
are excluded. Two consecutive failures open an incident and the next
success closes it. DNS change emails are limited to one per host per hour.
Certificate and registration expiry reminders use 30, 7, 1 and 0 days.

Provision a dedicated PostgreSQL database with a non-owner login named
`netwatch`. Run `scripts/monitor.sql`, `scripts/monitor-v2.sql`, `scripts/monitor-v3.sql`, `scripts/monitor-v4.sql`, `scripts/monitor-v5.sql`, `scripts/monitor-v6.sql`, `scripts/monitor-v7.sql`, then `scripts/monitor-v8.sql` as the owner. Apply missing versions in order before deploying. Set these server
environment variables at runtime only:

- `MONITOR_URL` — PostgreSQL connection string for the application login
- `MONITOR_SECRET` — independent random secret for code and session digests
- `MONITOR_ORIGIN` — canonical HTTPS origin without a trailing slash
- `MONITOR_SMTP_PASSWORD` — password for the transactional sender in
  `src/lib/server/monitor/store.ts`. Forks should configure their own sender.

Run the production Node server continuously. Its scheduler leases due jobs
in PostgreSQL, polls every 15 seconds after a batch, and retries failed
mail submissions up to five attempts. Email submission does not guarantee
inbox delivery. Daily UTC aggregates and events expire after 90 days.
Check the server log for scheduler errors and review overdue targets after
an outage. Back up the database excluding session and code rows.

Deploy the private measurement agents in Osaka, Phoenix and Singapore
before enabling the scheduler. Two agreeing HTTPS results decide each
round. Unavailable agents do not vote. A lone failed site check shows
partial degradation if the other two succeed. Registration and DNS are
checked centrally. The TLS date is the earliest observed expiry.

Alerts can also go to Discord and one generic HTTPS webhook per domain.
Each channel retries independently. The generic JSON body contains
`id`, `event`, `host`, `time` (UTC) and `detail`. Deduplicate retries by ID.
The application pins public addresses and never follows callback redirects.
Keep MONITOR_SECRET stable, as it also protects stored notification URLs.
Public status links are opt-in per domain. Disabling sharing revokes the
link and a new link is generated on the next publication.

### Monitor operations

Run an independent scheduler with `npm run worker` or build
`docker build -f scripts/monitor-worker.Dockerfile -t net-monitor-worker .`.
It needs the four MONITOR variables, the private DB network and access to
the three agents. Start it, check that the scheduler timestamp advances,
then set `MONITOR_EXTERNAL=1` on the web app and redeploy. The default
embedded scheduler is for single-process installations. Both use the same
leases. To roll back, enable the embedded scheduler before stopping the
worker. Check `GET /api/monitor/health` externally for HTTP 200. It returns
503 for a stale scheduler, unavailable database or delayed queue.

Run `scripts/monitor-backup.sh` daily with PostgreSQL client tools,
PGDATABASE, libpq connection configuration and a dedicated BACKUP_DIR.
Keep the directory private. The helper retains seven days of dumps and
excludes sessions, push subscriptions, queued push messages, codes and WebAuthn challenges. Re-enable push after recovery. Restore into a fresh
database with the netwatch role and verify grants before starting workers.
Back up the monitoring secret separately.

Standard HTTPS root and Ping use regional votes. Other HTTP(S) paths,
case-sensitive keywords and JSON checks use the worker and compare the
first 64 KiB. Use a dot-separated path such as data.0.state and a scalar
value. Do not put credentials in checks. TCP is a single connection to a
public service port (80, 443, 465, 587, 853 or 993). Heartbeat requires
a POST to /api/monitor/beat with Authorization: Bearer and its target key
within each interval. Generate the key in monitor settings. The separate
account read key authorizes GET /api/monitor/summary. Keys appear once.
Individual samples expire after 30 days. The dashboard shows 60 samples
per target. Resolved incidents expire after 90 days. Maintenance mutes
new notifications while checks continue. Owners may send one additional
reminder per target every 15 minutes.

Email is the initial sign-in method. Google and GitHub are optional.
Configure MONITOR_GOOGLE_ID and MONITOR_GOOGLE_SECRET or MONITOR_GITHUB_ID
and MONITOR_GITHUB_SECRET and register the callback at
`${MONITOR_ORIGIN}/api/monitor/oauth`. Link from Account within ten minutes
of signing in. Provider subjects must be explicitly linked. Register spare
passkeys before enabling two-step sign-in. This mode requires email or
a linked provider followed by a passkey. Team access uses verified
emails. Viewers can read monitoring settings and internal notes. Operators
can also acknowledge and comment. Only owners may publish notes.


### Team invitations and standby measurements

Owners invite a verified email address. The recipient must sign in with
that address and accept within seven days. Invites have a ten-minute
cooldown. Members can leave. Owners can cancel pending invites, change
roles or remove access. No access is granted by opening an email link.
Monitors are distinct by domain and check method plus path for HTTP(S)
or port for TCP. The account limit is 25, including paused monitors.

Build `scripts/monitor-standby.Dockerfile` on a separate host. Set
MONITOR_STANDBY_KEY to an independent random 32-byte hex secret on the
web application and standby, and provide the same HTTPS MONITOR_ORIGIN.
Mount a private persistent volume at /state. No database or SMTP
credentials are required on the standby. It syncs every 20 seconds
using POST /api/monitor/standby. When the primary scheduler or endpoint
stops responding, it runs due checks locally after a grace period.
The cached target definitions are cleared after 24 hours without sync.
Queued readings are limited to 100,000 entries and 30 days. They are
replayed idempotently and shown separately from regional uptime.
Heartbeat intake, DNS and expiry checks, incident handling, alerts and
the web UI still require the primary infrastructure. A standby reading
does not trigger a duplicate notification or change the regional vote.


### Monitor v5

Apply the v5 migration before deploying the web, primary and standby images.
DNS checks compare the full returned record value or check for presence.
DNSSEC checks require an A answer with AD from the validating resolver.
TLS verifies hostname, trust and expiry on port 443. These run on one
worker. Per-region rates cover the latest 60 samples and exclude missing
agent responses. The 30-day dashboard rate weights checks by count and
excludes paused targets.

Owners can opt into weekly uptime email, one reminder per unacknowledged
incident and push notifications for the active browser session. The worker
generates VAPID keys on first startup. Preserve MONITOR_SECRET across
deployments for the encrypted private key, subscriptions and manual
favorites/history backups. Successful sign-ins are retained for 90 days.
The optional operations panel only shows aggregate counts to accounts
explicitly listed in monitor_admins by the database owner.

The /ja/status and /en/status pages show scheduler and database health.
The combined public link contains the current set of published IDs.
Revoking an ID removes it from all links. Regenerate a link to add sites.

### Monitor v6 and public observations

Apply v6 before starting the web app and workers. The scheduler accepts
1, 5, 15 or 60 minute intervals. Checks run in batches so intervals are
minimum delays. Daily and weekly mute windows repeat on UTC boundaries
relative to the initial start. A failed Discord or webhook delivery can
be requeued within 24 hours of the event.

- API uses HTTPS GET with optional exact status, header presence or exact
  value, body substring and JSON comparisons. WebSocket uses WSS on 443.
- SMTP and IMAP check TLS greetings on 465 and 993. Minecraft checks Java
  server status on TCP 25565. UDP checks for a DNS response on port 53,
  including negative answers. NTP requires a synchronized response on 123.
- Propagation checks A records in three regions. BGP checks the announcement
  of the first public address and optionally its origin ASN. Domain expiry
  uses a daily registration lookup. Missing registration data is inconclusive.
- Browser checks use public/browser-check.mjs on a separate trusted runner.
  Install Playwright and Chromium, set MONITOR_KEY and schedule the script
  more frequently than the interval. Only successful page loads send a beat.
  A stopped runner and a failed page both result in missing beats.
- Up to ten named keys per account authorize the summary endpoint. Availability
  includes host, paused and health. Summary adds at and ms. Pass a key via
  NET_MONITOR_KEY for `node public/net-tools.mjs summary`.
- The worker records fixed public probes every five minutes, retains 30 days
  and serves the latest 24 hours at /api/observations. No user targets are
  included. Standby skips browser, heartbeat, domain and propagation checks.

### Monitor v7

Apply `scripts/monitor-v7.sql` as the database owner before deploying the web
app and both workers. Defaults preserve two failures to open an incident
and one successful check to recover. Inconclusive checks do not vote or
reset the streak. The optional deadline caps the time to a probe verdict.
Underlying connections retain their own protocol timeouts. Check now
queues work for the next available primary worker and is limited to one
request per target per 30 seconds. Browser and heartbeat checks reevaluate
the last received beat.

The History endpoint needs a signed-in owner or team member. Request
`GET /api/monitor/history?id=<target UUID>&hours=24` with 1, 24, 168 or
720 hours. Percentiles use all timed samples, not the chart averages.
Failure counts start at migration. The rolling SLO uses 30 UTC dates.
Monthly reports use a separate calendar month SLA threshold. Both budget
estimates use check success rates projected over the full period. They
are not measurements of continuous downtime or contractual guarantees.

Notification windows use UTC hours with an exclusive end. Equal hours
allow notifications all day. A fresh down state on the direct upstream
suppresses incident alerts. Suppression is evaluated at event creation
and recorded on events. Alert routing applies to email, push and hooks.
Initial email goes to the owner. Manual and automatic reminder emails go
to the active operator or fall back to the owner. Only accepted operators
can be assigned. Shifts are non-overlapping and up to 31 days each.
The configured escalation delay controls automatic reminders.

The monitor audit log records changed target field names and shift changes
for 90 days. It does not log secrets or actual field values. JSON and CSV
imports create paused monitors with email disabled. Review paths and
conditions before enabling them. Endpoints, credentials, public links,
dependencies and historical data are excluded.

### Service status and network measurements

`/{locale}/status` checks the website, public IP API, monitor scheduler and
three primary regions. The last 30 UTC days of website checks come from
`/api/observations?view=platform`. A reading expires after 11 minutes.
The server cards use the public Kener feed at `status.aki.sh` via
`/api/platform/servers` with a one-minute cache. Host online status is
separate from regional functional tests. Only the three primary hosts
and the site contribute external warnings. Tokyo and Amsterdam are
supplemental HTTPS sources. The overview runs on the application itself and can be unavailable during
a full outage. For external checks, use `/api/monitor/health` for scheduler
health and `/api/regions` for regional checks.

`/{locale}/observatory` redirects to `/{locale}/status?view=network`.
Supplemental HTTPS measurements and third-party sites are for comparison
only. Published monitor pages retain `/{locale}/status?site=...`.

### Monitor v8 and observations

Apply `scripts/monitor-v8.sql` before updating the worker and web service.
The default observations endpoint keeps its 24-hour array. Use
`/api/observations?view=summary&days=7` for charts or set `format=json` or
`format=csv` for raw downloads. Allowed periods are 1, 7 and 30 days.
Times are UTC in downloads and the outage calendar. The chart averages
latency over 5, 35 or 150 minutes. Any observed failure marks that bin red.
Rates exclude unknown checks. Hourly RIPEstat prefix and origin snapshots
cover three fixed addresses and can miss changes between samples.

Optional HTTPS reporters run `bash scripts/observation-node.sh REGION KEYFILE`
every five minutes. Use an independent random 32-byte key encoded as 64
lowercase hex characters in a private file. Provision the region and the
SHA-256 hex digest of the ASCII key without its trailing newline in
`observation_nodes(region,digest)`. Reporters only time the three public
ping endpoints. An upload older than ten minutes disappears from the live
map. These measurements never vote on user incidents.

Monitor DNS changes are private. The detail view queries up to 250 changes
from the last 90 days under the same membership check as sample history.
