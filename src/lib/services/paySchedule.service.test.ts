import { describe, expect, it, vi } from "vitest";
import type { Caller } from "./authz";
import { ForbiddenError } from "./errors";
import { createPayScheduleService } from "./paySchedule.service";
import type {
  PayScheduleRecord,
  PayScheduleWrite,
  TxRepos,
  UnitOfWork,
} from "./ports";

const ADMIN: Caller = { id: "admin-1", role: "ADMIN" };
const EMPLOYEE: Caller = { id: "emp-1", role: "EMPLOYEE" };

function makeService(existing: PayScheduleRecord | null = null) {
  const stored = { value: existing };
  const scheduleRepo = {
    get: vi.fn(async () => stored.value),
    upsert: vi.fn(async (input: PayScheduleWrite) => {
      const record: PayScheduleRecord =
        input.frequency === "BIWEEKLY"
          ? { frequency: "BIWEEKLY", anchorPayday: input.anchorPayday, dayOfMonth: null }
          : { frequency: "MONTHLY", anchorPayday: null, dayOfMonth: input.dayOfMonth };
      stored.value = record;
      return record;
    }),
  };
  const audit = { append: vi.fn(async () => undefined) };
  const uow: UnitOfWork = {
    run: vi.fn(async (fn: (tx: TxRepos) => Promise<unknown>) =>
      fn({ paySchedule: scheduleRepo, audit } as unknown as TxRepos),
    ) as UnitOfWork["run"],
  };
  const service = createPayScheduleService({ schedule: scheduleRepo, uow });
  return { service, scheduleRepo, audit };
}

describe("payScheduleService", () => {
  it("getSchedule returns the stored record (or null)", async () => {
    const { service } = makeService({ frequency: "MONTHLY", anchorPayday: null, dayOfMonth: 15 });
    expect(await service.getSchedule()).toEqual({
      frequency: "MONTHLY",
      anchorPayday: null,
      dayOfMonth: 15,
    });
  });

  it("rejects a non-admin caller", async () => {
    const { service, scheduleRepo, audit } = makeService();
    await expect(
      service.updateSchedule(EMPLOYEE, { frequency: "MONTHLY", dayOfMonth: 15 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(scheduleRepo.upsert).not.toHaveBeenCalled();
    expect(audit.append).not.toHaveBeenCalled();
  });

  it("upserts and appends an audit row for an admin", async () => {
    const { service, scheduleRepo, audit } = makeService();
    const result = await service.updateSchedule(ADMIN, {
      frequency: "BIWEEKLY",
      anchorPayday: "2026-08-21",
    });
    expect(result).toEqual({
      frequency: "BIWEEKLY",
      anchorPayday: "2026-08-21",
      dayOfMonth: null,
    });
    expect(scheduleRepo.upsert).toHaveBeenCalledWith(
      { frequency: "BIWEEKLY", anchorPayday: "2026-08-21" },
      ADMIN.id,
    );
    expect(audit.append).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: "PaySchedule", action: "UPDATE", actorId: ADMIN.id }),
    );
  });
});
