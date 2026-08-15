"use client";
// Client: interaction only. The grid geometry (positions, labels) is computed
// server-side; this component renders it and handles selection. Editing is
// CLICK-based: click a task block to correct its start/finish, click a session
// band to correct its clock-in/out. The payroll rules (overlap, session bounds,
// containment) live in the service; this layer sends the new times and
// reconciles to the server's response.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import {
  BranchCompare16Regular,
  Dismiss20Regular,
  Open16Regular,
  TextField16Regular,
  Warning12Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { StatusIndicator } from "@/components/ui/StatusIndicator";
import { useToast } from "@/components/ui/Toast";
import { timeToOffsetPx, VISIBLE_START_HOUR } from "@/lib/calendar/geometry";
import { patchIntervalTimes, patchSessionTimes } from "./api";
import { formatMinutes } from "./format";
import type { BlockVM, ColumnVM, SessionVM, WeekVM } from "./types";

const AXIS_WIDTH = 56;
const BODY_HEIGHT = 600;

const INPUT =
  "h-control rounded border border-default bg-surface-raised px-2 text-body tabular-nums text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

type Selection =
  | { kind: "block"; block: BlockVM }
  | { kind: "session"; sessionId: string; clockInIso: string; clockOutIso: string | null }
  | null;

function selectSession(s: {
  id?: string;
  sessionId?: string;
  clockInIso: string;
  clockOutIso: string | null;
}): Selection {
  return {
    kind: "session",
    sessionId: s.sessionId ?? s.id ?? "",
    clockInIso: s.clockInIso,
    clockOutIso: s.clockOutIso,
  };
}

// --- client time helpers (APP_TIMEZONE-correct via date-fns-tz) ---
const toTimeInput = (iso: string, tz: string) => formatInTimeZone(new Date(iso), tz, "HH:mm");
const toDatePart = (iso: string, tz: string) => formatInTimeZone(new Date(iso), tz, "yyyy-MM-dd");
const combine = (datePart: string, hhmm: string, tz: string) =>
  fromZonedTime(`${datePart}T${hhmm}:00`, tz).toISOString();

export function WeekGrid({ vm }: { vm: WeekVM }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Selection>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const defaultTop = VISIBLE_START_HOUR * vm.pxPerHour;
    el.scrollTop =
      vm.earliestTopPx !== null
        ? Math.max(0, Math.min(defaultTop, vm.earliestTopPx - 16))
        : defaultTop;
  }, [vm.earliestTopPx, vm.pxPerHour]);

  const hours = Array.from({ length: vm.gridHours + 1 }, (_, h) => h);
  const bodyHeight = vm.gridHours * vm.pxPerHour;

  return (
    <div className="overflow-hidden rounded-card border border-subtle bg-surface">
      <div className="flex border-b border-default">
        <div className="shrink-0" style={{ width: AXIS_WIDTH }} />
        <div className="grid flex-1 grid-cols-7">
          {vm.columns.map((col) => (
            <ColumnHeader
              key={col.dayIndex}
              col={col}
              onEditSession={(s) => setSelected(selectSession(s))}
            />
          ))}
        </div>
      </div>

      <div ref={scrollRef} className="overflow-y-auto" style={{ height: BODY_HEIGHT }}>
        <div className="flex" style={{ height: bodyHeight }}>
          <div className="relative shrink-0 border-r border-subtle" style={{ width: AXIS_WIDTH }}>
            {hours.map((h) => (
              <div
                key={h}
                className="absolute right-2 -translate-y-1/2 text-caption tabular-nums text-tertiary"
                style={{ top: h * vm.pxPerHour }}
              >
                {String(h % 24).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          <div className="grid flex-1 grid-cols-7">
            {vm.columns.map((col) => (
              <div
                key={col.dayIndex}
                className={cn(
                  "relative border-l border-subtle first:border-l-0",
                  col.isToday && "bg-surface-raised/30",
                )}
              >
                {hours.map((h) => (
                  <div
                    key={h}
                    aria-hidden
                    className="absolute inset-x-0 border-t border-subtle"
                    style={{ top: h * vm.pxPerHour }}
                  />
                ))}

                {vm.bands
                  .filter((b) => b.dayIndex === col.dayIndex)
                  .map((b, i) =>
                    b.editable ? (
                      <button
                        key={i}
                        type="button"
                        title="Edit clock-in / clock-out"
                        aria-label={`Edit clock-in and clock-out for the ${col.dayName} session`}
                        onClick={() => setSelected(selectSession(b))}
                        className="absolute inset-x-1 border-x border-subtle bg-surface-raised hover:bg-surface-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
                        style={{ top: b.topPx, height: b.heightPx }}
                      />
                    ) : (
                      <div
                        key={i}
                        aria-hidden
                        className="absolute inset-x-1 border-x border-subtle bg-surface-raised"
                        style={{ top: b.topPx, height: b.heightPx }}
                      />
                    ),
                  )}

                {vm.blocks
                  .filter((bl) => bl.dayIndex === col.dayIndex)
                  .map((bl) => (
                    <TaskBlock
                      key={bl.key}
                      block={bl}
                      onSelect={() => setSelected({ kind: "block", block: bl })}
                    />
                  ))}

                {col.isToday && vm.nowTopPx !== null && (
                  <NowLine
                    initialTopPx={vm.nowTopPx}
                    dayStartIso={col.dayStartIso}
                    pxPerHour={vm.pxPerHour}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <EditDialog selection={selected} timeZone={vm.timeZone} onClose={() => setSelected(null)} />
    </div>
  );
}

function ColumnHeader({
  col,
  onEditSession,
}: {
  col: ColumnVM;
  onEditSession: (s: SessionVM) => void;
}) {
  return (
    <div className="flex min-h-[88px] flex-col gap-0.5 border-l border-subtle px-2 py-2 first:border-l-0">
      <div className="flex items-baseline gap-1.5">
        <span className="text-body font-semibold text-primary">{col.dayName}</span>
        <span className="text-caption text-tertiary">{col.dateLabel}</span>
      </div>
      <div className="text-caption tabular-nums text-secondary">
        {formatMinutes(col.clockedMinutes)}
      </div>

      {/* Clock-in/out per session. Closed ones are buttons that open the editor;
          an open (in-progress) session is shown but not editable. */}
      {col.sessions.map((s) =>
        s.editable ? (
          <button
            key={s.id}
            type="button"
            onClick={() => onEditSession(s)}
            title="Edit clock-in / clock-out"
            className="w-fit rounded text-caption tabular-nums text-secondary underline decoration-dotted underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {s.inLabel}–{s.outLabel}
          </button>
        ) : (
          <span key={s.id} className="text-caption tabular-nums text-tertiary">
            {s.inLabel}–now
          </span>
        ),
      )}

      {col.over8h && (
        <div className="text-caption">
          <StatusIndicator status="warning" label="Over 8 hours — requires approval" />
        </div>
      )}
    </div>
  );
}

function TaskBlock({ block, onSelect }: { block: BlockVM; onSelect: () => void }) {
  const compact = block.heightPx < 34;
  const isGithub = block.task.kind === "GITHUB_ISSUE";
  const Icon = isGithub ? BranchCompare16Regular : TextField16Regular;
  const label = isGithub
    ? `#${block.task.issueNumber} ${block.task.issueTitle ?? ""}`.trim()
    : (block.task.description ?? "Free-text task");

  return (
    <div className="group absolute inset-x-1" style={{ top: block.topPx, height: block.heightPx }}>
      <button
        type="button"
        onClick={onSelect}
        aria-label={`${label}, ${block.startLabel} to ${block.finishLabel}, ${formatMinutes(block.durationMinutes)}${block.endedAtIsManual ? ", finish time edited" : ""}${block.editable ? ". Click to edit the start and finish times." : ""}`}
        className={cn(
          "absolute inset-0 overflow-hidden rounded border px-1.5 py-0.5 text-left",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          block.running
            ? "border-accent bg-surface-active"
            : "border-default bg-surface-active hover:bg-surface-raised",
        )}
      >
        <span className="flex items-center gap-1 text-caption text-primary">
          <Icon aria-hidden className="shrink-0 text-tertiary" />
          <span className="truncate">{label}</span>
          {block.endedAtIsManual && (
            <Warning12Regular aria-hidden className="ml-auto shrink-0 text-status-warning" />
          )}
        </span>
        {!compact && (
          <span className="block text-caption tabular-nums text-tertiary">
            {block.running ? "In progress" : formatMinutes(block.durationMinutes)}
          </span>
        )}
      </button>
    </div>
  );
}

function NowLine({
  initialTopPx,
  dayStartIso,
  pxPerHour,
}: {
  initialTopPx: number;
  dayStartIso: string;
  pxPerHour: number;
}) {
  const [top, setTop] = useState(initialTopPx);
  useEffect(() => {
    const dayStart = new Date(dayStartIso);
    const update = () => setTop(timeToOffsetPx(new Date(), dayStart, pxPerHour));
    update();
    const id = setInterval(update, 30_000);
    return () => clearInterval(id);
  }, [dayStartIso, pxPerHour]);

  return (
    <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-accent" style={{ top }} aria-hidden>
      <span className="absolute -left-1 -top-1 h-2 w-2 rounded-sm bg-accent" />
    </div>
  );
}

function EditDialog({
  selection,
  timeZone,
  onClose,
}: {
  selection: Selection;
  timeZone: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (selection && !d.open) d.showModal();
    if (!selection && d.open) d.close();
  }, [selection]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={onClose}
      aria-label={selection?.kind === "session" ? "Edit session times" : "Work interval"}
      className="w-[min(92vw,440px)] rounded-card border border-default bg-surface p-0 text-secondary shadow-flyout"
    >
      {selection?.kind === "block" && (
        <BlockPanel block={selection.block} timeZone={timeZone} onClose={onClose} />
      )}
      {selection?.kind === "session" && (
        <SessionPanel
          sessionId={selection.sessionId}
          clockInIso={selection.clockInIso}
          clockOutIso={selection.clockOutIso}
          timeZone={timeZone}
          onClose={onClose}
        />
      )}
    </dialog>
  );
}

function DialogHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <header className="flex items-center justify-between border-b border-subtle px-4 py-3">
      <h2 className="text-subheading font-semibold text-primary">{title}</h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="rounded text-tertiary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <Dismiss20Regular aria-hidden />
      </button>
    </header>
  );
}

function BlockPanel({
  block,
  timeZone,
  onClose,
}: {
  block: BlockVM;
  timeZone: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [start, setStart] = useState(toTimeInput(block.startedAtIso, timeZone));
  const [finish, setFinish] = useState(toTimeInput(block.endedAtIso, timeZone));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const startIso = combine(toDatePart(block.startedAtIso, timeZone), start, timeZone);
    const finishIso = combine(toDatePart(block.endedAtIso, timeZone), finish, timeZone);
    const res = await patchIntervalTimes(block.id, startIso, finishIso);
    setBusy(false);
    if (res.ok) {
      show("Task times updated.", "success");
      router.refresh();
      onClose();
    } else {
      setError(res.error?.message ?? "The change was rejected.");
      if (res.status === 409) router.refresh(); // state drifted; keep the message
    }
  }

  const label =
    block.task.kind === "GITHUB_ISSUE"
      ? `#${block.task.issueNumber} ${block.task.issueTitle ?? ""}`.trim()
      : (block.task.description ?? "Free-text task");

  return (
    <div>
      <DialogHeader title="Work interval" onClose={onClose} />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-caption text-tertiary">Task</span>
          {block.task.kind === "GITHUB_ISSUE" && block.task.issueUrl ? (
            <a
              href={block.task.issueUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {label}
              <Open16Regular aria-hidden />
            </a>
          ) : (
            <span className="text-primary">{label}</span>
          )}
        </div>

        {block.running ? (
          <StatusIndicator status="info" label="This task is still running — finish it first to edit its times." />
        ) : !block.editable ? (
          <StatusIndicator
            status="info"
            label="This interval spans midnight and can't be edited here."
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-caption text-tertiary">Start</span>
                <input type="time" className={INPUT} value={start} onChange={(e) => setStart(e.target.value)} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-caption text-tertiary">Finish</span>
                <input type="time" className={INPUT} value={finish} onChange={(e) => setFinish(e.target.value)} />
              </label>
            </div>
            <p className="text-caption text-tertiary">
              Times must fall within your clock-in/clock-out for the day. If they don&apos;t, edit the
              session (click its background band) to widen the window first.
            </p>
            {error && <StatusIndicator status="critical" label={error} />}
            <div className="flex items-center gap-2">
              <Button loading={busy} onClick={save}>
                Save times
              </Button>
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function SessionPanel({
  sessionId,
  clockInIso,
  clockOutIso,
  timeZone,
  onClose,
}: {
  sessionId: string;
  clockInIso: string;
  clockOutIso: string | null;
  timeZone: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const { show } = useToast();
  const outIsoRef = clockOutIso ?? clockInIso;
  const [clockIn, setClockIn] = useState(toTimeInput(clockInIso, timeZone));
  const [clockOut, setClockOut] = useState(toTimeInput(outIsoRef, timeZone));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const inIso = combine(toDatePart(clockInIso, timeZone), clockIn, timeZone);
    const outIso = combine(toDatePart(outIsoRef, timeZone), clockOut, timeZone);
    const res = await patchSessionTimes(sessionId, inIso, outIso);
    setBusy(false);
    if (res.ok) {
      show("Session times updated.", "success");
      router.refresh();
      onClose();
    } else {
      setError(res.error?.message ?? "The change was rejected.");
      if (res.status === 409) router.refresh();
    }
  }

  return (
    <div>
      <DialogHeader title="Session times" onClose={onClose} />
      <div className="flex flex-col gap-4 p-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-caption text-tertiary">Clock in</span>
            <input type="time" className={INPUT} value={clockIn} onChange={(e) => setClockIn(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-caption text-tertiary">Clock out</span>
            <input type="time" className={INPUT} value={clockOut} onChange={(e) => setClockOut(e.target.value)} />
          </label>
        </div>
        <p className="text-caption text-tertiary">
          The new window must still contain every task logged in this session.
        </p>
        {error && <StatusIndicator status="critical" label={error} />}
        <div className="flex items-center gap-2">
          <Button loading={busy} onClick={save}>
            Save times
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
