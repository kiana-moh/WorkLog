import { cn } from "./cn";

/*
 * Skeleton — a loading placeholder. Animates between two background VALUES
 * (surface-raised ↔ surface-active) rather than opacity, so it stays flat and
 * non-translucent per the design constraints.
 */
export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cn("animate-skeleton rounded bg-surface-raised", className)}
    />
  );
}
