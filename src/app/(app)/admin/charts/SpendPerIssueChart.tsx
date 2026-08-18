"use client";
// Client: recharts renders to the DOM. Horizontal bars, top issues by cost with
// the "Other" and "Untracked (free-text)" aggregates included so the bars
// reconcile to total payable. Bar length is the integer `cents`; the axis and
// tooltip use the tested centsToDollars.
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { centsToDollars } from "@/lib/money";
import type { IssueSpendBar } from "@/lib/services/report.service";

const AXIS_TICK = { fill: "var(--text-tertiary)", fontSize: 12 };

// A specific issue reads as brand (money/spend); the two remainder bars are
// muted so they are visually distinct from real issues without competing.
const COLOR: Record<IssueSpendBar["kind"], string> = {
  issue: "var(--brand)",
  other: "var(--text-tertiary)",
  untracked: "var(--text-tertiary)",
};

interface TipProps {
  active?: boolean;
  payload?: { payload: IssueSpendBar }[];
}

function IssueTooltip({ active, payload }: TipProps) {
  if (!active || !payload?.length) return null;
  const b = payload[0].payload;
  return (
    <div className="max-w-[260px] rounded border border-default bg-surface-raised px-2.5 py-1.5 text-caption shadow-flyout">
      <div className="font-semibold text-primary">{b.label}</div>
      <div className="tabular-nums text-secondary">{b.display}</div>
    </div>
  );
}

export function SpendPerIssueChart({ data }: { data: IssueSpendBar[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 16, bottom: 4, left: 8 }}
      >
        <XAxis
          type="number"
          tickFormatter={(v: number) => centsToDollars(Math.round(v))}
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={{ stroke: "var(--border-default)" }}
        />
        <YAxis
          type="category"
          dataKey="label"
          tick={AXIS_TICK}
          tickLine={false}
          axisLine={false}
          width={190}
        />
        <Tooltip cursor={{ fill: "var(--bg-surface-active)" }} content={<IssueTooltip />} />
        <Bar dataKey="cents" radius={[0, 2, 2, 0]} maxBarSize={22}>
          {data.map((b) => (
            <Cell key={b.key} fill={COLOR[b.kind]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
