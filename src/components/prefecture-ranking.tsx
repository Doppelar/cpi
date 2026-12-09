"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ChartFrame } from "./chart-frame";
import { RangeToggle } from "./chart-parts";
import { CsvButton } from "./csv-button";

export type PrefectureValue = { code: string; name: string; value: number; previous: number | null };

/** 47都道府県の値を棒で並べる（0 から描く）。national は全国の値（点線） */
export function PrefectureRanking({
  title,
  description,
  rows,
  unit,
  digits,
  national,
  previousLabel,
  csvName,
}: {
  title: string;
  description: React.ReactNode;
  rows: PrefectureValue[];
  unit: string;
  digits: number;
  national: number | null;
  previousLabel: string;
  csvName: string;
}) {
  const [sort, setSort] = useState<"value" | "code">("value");
  const sorted = useMemo(
    () => [...rows].sort((a, b) => (sort === "value" ? b.value - a.value || a.code.localeCompare(b.code) : a.code.localeCompare(b.code))),
    [rows, sort]
  );
  const fmt = (v: number | null) => (v == null ? "—" : `${v.toFixed(digits)}${unit}`);
  return (
    <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <RangeToggle value={sort} onChange={setSort} options={[{ id: "value", label: "高い順" }, { id: "code", label: "北から" }]} />
          <CsvButton
            filename={`${csvName}.csv`}
            headers={["都道府県コード", "都道府県", `値(${unit})`, `${previousLabel}(${unit})`]}
            rows={rows.map((r) => [r.code, r.name, r.value, r.previous])}
          />
        </div>
      </div>
      <p className="mt-1 text-sm text-ink-2">{description}</p>
      <ChartFrame className="mt-3 h-[900px]">
        {({ width, height }) => (
          <BarChart layout="vertical" width={width} height={height} data={sorted} margin={{ top: 4, right: 48, bottom: 4, left: 4 }}>
            <CartesianGrid horizontal={false} stroke="var(--grid)" />
            <XAxis type="number" domain={[0, "dataMax"]} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" width={68} tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 12 }} />
            {national != null && <ReferenceLine x={national} stroke="var(--text-primary)" strokeDasharray="4 3" />}
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as PrefectureValue;
                return (
                  <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                    <p className="font-semibold">{p.name}</p>
                    <p className="tabular">{fmt(p.value)}</p>
                    <p className="tabular text-ink-2">{previousLabel} {fmt(p.previous)}</p>
                  </div>
                );
              }}
            />
            <Bar dataKey="value" fill="var(--s1)" radius={[0, 2, 2, 0]} isAnimationActive={false}
              label={{ position: "right", fontSize: 11, fill: "var(--text-secondary)", formatter: (v: unknown) => Number(v).toFixed(digits) }} />
          </BarChart>
        )}
      </ChartFrame>
    </div>
  );
}
