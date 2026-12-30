'use client';

import { Star } from 'lucide-react';
import { useMemo, useSyncExternalStore } from 'react';
import { useLocale } from '@/i18n/useLocale';
import { favorites } from './finder';

const key = 'net-tools.favorites.v1';
function subscribe(update: () => void) {
  window.addEventListener('storage', update);
  window.addEventListener(key, update);
  return () => {
    window.removeEventListener('storage', update);
    window.removeEventListener(key, update);
  };
}
function read() {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function useFavorites() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => favorites(raw), [raw]);
}

export function Favorite({ id, name }: { id: string; name: string }) {
  const ja = useLocale() === 'ja';
  const on = useFavorites().includes(id);
  const label = ja
    ? name + (on ? 'をお気に入りから外す' : 'をお気に入りに追加')
    : on
      ? 'Remove ' + name + ' from favorites'
      : 'Add ' + name + ' to favorites';
  function toggle() {
    try {
      const items = favorites(localStorage.getItem(key));
      const next = items.includes(id) ? items.filter((item) => item !== id) : [...items, id];
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(key));
    } catch {
      window.alert(
        ja ? 'お気に入りを保存できません。ブラウザの設定をご確認ください。' : 'Cannot save favorites. Check browser storage settings.',
      );
    }
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      onClick={toggle}
      className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-primary aria-pressed:text-primary"
    >
      <Star aria-hidden className="size-[18px]" fill={on ? 'currentColor' : 'none'} />
    </button>
  );
}
