'use client';

import Link from 'next/link';
import { rates, sizes, transferSeconds } from '@/lib/transfer';
import { useKept } from './useKept';
import { useLocale } from '@/i18n/useLocale';
import { Footnote, Hero, Surface } from './ui';

export default function TransferCalculator() {
  const locale = useLocale();
  const ja = locale === 'ja';
  const [amount, setAmount] = useKept('transfer:amount', '1');
  const [unit, setUnit] = useKept<keyof typeof sizes>('transfer:unit', 'GB');
  const [rate, setRate] = useKept('transfer:rate', '100');
  const [speed, setSpeed] = useKept<keyof typeof rates>('transfer:speed', 'Mbps');
  const [last] = useKept<{ down: number | null; up: number | null } | null>('speed:last', null);
  const seconds = transferSeconds(Number(amount), unit, Number(rate), speed);
  const control = 'min-w-0 rounded-xl border border-border bg-background px-3 h-11 text-base tabular-nums';
  function duration(n: number) {
    if (n < 1) return ja ? '1 秒未満' : 'Under 1 second';
    const s = Math.round(n);
    const parts = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
    const labels = ja ? ['日', '時間', '分', '秒'] : ['d', 'h', 'min', 's'];
    return parts
      .map((v, i) => (v ? v.toLocaleString(locale) + ' ' + labels[i] : ''))
      .filter(Boolean)
      .join(' ');
  }
  return (
    <>
      <Surface className="mb-3 py-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-sm" htmlFor="amount">
              {ja ? 'ファイルサイズ' : 'File size'}
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="amount"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                className={control + ' flex-1'}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <select
                aria-label={ja ? '容量の単位' : 'Size unit'}
                className={control}
                value={unit}
                onChange={(e) => setUnit(e.target.value as keyof typeof sizes)}
              >
                {Object.keys(sizes).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="text-sm" htmlFor="rate">
              {ja ? '転送速度' : 'Transfer rate'}
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="rate"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                className={control + ' flex-1'}
                value={rate}
                onChange={(e) => setRate(e.target.value)}
              />
              <select
                aria-label={ja ? '速度の単位' : 'Rate unit'}
                className={control}
                value={speed}
                onChange={(e) => setSpeed(e.target.value as keyof typeof rates)}
              >
                {Object.keys(rates).map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 text-sm">
          {last &&
            (['down', 'up'] as const).map((k) => {
              const value = last[k];
              return value && value > 0 ? (
                <button
                  key={k}
                  className="min-h-10 text-primary"
                  onClick={() => {
                    setRate(String(value));
                    setSpeed('Mbps');
                  }}
                >
                  {ja ? (k === 'down' ? '下り' : '上り') : k === 'down' ? 'Download' : 'Upload'} {value.toFixed(1)} Mbps
                </button>
              ) : null;
            })}
          <Link className="inline-flex min-h-10 items-center" href={`/${locale}/me/speed`}>
            {ja ? '速度を測る' : 'Measure speed'} →
          </Link>
        </div>
      </Surface>
      <div aria-live="polite">
        <Hero note={seconds ? (ja ? '一定の速度で転送した場合の目安' : 'Estimated at a constant rate') : undefined}>
          {seconds ? duration(seconds) : ja ? '容量と速度に正の数を入力してください' : 'Enter positive values for size and speed'}
        </Hero>
      </div>
      <Footnote>
        {ja
          ? '1 GB は 1,000 MB、1 GiB は 1,024 MiB です。通信の混雑や再送で実際の時間は変わります。'
          : '1 GB = 1,000 MB. 1 GiB = 1,024 MiB. Congestion and retransmissions affect actual time.'}
      </Footnote>
    </>
  );
}
