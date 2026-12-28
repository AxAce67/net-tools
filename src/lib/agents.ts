// The three measuring points (lat/lon: the Oracle regions, for the maps).
// `publicUrl` is what browsers use for speed and latency.
export const AGENTS = [
  { region: 'jp', publicUrl: 'https://jp.net.aki.sh', lat: 34.69, lon: 135.5 },
  { region: 'us', publicUrl: 'https://us.net.aki.sh', lat: 33.45, lon: -112.07 },
  { region: 'sg', publicUrl: 'https://sg.net.aki.sh', lat: 1.29, lon: 103.85 },
] as const;

export type Region = (typeof AGENTS)[number]['region'];

export function agentOf(region: Region) {
  return AGENTS.find((a) => a.region === region)!;
}
