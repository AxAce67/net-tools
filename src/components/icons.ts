import { Clock, Activity, ArrowRightLeft, Ban, Calculator, Cable, DoorOpen, Droplets, EyeOff, Gauge, Globe, GlobeX, IdCard, Inbox, Layers, ListTree, Lock, Mail, MailSearch, MapPin, Network, RefreshCw, Truck, UserSearch, MailWarning, ShieldCheck, Timer, Video, Waypoints, type LucideIcon } from 'lucide-react';
import type { Guide } from './lookup/guides';
import type { Tool, ExtraTool } from './lookup/tools';
import type { ME_TESTS } from './me/tests';

/** One icon per tool and per test of the visitor's connection. */
export const TOOL_ICONS: Record<Tool | ExtraTool, LucideIcon> = {
  aggregate: Layers,
  range: ArrowRightLeft,
  overlap: ListTree,
  ipv6format: Network,
  mac: Cable,
  idn: Globe,
  url: Waypoints,
  har: Activity,
  resolvers: Timer,
  delegation: ListTree,
  check: ShieldCheck,
  stack: Layers,
  ipinfo: MapPin,
  ping: Activity,
  dns: Globe,
  propagation: RefreshCw,
  whois: IdCard,
  ssl: Lock,
  http: ArrowRightLeft,
  mail: Mail,
  ipv6: Network,
  subdomains: ListTree,
  bgp: Waypoints,
  blacklist: Ban,
  mailheader: MailSearch,
  subnet: Calculator,
  transfer: Timer,
  certificate: IdCard,
  expiry: Clock,
  dnssec: ShieldCheck,
  rpki: Waypoints,
};

export const GUIDE_ICONS: Record<Guide, LucideIcon> = { site: GlobeX, receive: Inbox, junk: MailWarning, moved: Truck, owner: UserSearch };

export const TEST_ICONS: Record<(typeof ME_TESTS)[number], LucideIcon> = {
  speed: Gauge,
  quality: Activity,
  latency: Timer,
  clock: Clock,
  conn: Cable,
  vpn: EyeOff,
  dnsleak: Droplets,
  webrtc: Video,
  port: DoorOpen,
};
