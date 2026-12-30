export default function SettingSwitch({
  label,
  checked,
  onChange,
  hint,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="flex min-h-12 w-full items-center justify-between gap-4 py-2 text-left disabled:opacity-60"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
    >
      <span className="text-sm font-medium">
        {label}
        {hint && <span className="mt-0.5 block text-[13px] font-normal text-muted-foreground">{hint}</span>}
      </span>
      <span
        aria-hidden
        className={
          'flex h-7 w-12 shrink-0 items-center rounded-full border-2 ' +
          (checked ? 'border-primary bg-primary' : 'border-muted-foreground bg-muted')
        }
      >
        <span
          className={
            'rounded-full transition-transform motion-reduce:transition-none ' +
            (checked ? 'size-5 translate-x-[22px] bg-primary-foreground' : 'size-4 translate-x-1 bg-muted-foreground')
          }
        />
      </span>
    </button>
  );
}
