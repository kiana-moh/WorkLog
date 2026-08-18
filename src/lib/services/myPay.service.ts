import { resolvePayPeriod, type ResolvedPeriod } from "@/lib/payPeriodResolve";
import { workDateFor } from "@/lib/time";
import type { UserPeriodPay } from "./pay.service";
import type { PayScheduleRecord } from "./ports";

/**
 * The employee's own pay view. This is the ONLY sanctioned bridge from the
 * admin-only pay service to an employee surface, and it is safe by construction:
 * it computes pay for a userId the CALLER PASSES IN — the route always passes
 * the session user's own id (never a client-supplied one), so an employee can
 * never read another person's pay. It reuses computeUserPeriodPayForUser (rate
 * resolution + full breakdown) unchanged; no pay math lives here.
 */
export interface MyPayServiceDeps {
  pay: {
    computeUserPeriodPayForUser(
      userId: string,
      periodStart: string,
      periodEnd: string,
    ): Promise<UserPeriodPay>;
  };
  schedule: { getSchedule(): Promise<PayScheduleRecord | null> };
  getTimeZone: () => string;
}

export interface MyPeriodPay {
  period: ResolvedPeriod;
  pay: UserPeriodPay;
  /** The upcoming payday for the shown period; null with no schedule/custom range. */
  nextPayday: string | null;
}

export function createMyPayService({ pay, schedule, getTimeZone }: MyPayServiceDeps) {
  return {
    /**
     * Pay for `userId` over the resolved pay period (default: the current one).
     * `override` accepts an explicit ?start&end to view another period.
     */
    async getMyCurrentPeriodPay(
      userId: string,
      override: { start?: string; end?: string } = {},
      now: Date = new Date(),
    ): Promise<MyPeriodPay> {
      const today = workDateFor(now, getTimeZone());
      const record = await schedule.getSchedule();
      const period = resolvePayPeriod(override, today, record);
      const computed = await pay.computeUserPeriodPayForUser(userId, period.start, period.reportEnd);
      return { period, pay: computed, nextPayday: period.payday };
    },
  };
}

export type MyPayService = ReturnType<typeof createMyPayService>;
