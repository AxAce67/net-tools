import type { NextConfig } from 'next';

// Where the browser is allowed to connect: this site, the IPv4/IPv6 test
// hosts, the regional agents (speed and latency), and the DNS leak names.
const CONNECT = [
  "'self'",
  'https://ipv4.net.aki.sh',
  'https://ipv6.net.aki.sh',
  // Cloudflare's; tells the browser its IPv6 address (src/lib/myIp.ts).
  'https://ipv6.icanhazip.com',
  'https://jp.net.aki.sh',
  'https://us.net.aki.sh',
  'https://sg.net.aki.sh',
  'https://*.leak.net.aki.sh',
  // Umami (page counts) and GlitchTip (errors), both on our own servers.
  'https://analytics.aki.sh',
  'https://errors.aki.sh',
];

// Next.js inlines its bootstrap scripts, hence 'unsafe-inline' for scripts;
// everything else is locked to this origin.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://analytics.aki.sh",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src ${CONNECT.join(' ')}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'report-uri https://errors.aki.sh/api/5/security/?glitchtip_key=a2227d2ef7e241b4a510bace349d3e59',
].join('; ');

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [
      {
        // Apple only offers to install a profile served with this type.
        source: '/profiles/:file',
        headers: [{ key: 'Content-Type', value: 'application/x-apple-aspen-config' }],
      },
      {
        // Both files carry their version in the name.
        source: '/map/:file',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: CSP },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
