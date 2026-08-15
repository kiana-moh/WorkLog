"use client";
// Client: work-location choice, clock in / clock out mutations, and the live
// session timer. The server is authoritative; on success the panel refreshes.
import type { ReactNode } from "react";
import { useState } from "react";
import {
  ArrowExit20Regular,
  Building20Filled,
  Building20Regular,
  Clock20Regular,
  Home20Filled,
  Home20Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { TodayState } from "@/lib/services/timesheet.service";
import { postJson } from "./api";
import { LiveDuration } from "./LiveDuration";
import { Segmented } from "./Segmented";
import { useSubmit } from "./useSubmit";

const LOCATION_LABEL = { HOME: "Home", OFFICE: "Office" } as const;

export function SessionPanel({
  session,
  serverNowIso,
  hasRunningTask,
}: {
  session: TodayState["session"];
  serverNowIso: string;
  hasRunningTask: boolean;
}) {
  const { busy, submit } = useSubmit();
  const [location, setLocation] = useState<"HOME" | "OFFICE" | null>(null);

  return (
    <Card title="Session">
      <div className="flex min-h-[140px] flex-col justify-between gap-4">
        {session ? (
          <>
            <div className="flex flex-wrap gap-x-8 gap-y-3">
              <Field label="Elapsed">
                <span className="text-heading font-semibold text-primary">
                  <LiveDuration startIso={session.clockInIso} serverNowIso={serverNowIso} />
                </span>
              </Field>
              <Field label="Started">
                <span className="text-body tabular-nums text-primary">{session.startedLabel}</span>
              </Field>
              <Field label="Location">
                <span className="inline-flex items-center gap-1.5 text-body text-primary">
                  {session.location === "HOME" ? (
                    <Home20Regular aria-hidden />
                  ) : (
                    <Building20Regular aria-hidden />
                  )}
                  {LOCATION_LABEL[session.location]}
                </span>
              </Field>
            </div>
            <div>
              <Button
                variant="secondary"
                icon={<ArrowExit20Regular />}
                loading={busy}
                onClick={() => submit(() => postJson("/api/sessions/clock-out"))}
              >
                Clock out
              </Button>
              <p className="mt-2 text-caption text-tertiary">
                {hasRunningTask
                  ? "Clocking out also finishes the running task."
                  : "Clocking out ends the current session."}
              </p>
            </div>
          </>
        ) : (
          <>
            <p className="text-body text-secondary">
              Clocked out. Work cannot be logged until you clock in.
            </p>
            <div>
              <Segmented
                ariaLabel="Work location"
                value={location}
                onChange={setLocation}
                options={[
                  {
                    value: "HOME",
                    label: "Home",
                    icon: <Home20Regular aria-hidden />,
                    iconActive: <Home20Filled aria-hidden />,
                  },
                  {
                    value: "OFFICE",
                    label: "Office",
                    icon: <Building20Regular aria-hidden />,
                    iconActive: <Building20Filled aria-hidden />,
                  },
                ]}
              />
              <p className="mt-2 text-caption text-tertiary">
                Select a work location to enable clock in.
              </p>
            </div>
            <div>
              <Button
                icon={<Clock20Regular />}
                disabled={!location}
                loading={busy}
                onClick={() =>
                  location && submit(() => postJson("/api/sessions/clock-in", { location }))
                }
              >
                Clock in
              </Button>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-caption text-tertiary">{label}</div>
      <div className="mt-0.5">{children}</div>
    </div>
  );
}
