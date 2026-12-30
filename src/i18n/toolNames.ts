import type { Dictionary } from './dictionaries';
import type { ToolNames } from '@/components/Frame';

export function toolNames({ nav, mailheader }: Dictionary): ToolNames {
  const { subnet, transfer, certificate, dnssec, rpki } = nav;
  return { mailheader: mailheader.title, subnet, transfer, certificate, dnssec, rpki };
}
