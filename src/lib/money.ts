/**
 * Money primitives. All monetary values in Worklog are integer cents;
 * floating-point numbers are never used to represent or compute money.
 *
 * Input guards throw rather than coerce: a non-integer or negative value
 * reaching these functions is a programmer bug upstream, not user input.
 */

function assertInteger(value: number, name: string, fn: string): void {
  if (!Number.isInteger(value)) {
    throw new Error(`${fn}: ${name} must be an integer (got ${value})`);
  }
}

function assertNonNegativeInteger(value: number, name: string, fn: string): void {
  assertInteger(value, name, fn);
  if (value < 0) {
    throw new Error(`${fn}: ${name} must not be negative (got ${value})`);
  }
}

/**
 * Formats integer cents as a dollar string: 12345 → "$123.45", 5 → "$0.05",
 * -12345 → "-$123.45".
 */
export function centsToDollars(cents: number): string {
  assertInteger(cents, "cents", "centsToDollars");
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  return `${sign}$${dollars}.${String(remainder).padStart(2, "0")}`;
}

/**
 * Pay in integer cents for `minutes` whole minutes worked at
 * `rateCentsPerHour`, rounded to the nearest cent with round-half-up.
 *
 * Computed entirely in integer arithmetic (cents = minutes·rate/60) so the
 * result is exact — no float rounding error can creep in.
 */
export function computePayCents(minutes: number, rateCentsPerHour: number): number {
  assertNonNegativeInteger(minutes, "minutes", "computePayCents");
  assertNonNegativeInteger(rateCentsPerHour, "rateCentsPerHour", "computePayCents");

  const numerator = minutes * rateCentsPerHour;
  const quotient = Math.floor(numerator / 60);
  const remainder = numerator % 60;
  // Round half up: a fractional part of exactly .5 cents (remainder 30/60)
  // rounds to the next whole cent.
  return remainder * 2 >= 60 ? quotient + 1 : quotient;
}
