import { PageHeader } from "@/components/ui/PageHeader";
import { env } from "@/lib/env";
import { userRepo } from "@/lib/repositories/user.repo";
import { payScheduleService } from "@/lib/services";
import { workDateFor } from "@/lib/time";
import { PayScheduleForm } from "./PayScheduleForm";
import { RatesForm } from "./RatesForm";

// Reads live config per request; admins only (gated by the (admin) layout).
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [schedule, users] = await Promise.all([
    payScheduleService.getSchedule(),
    userRepo.listActiveWithRates(),
  ]);
  const today = workDateFor(new Date(), env.APP_TIMEZONE);
  // Rates apply to employees; admins are not payroll subjects.
  const employees = users
    .filter((u) => u.role === "EMPLOYEE")
    .map((u) => ({ id: u.id, name: u.name, rateCents: u.rateCents }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Configure the company pay schedule and employee rates."
      />
      <PayScheduleForm initial={schedule} today={today} />
      <RatesForm employees={employees} />
    </div>
  );
}
