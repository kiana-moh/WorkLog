"use client";
// Client: recharts renders to the DOM. Horizontal bars per employee, regular
// and overtime stacked so overtime reads as overtime (the warning token). Bar
// length is integer minutes from the reporting service; labels use formatMinutes.
import {
  Bar,
  BarChart,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EmployeeHours } from "@/lib/services/report.service";
import { formatMinutes } from "../format";

const AXIS_TICK = { fill: "var(--text-tertiary)", fontSize: 12 };

interface TipProps {
  active?: boolean;
  payload?: { payload: EmployeeHours }[];
}

function HoursTooltip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const e = payload[0].payload;
  return (
    <div className="rounded border border-default bg-surface-raised px-2.5 py-1.5 text-caption shadow-flyout">
      <div className="font-semibold text-primary">{e.name}</div>
      <div className="tabular-nums text-secondary">Regular {formatMinutes(e.regularMinutes)}</div>
      <div className="tabular-nums text-status-warning">Overtime {formatMinutes(e.overtimeMinutes)}</div>
      <div className="tabular-nums text-tertiary">Total {formatMinutes(e.totalMinutes)}</div>
    </div>
  );
}

export function HoursPerEmployeeChart({ data }: { data: EmployeeHours[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 16, bottom: 4, left: 8 }}
      >
        <XAxis
          type="number"
          tickFormatter={(v: number) => formatMinutes(v)}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: "var(--border-default)" }}
        />
        <YAxis
          type="category"
          dataKey="name"
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={120}
        />
        <Tooltip cursor={{ fill: "var(--bg-surface-active)" }} content={<HoursTooltip />} />
        <Legend
          wrapperStyle={{ fontSize: 12, color: "var(--text-tertiary)" }}
          formatter={(value) => (value === "regularMinutes" ? "Regular" : "Overtime")}
        />
        <Bar dataKey="regularMinutes" stackId="h" fill="var(--accent)" maxBarSize={22} />
        <Bar
          dataKey="overtimeMinutes"
          stackId="h"
          fill="var(--status-warning)"
          radius={[0, 2, 2, 0]}
          maxBarSize={22}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
