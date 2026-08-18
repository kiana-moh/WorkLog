"use client";
// Client: recharts renders to the DOM, so the chart itself must be a client
// component. It only draws the data the server computed — bar heights use the
// integer `cents` from the reporting service; every label is the tested
// centsToDollars / formatMinutes. No figure is derived here.
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { centsToDollars } from "@/lib/money";
import type { DaySpend } from "@/lib/services/report.service";
import { formatMinutes, formatWorkDate, formatWorkDateShort } from "../format";

const AXIS_TICK = { fill: "var(--text-tertiary)", fontSize: 12 };

interface TipProps {
  active?: boolean;
  payload?: { payload: DaySpend }[];
}

function SpendTooltip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded border border-default bg-surface-raised px-2.5 py-1.5 text-caption shadow-flyout">
      <div className="font-semibold text-primary">{formatWorkDate(d.date)}</div>
      <div className="tabular-nums text-secondary">{d.display}</div>
      <div className="tabular-nums text-tertiary">
        {formatMinutes(d.minutes)} · {d.people} {d.people === 1 ? "person" : "people"} worked
      </div>
    </div>
  );
}

export function SpendPerDayChart({ data }: { data: DaySpend[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={formatWorkDateShort}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: "var(--border-default)" }}
          interval="preserveStartEnd"
          minTickGap={14}
        />
        <YAxis
          tickFormatter={(v: number) => centsToDollars(Math.round(v))}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={68}
        />
        <Tooltip cursor={{ fill: "var(--bg-surface-active)" }} content={<SpendTooltip />} />
        <Bar dataKey="cents" fill="var(--brand)" radius={[2, 2, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}
