"use client";

import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import type { MinWageView } from "@/lib/minwage/view";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle } from "./chart-parts";
import { CsvButton } from "./csv-button";

const yen = (value: number | null | undefined, digits = 0) =>
  value == null ? "—" : `${value.toLocaleString("ja-JP", { maximumFractionDigits: digits, minimumFractionDigits: digits })}円`;
const COLORS = ["var(--s1)", "var(--s3)", "var(--s4)"];

function Card({ title, description, actions, children }: {
  title: string; description: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-bold">{title}</h3>
        {actions}
      </div>
      <p className="mt-1 text-sm text-ink-2">{description}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

type Sort = "amount" | "code" | "rate";

export function MinWageCharts({ view }: { view: MinWageView }) {
  const [sort, setSort] = useState<Sort>("amount");
  const [selected, setSelected] = useState<string[]>(["13", "47"]);
  const ranked = useMemo(() => {
    const rows = [...view.prefectures];
    if (sort === "amount") rows.sort((a, b) => b.amount - a.amount || a.code.localeCompare(b.code));
    if (sort === "rate") rows.sort((a, b) => (b.rate ?? -Infinity) - (a.rate ?? -Infinity));
    return rows;
  }, [view.prefectures, sort]);
  const nationalLatest = view.national.find((n) => n.year === view.latestYear)?.value ?? null;

  const historyRows = view.years.map((year) => {
    const row: Record<string, number | null> = { year };
    row.national = view.national.find((n) => n.year === year)?.value ?? null;
    for (const code of selected) row[code] = view.history[code]?.find((h) => h.year === year)?.value ?? null;
    return row;
  });
  const nameOf = (code: string) => view.prefectures.find((p) => p.code === code)?.name ?? code;

  return (
    <section className="space-y-4">
      <Card
        title={`都道府県別の最低賃金（${view.latestYear}年度）`}
        description="時給です。棒は0円から描いています。点線は厚生労働省が公表する全国加重平均額です。"
        actions={
          <CsvButton
            filename={`minimum-wage-FY${view.latestYear}.csv`}
            headers={["都道府県コード", "都道府県", `${view.latestYear}年度(円)`, `${view.latestYear - 1}年度(円)`, "引き上げ額(円)", "引き上げ率(%)", "発効日"]}
            rows={view.prefectures.map((p) => [p.code, p.name, p.amount, p.previous, p.diff, p.rate, p.effective])}
          />
        }
      >
        <div className="mb-3">
          <RangeToggle<Sort>
            value={sort}
            onChange={setSort}
            options={[
              { id: "amount", label: "金額の高い順" },
              { id: "rate", label: "引き上げ率の高い順" },
              { id: "code", label: "北から" },
            ]}
          />
        </div>
        <ChartFrame className="h-[900px]">
          {({ width, height }) => (
            <BarChart layout="vertical" width={width} height={height} data={ranked} margin={{ top: 4, right: 56, bottom: 4, left: 4 }}>
              <CartesianGrid horizontal={false} stroke="var(--grid)" />
              <XAxis type="number" domain={[0, "dataMax"]}
                tickFormatter={(v: number) => `${v}`} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="name" width={68} tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 12 }} />
              {nationalLatest != null && <ReferenceLine x={nationalLatest} stroke="var(--text-primary)" strokeDasharray="4 3" />}
              <Tooltip
                cursor={{ fill: "var(--surface-2)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as MinWageView["prefectures"][number];
                  return (
                    <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                      <p className="font-semibold">{p.name}</p>
                      <p className="tabular">{yen(p.amount)}（前年度 {yen(p.previous)}）</p>
                      <p className="tabular text-ink-2">引き上げ {p.diff == null ? "—" : `+${p.diff}円`}（{p.rate == null ? "—" : `+${p.rate.toFixed(1)}%`}）</p>
                      {p.effective && <p className="text-ink-3">発効日 {p.effective}</p>}
                    </div>
                  );
                }}
              />
              <Bar dataKey="amount" fill="var(--s1)" radius={[0, 2, 2, 0]} isAnimationActive={false}
                label={{ position: "right", fontSize: 11, fill: "var(--text-secondary)" }} />
            </BarChart>
          )}
        </ChartFrame>
      </Card>

      <Card
        title="最低賃金の推移"
        description="全国加重平均（公表値）と、選んだ都道府県の時給の推移です。都道府県は3つまで選べます。"
      >
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {[0, 1, 2].map((slot) => (
            <select
              key={slot}
              aria-label={`比べる都道府県${slot + 1}`}
              className="rounded-lg border border-line bg-card px-2 py-1"
              value={selected[slot] ?? ""}
              onChange={(event) => {
                const next = [...selected];
                next[slot] = event.target.value;
                setSelected(next.filter(Boolean).filter((code, i, list) => list.indexOf(code) === i));
              }}
            >
              <option value="">（選ばない）</option>
              {view.prefectures.map((p) => (
                <option key={p.code} value={p.code}>{p.name}</option>
              ))}
            </select>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
          <LegendChip color="var(--text-primary)" label="全国加重平均" value={yen(nationalLatest)} />
          {selected.map((code, i) => (
            <LegendChip key={code} color={COLORS[i]} label={nameOf(code)}
              value={yen(view.history[code]?.find((h) => h.year === view.latestYear)?.value)} />
          ))}
        </div>
        <ChartFrame className="h-64 sm:h-80">
          {({ width, height }) => (
            <LineChart width={width} height={height} data={historyRows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="year" tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={16} />
              <YAxis tickLine={false} axisLine={false} width={48} domain={["dataMin - 20", "dataMax + 20"]}
                tickFormatter={(v: number) => `${Math.round(v)}`} />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as Record<string, number | null>;
                  return (
                    <div className="rounded-lg border border-line bg-card px-3 py-2 text-sm shadow">
                      <p className="font-semibold">{label}年度</p>
                      <p className="tabular">全国加重平均 {yen(row.national)}</p>
                      {selected.map((code) => (
                        <p key={code} className="tabular">{nameOf(code)} {yen(row[code])}</p>
                      ))}
                    </div>
                  );
                }}
              />
              <Line dataKey="national" stroke="var(--text-primary)" strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
              {selected.map((code, i) => (
                <Line key={code} dataKey={code} stroke={COLORS[i]} strokeWidth={2} dot={false} isAnimationActive={false} />
              ))}
            </LineChart>
          )}
        </ChartFrame>
      </Card>
    </section>
  );
}
