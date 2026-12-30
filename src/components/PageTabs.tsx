'use client';

export default function PageTabs({
  label,
  items,
  value,
  onChange,
  className = '',
}: {
  label: string;
  items: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={`page-tabs ${className}`} role="group" aria-label={label}>
      {items.map(({ id, name }, index) => (
        <button
          type="button"
          key={id}
          aria-pressed={value === id}
          onClick={() => {
            if (value !== id) onChange(id);
          }}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const count = items.length;
            const next = {
              ArrowLeft: (index + count - 1) % count,
              ArrowRight: (index + 1) % count,
              Home: 0,
              End: count - 1,
            }[event.key];
            if (typeof next !== 'number') return;
            event.preventDefault();
            const target = event.currentTarget.parentElement?.children[next];
            if (target instanceof HTMLButtonElement) {
              target.focus();
              target.click();
            }
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
