import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/*
 * A small controlled segmented control, composed from tokens (squared, flat,
 * 1px divider). Selected segment uses the raised/active surface; a provided
 * `iconActive` renders the filled icon variant when selected.
 */
export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  iconActive?: ReactNode;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: SegmentedOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex overflow-hidden rounded border border-default"
    >
      {options.map((opt, i) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex h-control items-center gap-2 px-3 text-body",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              i > 0 && "border-l border-default",
              selected
                ? "bg-surface-active text-primary"
                : "bg-surface text-secondary hover:bg-surface-raised",
            )}
          >
            {selected && opt.iconActive ? opt.iconActive : opt.icon}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
