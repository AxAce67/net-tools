import {average} from '../../lib/routeMap.ts';
import type { Entry } from './history.ts';

// Older entries and hand-edited storage must remain readable without a schema migration.
export function highlights(item: Entry, ja: boolean, regions?:Record<string,string>) {
  function get(path: string): unknown {
    let v = item.data;
    for (const key of path.split('.')) {
      if (!v || typeof v !== 'object' || !Object.hasOwn(v, key)) return;
      v = (v as Record<string, unknown>)[key];
    }
    return v;
  }
  const list = (path: string) => {
    const a = get(path);
    return Array.isArray(a) ? a : [];
  };
  const parts: string[] = [];
  function add(path: string, label = '', suffix = '') {
    const v = get(path);
    if (typeof v === 'number' && Number.isFinite(v)) parts.push(label + Number(v.toFixed(2)) + suffix);
    if (typeof v === 'string' && v) parts.push(label + v.slice(0, 60));
  }
  switch (item.tool) {
    case 'ping':
    case 'propagation':
    case 'resolvers':
      list('results')
        .slice(0, 4)
        .forEach((_, i) => {
          const root = 'results.' + i + '.';
          const region = get(root + 'region') ?? get(root + 'resolver');
          if (typeof region !== 'string') return;
          const label = (regions && Object.hasOwn(regions,region)?regions[region]:region.slice(0,16))+'  ';
          if (get(root + 'error')) parts.push(label + '—');
          else if (item.tool === 'ping') {
            const ms=average(list(root+'times').filter(Number.isFinite));
            const loss=get(root+'lossPct');
            parts.push(label+(ms===null?'—':ms.toFixed(2)+' ms')+(typeof loss==='number'?' · '+(ja?'損失 ':'loss ')+loss+'%':''));
          } else if (item.tool === 'resolvers') {
            if (get(root + 'median') === null) parts.push(label + '—');
            else add(root + 'median', label, ' ms');
          } else {
            const values=list(root+'values');
            add(root+(values.length?'values.0':'rcode'),label,values.length>1?' (+'+(values.length-1)+')':'');
          }
        });
      return parts.join('\n');
    case 'speed':
      add('down', '↓ ', ' Mbps');
      add('up', '↑ ', ' Mbps');
      add('ping', '', ' ms');
      add('addedDown','↓ +',' ms');
      add('addedUp','↑ +',' ms');
      break;
    case 'clock':
      add('offsetMs', '', ' ms');
      add('errorMs', '±', ' ms');
      break;
    case 'latency':
      for (const key of ['jp', 'us', 'sg']) add(key, key.toUpperCase() + ' ', ' ms');
      break;
    case 'quality':
      add('median', '', ' ms');
      add('jitter', 'Jitter ', ' ms');
      add('loss', '', '%');
      add('interruptions',ja?'応答途絶 ':'Gaps ');
      break;
    case 'conn':
      add('http');
      add('tls');
      add('colo');
      break;
    case 'vpn':
      add('signs', ja ? '該当項目 ' : 'Signals ');
      break;
    case 'dnsleak':
      list('asn')
        .slice(0, 3)
        .forEach((_, i) => add('asn.' + i, 'AS'));
      break;
    case 'webrtc':
      if (get('comparable') === true) add('additionalAddresses', ja ? '追加 IP ' : 'Extra IPs ');
      break;
    case 'port':
      add('result');
      add('ms', '', ' ms');
      break;
    case 'check':
      add('score', '', ' / 100');
      break;
    case 'ssl':
      add('protocol');
      add('chain.0.daysLeft', ja ? '残り ' : '', ja ? ' 日' : ' days left');
      break;
    case 'http':
      add('final.status', 'HTTP ');
      add('totalMs', '', ' ms');
      add('final.server');
      break;
    case 'dns':
      add('status');
      add('records.A.0.data');
      add('records.AAAA.0.data');
      add('ptr.0.data');
      break;
    case 'ipinfo':
      add('addresses.0.ip');
      add('addresses.0.asn.org');
      add('addresses.0.country.code');
      break;
    case 'bgp':
      add('holder');
      add('addresses.0.prefix');
      add('addresses.0.origins.0.asn', 'AS');
      break;
    case 'subdomains':
      add('total', ja ? '名前 ' : 'Names ');
      add('source');
      break;
    case 'whois':
      add('result.name');
      add('result.registrar');
      add('result.source');
      break;
    case 'stack':
      add('server');
      add('protocols.tls');
      add('certificate.issuer');
      break;
    case 'mail':
      add('dkim.state', 'DKIM ');
      add('mx.records.0.host', 'MX ');
      break;
    case 'blacklist': {
      const all = [...list('ip.results'), ...list('domain.results')];
      if (all.length)
        parts.push(
          (ja ? '掲載 ' : 'Listed ') +
            all.filter((r) => r?.status === 'listed').length +
            ' · ' +
            (ja ? '未確認 ' : 'Unavailable ') +
            all.filter((r) => r?.status === 'unavailable').length,
        );
      break;
    }
    case 'ipv6':
      if (Array.isArray(get('web')) && !list('web').length) parts.push(ja ? 'AAAA なし' : 'No AAAA');
      else add('web.0', 'AAAA ');
      break;
    case 'rpki':
      add('prefix');
      add('origins.0.asn', 'AS');
      add('origins.0.rpki');
      break;
    case 'dnssec':
      add('status');
      add('rcode');
      break;
    case 'delegation': {
      const levels = list('steps').slice(1);
      if (levels.length)
        parts.push((ja ? 'NS 一致 ' : 'NS matches ') + levels.filter((s) => s?.agrees === true).length + '/' + levels.length);
      break;
    }
  }
  return parts.join(' · ');
}
