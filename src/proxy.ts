import { NextResponse, type NextRequest } from 'next/server';
import { isTool } from '@/components/lookup/tools';
import { LOCALES, pickLocale } from '@/i18n/locales';
import { parseCall } from '@/lib/cli/commands';

// - ipv4./ipv6. hosts only answer "what is my address" (used by the page to
//   test each address family), whatever the path.
// - `curl net.aki.sh` gets the plain address instead of the HTML page.
// - `curl net.aki.sh/dns/github.com` gets that tool's answer as text; a browser
//   that opens the same address goes to the tool's page.
// - Pages without a locale prefix redirect to /ja or /en.

const CLI = /^(curl|wget|httpie|xh|powershell|fetch|aria2|libcurl|go-http-client|python-requests)/i;

// The route handler sees the original URL's query, so the plain-text wish
// travels as a request header instead.
function asText(request: NextRequest, rewrite: URL) {
  const headers = new Headers(request.headers);
  headers.set('x-ip-format', 'text');
  return NextResponse.rewrite(rewrite, { request: { headers } });
}

export function proxy(request: NextRequest) {
  const url = request.nextUrl;
  const host = (request.headers.get('host') ?? '').toLowerCase();

  if (url.pathname.startsWith('/api/')) return NextResponse.next();

  if (host.startsWith('ipv4.') || host.startsWith('ipv6.')) {
    const rewrite = url.clone();
    rewrite.pathname = '/api/ip';
    return url.pathname === '/' && CLI.test(request.headers.get('user-agent') ?? '') ? asText(request, rewrite) : NextResponse.rewrite(rewrite);
  }

  if (url.pathname === '/' && CLI.test(request.headers.get('user-agent') ?? '')) {
    const rewrite = url.clone();
    rewrite.pathname = '/api/ip';
    return asText(request, rewrite);
  }

  const call = parseCall(url.pathname);
  if (call && CLI.test(request.headers.get('user-agent') ?? '')) {
    const headers = new Headers(request.headers);
    headers.set('x-cli-path', url.pathname);
    headers.set('x-cli-locale', pickLocale(request.headers.get('accept-language')));
    const rewrite = url.clone();
    rewrite.pathname = '/api/cli';
    return NextResponse.rewrite(rewrite, { request: { headers } });
  }
  if (call?.target && isTool(call.command)) {
    const redirect = url.clone();
    redirect.pathname = `/${call.locale ?? pickLocale(request.headers.get('accept-language'))}/lookup/${call.command}`;
    redirect.searchParams.set('q', call.target);
    return NextResponse.redirect(redirect);
  }

  const first = url.pathname.split('/')[1];
  if (!LOCALES.includes(first as never)) {
    const redirect = url.clone();
    redirect.pathname = `/${pickLocale(request.headers.get('accept-language'))}${url.pathname === '/' ? '' : url.pathname}`;
    return NextResponse.redirect(redirect);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next's own files, so the ipv4./ipv6. hosts answer on any path.
  matcher: ['/((?!_next/|net-tools[.]mjs|browser-check[.]mjs|sw[.]js|manifest[.]webmanifest|app-[0-9]+[.]png|map/|profiles/|oui[.]json|favicon.ico|icon.svg|robots.txt|sitemap.xml).*)'],
};
