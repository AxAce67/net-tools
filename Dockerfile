# net.aki.sh — Next.js standalone server plus the DB-IP Lite databases.
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && sh scripts/fetch-dbip.sh data

FROM golang:1.27-alpine AS probe
WORKDIR /probe
COPY agent/web-probe/ ./
RUN CGO_ENABLED=0 go build -o /web-probe .

FROM node:24-alpine
WORKDIR /app
# The container has no IPv6 route. Node tries each address for only 250 ms
# before moving on, which makes slower IPv4 hosts fail; give each 2 s.
# DNSBL_RESOLVER: the private unbound on us-server (Tailscale), see dnsbl.ts.
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 \
    NODE_OPTIONS=--network-family-autoselection-attempt-timeout=2000 \
    DNSBL_RESOLVER=100.94.118.109 \
    NTP_JP_ADDRESS=100.88.66.32
RUN addgroup -S app && adduser -S -G app app
# Owned by the app user: Next writes its route cache under .next at run time.
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
# With the world map (scripts/prepare-map.sh, run by the build).
COPY --from=build --chown=app:app /app/public ./public
# Writable by the app: geoDatabases.ts replaces the databases each month.
COPY --from=build --chown=app:app /app/data ./data
COPY --from=probe /web-probe /usr/local/bin/net-web-probe
USER app
EXPOSE 3000
CMD ["node", "server.js"]
