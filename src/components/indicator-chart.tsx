"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatMonth, formatMonthShort } from "@/lib/cpi/areas";
import { formatQuarter } from "@/lib/gdp/parse";
import { availableRanges, type LongRangeId, longRangeStart } from "@/lib/stats/range";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle } from "./chart-parts";
import { CsvButton } from "./csv-button";
import { DataTable } from "./trend-charts";

export type ChartSeries = {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
  /** 古い順 */
  points: { ym: number; value: number }[];
};

/**
 * 月次の指標を折れ線で見せる共通のグラフ（期間の切り替え・表・CSV つき）。
 * 単位は format で表示する。zero を指定すると縦軸を 0 から描く。
 */
export function IndicatorChart({
  title,
  description,
  series,
  unit,
  digits = 1,
  zero = false,
  reference,
  csvName,
  defaultRange = "10y",
  quarterly = false,
}: {
  title: string;
  description: React.ReactNode;
  series: ChartSeries[];
  unit: string;
  digits?: number;
  zero?: boolean;
  reference?: number;
  csvName: string;
  defaultRange?: LongRangeId;
  /** 四半期（ym は四半期の最後の月）として表示する */
  quarterly?: boolean;
}) {
  const label = quarterly ? formatQuarter : formatMonth;
  const tick = quarterly ? (ym: number) => `${String(Math.floor(ym / 100)).slice(2)}Q${(ym % 100) / 3}` : formatMonthShort;
  const all = series.flatMap((s) => s.points.map((p) => p.ym));
  const first = all.length ? Math.min(...all) : 0;
  const latest = all.length ? Math.max(...all) : 0;
  const ranges = availableRanges(first, latest);
  const [range, setRange] = useState<LongRangeId>(ranges.some((r) => r.id === defaultRange) ? defaultRange : "all");
  const start = longRangeStart(latest, range);
  const months = [...new Set(all)].filter((ym) => ym >= start).sort((a, b) => a - b);
  const lookup = series.map((s) => new Map(s.points.map((p) => [p.ym, p.value])));
  const rows = months.map((ym) => {
    const row: Record<string, number | null> = { ym };
    series.forEach((s, i) => (row[s.key] = lookup[i].get(ym) ?? null));
    return row;
  });
  const fmt = (value: number | null | undefined) =>
    value == null ? "—" : `${value.toLocaleString("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;
  const lastOf = (key: string) => {
    for (let i = rows.length - 1; i >= 0; i--) if (rows[i][key] != null) return rows[i][key];
    return null;
  };

  return (
    <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <RangeToggle value={range} onChange={setRange} options={ranges} />
          <CsvButton
            filename={`${csvName}.csv`}
            headers={[quarterly ? "四半期" : "年月", ...series.map((s) => `${s.label}(${unit})`)]}
            rows={rows.map((row) => [label(Number(row.ym)), ...series.map((s) => row[s.key])])}
          />
        </div>
      </div>
      <p className="mt-1 text-sm text-ink-2">{description}</p>
      <div className="my-3 flex flex-wrap gap-x-4 gap-y-1">
        {series.map((s) => (
          <LegendChip key={s.key} color={s.color} label={s.label} value={fmt(lastOf(s.key))} />
        ))}
      </div>
      <ChartFrame className="h-64 sm:h-80">
        {({ width, height }) => (
          <LineChart width={width} height={height} data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="ym" tickFormatter={tick} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={24} />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={52}
              domain={zero ? [0, "auto"] : ["auto", "auto"]}
              tickFormatter={(v: number) => v.toLocaleString("ja-JP")}
            />
            {reference != null && <ReferenceLine y={reference} stroke="var(--axis)" strokeDasharray="4 3" />}
            <Tooltip
              content={({ active, payload, label: tooltipLabel }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as Record<string, number | null>;
                return (
                  <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                    <p className="font-semibold">{label(Number(tooltipLabel))}</p>
                    {series.map((s) => (
                      <p key={s.key} className="tabular flex items-center gap-2">
                        <span className="inline-block h-0.5 w-3" style={{ background: s.color }} />
                        {s.label} {fmt(row[s.key])}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            {series.map((s) => (
              <Line key={s.key} dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? "4 3" : undefined}
                dot={false} isAnimationActive={false} connectNulls={false} />
            ))}
          </LineChart>
        )}
      </ChartFrame>
      <DataTable
        caption={title}
        headers={[quarterly ? "四半期" : "年月", ...series.map((s) => s.label)]}
        rows={[...rows].reverse().slice(0, 120).map((row) => [label(Number(row.ym)), ...series.map((s) => fmt(row[s.key]))])}
      />
    </div>
  );
}
