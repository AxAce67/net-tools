'use client';
import { Select } from 'radix-ui';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';

export default function Picker({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: { value: string; group?: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger
        aria-label={label}
        className="inline-flex h-11 max-w-full shrink-0 items-center justify-between gap-3 rounded-2xl border border-input [&>span:first-child]:truncate bg-background pl-4 pr-3 text-sm font-medium text-foreground hover:bg-accent focus-visible:border-primary data-[state=open]:border-primary"
      >
        <Select.Value />
        <Select.Icon>
          <ChevronDown
            aria-hidden
            className="size-4 text-muted-foreground motion-safe:transition-transform [[data-state=open]_&]:rotate-180"
          />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-[100] max-h-[min(20rem,var(--radix-select-content-available-height))] max-w-[calc(100vw-1.5rem)] min-w-[max(8rem,var(--radix-select-trigger-width))] overflow-hidden rounded-2xl border border-border bg-card p-1 text-foreground shadow-lg"
        >
          <Select.ScrollUpButton className="flex justify-center">
            <ChevronUp className="size-4" />
          </Select.ScrollUpButton>
          <Select.Viewport>
            {items.map((item, index) => (
              <div key={item.value}>
                {item.group && item.group !== items[index - 1]?.group && (
                  <div className="px-3 pb-1 pt-3 text-xs font-semibold text-muted-foreground">{item.group}</div>
                )}
                <Select.Item
                  key={item.value}
                  value={item.value}
                  className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-xl px-3 py-2 text-sm [overflow-wrap:anywhere] outline-none data-[highlighted]:bg-accent data-[state=checked]:bg-secondary data-[state=checked]:text-secondary-foreground"
                >
                  <Select.ItemText>{item.label}</Select.ItemText>
                  <Select.ItemIndicator>
                    <Check aria-hidden className="size-4" />
                  </Select.ItemIndicator>
                </Select.Item>
              </div>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="flex justify-center">
            <ChevronDown className="size-4" />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
