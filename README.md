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
