'use client';

import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react';
import { Search } from 'lucide-react';
import { Button } from './shadcn/button';
import { ClearButton } from './ui';

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder: string;
  submit: ReactNode;
  /** Name of the × button; without it there is none. */
  clear?: string;
  busy?: boolean;
  /** The magnifier; off for small forms that do not look something up. */
  icon?: boolean;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  autoFocus?: boolean;
};

/** One text box with its button inside, as a pill. */
export default function SearchBox({ id, value, onChange, onSubmit, placeholder, submit, clear, busy = false, icon = true, inputMode, autoFocus }: Props) {
  return (
    <form
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex h-14 items-center rounded-full border border-input bg-card pl-5 pr-1.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary"
    >
      {icon && <Search aria-hidden className="mr-3 size-5 shrink-0 text-muted-foreground" />}
      <div className="relative min-w-0 flex-1">
        <input
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          enterKeyHint="search"
          inputMode={inputMode}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          autoFocus={autoFocus}
          className={`h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground ${clear ? 'pr-10' : ''}`}
        />
        {clear && <ClearButton show={value.length > 0} onClear={() => onChange('')} label={clear} targetId={id} />}
      </div>
      <Button type="submit" disabled={busy} className="h-11 rounded-full px-5 sm:px-7">
        {submit}
      </Button>
    </form>
  );
}
