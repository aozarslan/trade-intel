"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCount, formatMonth } from "@/lib/format";
import type { TrendPoint } from "@/lib/trade-data/types";

/**
 * Monthly shipment counts. Months inside the observed window with no records
 * are real zeros (the window is bounded by the first and last record), so a
 * bar chart is honest here; nothing is interpolated.
 */
export function TrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length === 0) {
    return (
      <p className="py-8 text-center text-xs text-ink-faint">
        No dated records available to build a trend.
      </p>
    );
  }

  const data = points.map((point) => ({
    period: point.period,
    label: formatMonth(point.period),
    shipments: point.shipmentCount,
  }));

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--color-border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "var(--color-ink-faint)" }}
            tickLine={false}
            axisLine={{ stroke: "var(--color-border)" }}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "var(--color-ink-faint)" }}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={44}
          />
          <Tooltip
            cursor={{ fill: "var(--color-surface-muted)" }}
            contentStyle={{
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: 6,
              fontSize: 12,
              color: "var(--color-ink)",
            }}
            formatter={(value) => [formatCount(typeof value === "number" ? value : null), "Shipments"]}
          />
          <Bar dataKey="shipments" fill="var(--color-accent)" radius={[2, 2, 0, 0]} maxBarSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
