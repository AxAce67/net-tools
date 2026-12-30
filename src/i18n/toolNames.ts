import type { Dictionary } from './dictionaries';
import type { ToolNames } from '@/components/Frame';

export function toolNames({ nav, mailheader, utilities }: Dictionary): ToolNames {
  const { subnet, transfer, certificate, dnssec, rpki } = nav;
  return {
    expiry: utilities.expiry.name,
    aggregate: utilities.aggregate.name,
    range: utilities.range.name,
    overlap: utilities.overlap.name,
    ipv6format: utilities.ipv6format.name,
    mac: utilities.mac.name,
    idn: utilities.idn.name,
    url: utilities.url.name,
    har: utilities.har.name,
    resolvers: utilities.resolvers.name,
    delegation: utilities.delegation.name,
    mailheader: mailheader.title,
    subnet,
    transfer,
    certificate,
    dnssec,
    rpki,
  };
}
