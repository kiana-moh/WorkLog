import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { getCurrentUser } from "@/lib/auth/guard";
import { timesheetService } from "@/lib/services";
import { SessionPanel } from "./SessionPanel";
import { TaskPanel } from "./TaskPanel";
import { TodayLog } from "./TodayLog";
import { Totals } from "./Totals";

/*
 * Employee "Today" surface. Server component: reads the session and fetches the
 * current state (open session, running interval, today's completed intervals)
 * server-side via the timesheet service, so the screen paints complete with no
 * client fetch or loading flash. The interactive panels are client components.
 */
export default async function TodayPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/signin");
  }

  const state = await timesheetService.getTodayState(user.id, new Date());

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Today" description={`Times are shown in ${state.timeZone}.`} />

      <div className="grid gap-4 lg:grid-cols-2">
        <SessionPanel
          session={state.session}
          serverNowIso={state.serverNowIso}
          hasRunningTask={state.running !== null}
        />
        <TaskPanel
          clockedIn={state.session !== null}
          running={state.running}
          serverNowIso={state.serverNowIso}
        />
      </div>

      <Totals
        loggedTodayMinutes={state.loggedTodayMinutes}
        loggedWeekMinutes={state.loggedWeekMinutes}
      />

      <TodayLog log={state.log} />
    </div>
  );
}
