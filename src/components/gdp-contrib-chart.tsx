"use client";

import { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatQuarter } from "@/lib/gdp/parse";
import { availableRanges, type LongRangeId, longRangeStart } from "@/lib/stats/range";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle } from "./chart-parts";
import { CsvButton } from "./csv-button";

export type ContribRow = { ym: number; gdp: number | null } & Record<string, number | null>;

export const CONTRIB_PARTS = [
  { key: "consumption", label: "個人消費", color: "var(--s1)" },
  { key: "housing", label: "住宅", color: "var(--s5)" },
  { key: "capex", label: "設備投資", color: "var(--s3)" },
  { key: "inventories", label: "在庫（民間＋公的）", color: "var(--s4)" },
  { key: "public", label: "政府消費＋公共投資", color: "var(--s7)" },
  { key: "netExports", label: "純輸出（外需）", color: "var(--s2)" },
] as const;

const fmt = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`);

/** 実質GDP成長率（前期比）を、需要項目の寄与度の積み上げで見せる */
export function GdpContribChart({ rows }: { rows: ContribRow[] }) {
  const first = rows[0]?.ym ?? 0;
  const latest = rows[rows.length - 1]?.ym ?? 0;
  const ranges = availableRanges(first, latest);
  const [range, setRange] = useState<LongRangeId>("5y");
  const start = longRangeStart(latest, range);
  const shown = rows.filter((row) => row.ym >= start);
  const last = rows[rows.length - 1];
  return (
    <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-bold">実質GDP成長率（前期比）と需要項目の寄与度</h3>
        <div className="flex flex-wrap items-center gap-2">
          <RangeToggle value={range} onChange={setRange} options={ranges} />
          <CsvButton
            filename="gdp-contribution.csv"
            headers={["四半期", "実質GDP前期比(%)", ...CONTRIB_PARTS.map((p) => `${p.label}(%pt)`)]}
            rows={shown.map((row) => [formatQuarter(row.ym), row.gdp, ...CONTRIB_PARTS.map((p) => row[p.key])])}
          />
        </div>
      </div>
      <p className="mt-1 text-sm text-ink-2">
        黒い線が実質GDPの前期比、棒がそれぞれの需要項目がどれだけ押し上げた（上）・押し下げた（下）かです。棒の合計は四捨五入のため線と少しずれることがあります。
      </p>
      <div className="my-3 flex flex-wrap gap-x-4 gap-y-1">
        <LegendChip color="var(--text-primary)" label="実質GDP前期比" value={`${fmt(last?.gdp)}%`} />
        {CONTRIB_PARTS.map((p) => (
          <LegendChip key={p.key} color={p.color} label={p.label} value={fmt(last?.[p.key])} shape="square" />
        ))}
      </div>
      <ChartFrame className="h-72 sm:h-96">
        {({ width, height }) => (
          <ComposedChart width={width} height={height} data={shown} stackOffset="sign" margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="ym" tickFormatter={(ym: number) => `${String(Math.floor(ym / 100)).slice(2)}Q${(ym % 100) / 3}`}
              tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={20} />
            <YAxis tickFormatter={(v: number) => `${v}%`} tickLine={false} axisLine={false} width={44} />
            <ReferenceLine y={0} stroke="var(--axis)" />
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as ContribRow;
                return (
                  <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                    <p className="font-semibold">{formatQuarter(Number(label))}</p>
                    <p className="tabular font-semibold">実質GDP前期比 {fmt(row.gdp)}%</p>
                    {CONTRIB_PARTS.map((p) => (
                      <p key={p.key} className="tabular flex items-center gap-2">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
                        {p.label} {fmt(row[p.key])}
                      </p>
                    ))}
                  </div>
                );
              }}
            />
            {CONTRIB_PARTS.map((p) => (
              <Bar key={p.key} dataKey={p.key} stackId="c" fill={p.color} isAnimationActive={false} />
            ))}
            <Line dataKey="gdp" stroke="var(--text-primary)" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
          </ComposedChart>
        )}
      </ChartFrame>
    </div>
  );
}
