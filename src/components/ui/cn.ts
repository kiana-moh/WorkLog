type ClassValue = string | number | false | null | undefined;

/** Joins truthy class names. Small local helper — no runtime dependency. */
export function cn(...values: ClassValue[]): string {
  return values.filter(Boolean).join(" ");
}
