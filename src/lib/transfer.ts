export const sizes = { MB: 1e6, GB: 1e9, TB: 1e12, MiB: 2 ** 20, GiB: 2 ** 30, TiB: 2 ** 40 };
export const rates = { Mbps: 1e6, Gbps: 1e9, 'MB/s': 8e6, 'MiB/s': 8 * 2 ** 20 };
export function transferSeconds(size: number, unit: keyof typeof sizes, rate: number, speed: keyof typeof rates) {
  const seconds = (size * sizes[unit] * 8) / (rate * rates[speed]);
  return size > 0 && rate > 0 && Number.isFinite(seconds) && seconds > 0 && seconds < Number.MAX_SAFE_INTEGER ? seconds : null;
}
