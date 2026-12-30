import { NextRequest, NextResponse } from 'next/server';
import { CACHE_HEADER, TIMING_HEADER, type DiagnosticData } from '@/lib/diagnostics';
import { getDictionary } from '@/i18n/dictionaries';
import { isLocale } from '@/i18n/locales';
import { parseCall, type Command } from '@/lib/cli/commands';
import { print, type Page } from '@/lib/cli/print';
import * as views from '@/lib/cli/views';
import type { IpInfoData } from '@/lib/server/lookup';
import { pingFromAll } from '@/lib/server/measure';
import { TOOLS } from '@/components/lookup/tools';
import { GET as bgp } from '../bgp/route';
import { GET as blacklist } from '../blacklist/route';
import { GET as check } from '../check/route';
import { GET as dns } from '../dns/route';
import { GET as http } from '../http/route';
import { GET as ipinfo } from '../ipinfo/route';
import { GET as ipv6 } from '../ipv6/route';
import { GET as mail } from '../mail/route';
import { GET as measure } from '../measure/route';
import { GET as port } from '../portcheck/route';
import { GET as propagation } from '../propagation/route';
import { GET as smtp } from '../smtp/route';
import { GET as ssl } from '../ssl/route';
import { GET as stack } from '../stack/route';
import { GET as subdomains } from '../subdomains/route';
import { GET as whois } from '../whois/route';
import { GET as world } from '../world/route';

// `curl net.aki.sh/dns/github.com`: the answer of a tool as text. src/proxy.ts
// sends command-line clients here. The tool's own JSON route does the work, with
// its limits and its cache; this only words the result.

export const dynamic = 'force-dynamic';

type Get = (request: NextRequest) => Promise<NextResponse>;
const ROUTES: Record<Exclude<Command, 'subnet' | 'help'>, Get> = { check, stack, ipinfo, ping: measure, route: measure, dns, propagation, whois, ssl, http, mail, smtp, ipv6, subdomains, bgp, blacklist, world, port };

type Payload = DiagnosticData & { port: Parameters<typeof views.port>[0] };
type Context = Parameters<typeof views.check>[1];
const renderers: { [K in keyof Payload]: (data: Payload[K], context: Context) => Page } = views;

function render<K extends keyof Payload>(command: K, data: Payload[K], context: Context) {
  return renderers[command](data, context);
}

/** Where the same answer is on the site, for the commands that are not a tool of their own. */
const PAGES: Partial<Record<Command, string>> = { route: 'ping', world: 'ping', smtp: 'mail' };

const JUDGE_MS = 4_000;

export async function GET(request: NextRequest) {
  const call = parseCall(request.headers.get('x-cli-path') ?? '/help') ?? { command: 'help' as const, target: '', locale: null };
  const wish = request.headers.get('x-cli-locale') ?? '';
  const locale = call.locale ?? (isLocale(wish) ? wish : 'en');
  const params = request.nextUrl.searchParams;
  const { command } = call;
  const target = call.target || params.get('q') || '';
  const t = getDictionary(locale);
  const context = { t, locale };

  const answer = (page: Page, status = 200) => {
    const about = command === 'world' && params.has('type') ? 'propagation' : (PAGES[command] ?? command);
    // With what the visitor chose, so the page shows this same answer.
    const kept = ['type', 'family', 'selector'].flatMap((name) => (params.get(name) ? [[name, params.get(name)!]] : []));
    const query = target && `?${new URLSearchParams([['q', target], ...kept])}`;
    const path = command === 'help' ? '/lookup' : command === 'port' ? '/me/port' : command === 'subnet' ? `/subnet${query}` : `/lookup/${about}${query}`;
    const name = command === 'help' ? '' : (t.lookup.tools as Record<string, { name: string }>)[about]?.name ?? (command === 'port' ? t.me.port.name : t.subnet.title);
    const text = print(page, { colour: !params.has('plain'), title: ['net.aki.sh', name, target].filter(Boolean).join(' › '), link: `https://net.aki.sh/${locale}${path}` });
    return new NextResponse(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
  };
  const failed = (error: string, status: number) => answer({ tone: error === 'ct_unavailable' || error === 'smtp_unavailable' || error === 'world_busy' ? 'neutral' : 'bad', headline: t.lookup.errors[error] ?? t.me.port.errors[error] ?? t.lookup.errors.lookup_failed, blocks: [] }, status);

  if (command === 'help') return answer(views.help(context, TOOLS));
  if (!target) return answer({ tone: 'warn', headline: t.lookup.cli.missing, note: `curl net.aki.sh/${call.locale ? `${call.locale}/` : ''}${command}/${command === 'port' ? '443' : command === 'subnet' ? '10.0.0.0/22' : 'github.com'}`, blocks: [] }, 400);
  if (command === 'subnet') {
    const page = views.subnet(target, context);
    return page ? answer(page) : answer({ tone: 'bad', headline: t.subnet.invalid, blocks: [] }, 400);
  }

  const url = new URL('/api', request.nextUrl.origin);
  params.forEach((value, name) => url.searchParams.set(name, value));
  url.searchParams.set(command === 'port' ? 'port' : 'q', target);
  if (command === 'ping' || command === 'route') url.searchParams.set('kind', command);
  if (command === 'world') url.searchParams.set('kind', params.has('type') ? 'dns' : 'ping');
  const response = await ROUTES[command](new NextRequest(url, { headers: request.headers }));
  const data = await response.json();
  if (response.ok && command === 'ipinfo') data.pings = await answeredBy((data as IpInfoData).addresses[0]);
  const output = response.ok ? answer(render(command, data, context)) : failed(data.error, response.status);
  for (const name of [CACHE_HEADER, TIMING_HEADER]) {
    const value = response.headers.get(name);
    if (value) output.headers.set(name, value);
  }
  return output;
}

/** Pings that tell whether an address is served from many places; without them the database's place stands. */
async function answeredBy(info: IpInfoData['addresses'][number] | undefined) {
  if (!info?.location) return undefined;
  const late = new Promise<undefined>((resolve) => setTimeout(resolve, JUDGE_MS));
  return Promise.race([pingFromAll(info.ip, null).then((data) => data.results, () => undefined), late]);
}
