"use client";

import { useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { formatMonth, formatMonthShort } from "@/lib/cpi/areas";
import { formatSigned, type RangeId, RANGES } from "@/lib/cpi/chart-data";
import type { SeriesRow } from "@/lib/chingin/chart-data";
import { shiftYm } from "@/lib/stats/period";
import { HOURS_SECTIONS, MAIKIN_WORKERS, WAGE_SECTIONS } from "@/lib/stats/catalog";
import { ChartFrame } from "./chart-frame";
import { LegendChip, RangeToggle, TooltipBox } from "./chart-parts";
import { CsvButton } from "./csv-button";
import { DataTable } from "./trend-charts";

type WorkerKey = (typeof MAIKIN_WORKERS)[number]["key"];
type WageKey = (typeof WAGE_SECTIONS)[number]["key"];

export type ChinginChartData = {
  /** `${section}.${worker}` → 名目前年比・実質前年比・指数 */
  wages: Record<string, SeriesRow[]>;
  /** worker → 総実・所定内・所定外の前年比 */
  hours: Record<string, SeriesRow[]>;
};

const percentTick = (value: number) => `${value}%`;

function sliceRange<T extends { ym: number }>(rows: T[], range: RangeId): T[] {
  if (range === "all" || rows.length === 0) return rows;
  const months = range === "1y" ? 12 : 36;
  const start = shiftYm(rows[rows.length - 1].ym, -(months - 1));
  return rows.filter((row) => row.ym >= start);
}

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

const num = (value: number | null | boolean | undefined) => (typeof value === "number" ? value : null);

export function ChinginCharts({ data }: { data: ChinginChartData }) {
  const [section, setSection] = useState<WageKey>("total");
  const [worker, setWorker] = useState<WorkerKey>("all");
  const [range, setRange] = useState<RangeId>("all");
  const wageRows = sliceRange(data.wages[`${section}.${worker}`] ?? [], range);
  const hoursRows = sliceRange(data.hours[worker] ?? [], range);
  const latest = wageRows[wageRows.length - 1];
  const latestHours = hoursRows[hoursRows.length - 1];
  const sectionLabel = WAGE_SECTIONS.find((s) => s.key === section)?.label ?? "";
  const workerLabel = MAIKIN_WORKERS.find((w) => w.key === worker)?.label ?? "";
  const hasReal = wageRows.some((row) => row.real != null);
  const xAxis = (
    <XAxis dataKey="ym" tickFormatter={formatMonthShort} tickLine={false} axisLine={{ stroke: "var(--axis)" }}
      minTickGap={20} interval="preserveStartEnd" />
  );
  const statusNote = (row: SeriesRow | undefined) => (row?.preliminary ? "（速報）" : "");

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">賃金と労働時間の推移</h2>
          <p className="text-sm text-ink-2">1人あたり1か月の平均です（事業所規模5人以上）。</p>
        </div>
        <RangeToggle value={range} onChange={setRange} options={RANGES} />
      </div>
      <div className="flex flex-wrap gap-2">
        <RangeToggle value={section} onChange={setSection}
          options={WAGE_SECTIONS.map((s) => ({ id: s.key, label: s.label }))} />
        <RangeToggle value={worker} onChange={setWorker}
          options={MAIKIN_WORKERS.map((w) => ({ id: w.key, label: w.key === "general" ? "一般労働者" : w.label }))} />
      </div>

      <Card
        title={`${sectionLabel}の前年同月比（名目・実質）`}
        description={
          <>
            {workerLabel}。名目は受け取った金額の変化、実質は物価の上がり分を除いた「買える量」の変化です。
            {!hasReal && "所定内給与は実質の値が公表されていないため、名目だけを表示します。"}
          </>
        }
        actions={
          <CsvButton
            filename={`wage-${section}-${worker}.csv`}
            headers={["年月", "名目前年比(%)", "実質前年比(%)", "指数(2020年=100)", "速報"]}
            rows={wageRows.map((row) => [formatMonth(row.ym), num(row.nominal), num(row.real), num(row.index), row.preliminary ? "速報" : ""])}
          />
        }
      >
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
          <LegendChip color="var(--s2)" label="名目" value={formatSigned(num(latest?.nominal))} />
          {hasReal && <LegendChip color="var(--s1)" label="実質" value={formatSigned(num(latest?.real))} shape="square" />}
        </div>
        <ChartFrame className="h-64 sm:h-80">
          {({ width, height }) => (
            <ComposedChart width={width} height={height} data={wageRows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              {xAxis}
              <YAxis tickFormatter={percentTick} tickLine={false} axisLine={false} width={44} />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Tooltip
                cursor={{ fill: "var(--surface-2)" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as SeriesRow;
                  return (
                    <TooltipBox
                      ym={Number(label)}
                      rows={[
                        ...(hasReal ? [{ color: "var(--s1)", label: "実質", value: formatSigned(num(row.real)), strong: true }] : []),
                        { color: "var(--s2)", label: "名目", value: formatSigned(num(row.nominal)) },
                        { color: "transparent", label: "指数（2020年=100）", value: num(row.index)?.toFixed(1) ?? "—" },
                        ...(row.preliminary ? [{ color: "transparent", label: "区分", value: "速報値" }] : []),
                      ]}
                    />
                  );
                }}
              />
              {hasReal && <Bar dataKey="real" fill="var(--s1)" radius={[2, 2, 0, 0]} isAnimationActive={false} />}
              <Line dataKey="nominal" stroke="var(--s2)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
            </ComposedChart>
          )}
        </ChartFrame>
        <DataTable
          caption={`${sectionLabel}の前年同月比`}
          headers={["年月", "名目", "実質", "指数"]}
          rows={[...wageRows].reverse().map((row) => [
            `${formatMonth(row.ym)}${statusNote(row)}`,
            formatSigned(num(row.nominal)),
            formatSigned(num(row.real)),
            num(row.index)?.toFixed(1) ?? "—",
          ])}
        />
      </Card>

      <Card
        title="労働時間の前年同月比"
        description={`${workerLabel}。月ごとの出勤日数（祝日や曜日の並び）でも大きく動きます。`}
        actions={
          <CsvButton
            filename={`hours-${worker}.csv`}
            headers={["年月", ...HOURS_SECTIONS.map((s) => `${s.label}前年比(%)`), "速報"]}
            rows={hoursRows.map((row) => [formatMonth(row.ym), num(row.total), num(row.scheduled), num(row.overtime), row.preliminary ? "速報" : ""])}
          />
        }
      >
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
          <LegendChip color="var(--s1)" label="総実労働時間" value={formatSigned(num(latestHours?.total))} />
          <LegendChip color="var(--s3)" label="所定内" value={formatSigned(num(latestHours?.scheduled))} />
          <LegendChip color="var(--s2)" label="所定外（残業など）" value={formatSigned(num(latestHours?.overtime))} />
        </div>
        <ChartFrame className="h-64 sm:h-80">
          {({ width, height }) => (
            <LineChart width={width} height={height} data={hoursRows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              {xAxis}
              <YAxis tickFormatter={percentTick} tickLine={false} axisLine={false} width={44} />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as SeriesRow;
                  return (
                    <TooltipBox
                      ym={Number(label)}
                      rows={[
                        { color: "var(--s1)", label: "総実労働時間", value: formatSigned(num(row.total)), strong: true },
                        { color: "var(--s3)", label: "所定内", value: formatSigned(num(row.scheduled)) },
                        { color: "var(--s2)", label: "所定外", value: formatSigned(num(row.overtime)) },
                      ]}
                    />
                  );
                }}
              />
              <Line dataKey="total" stroke="var(--s1)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
              <Line dataKey="scheduled" stroke="var(--s3)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
              <Line dataKey="overtime" stroke="var(--s2)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
            </LineChart>
          )}
        </ChartFrame>
        <DataTable
          caption="労働時間の前年同月比"
          headers={["年月", "総実労働時間", "所定内", "所定外"]}
          rows={[...hoursRows].reverse().map((row) => [
            `${formatMonth(row.ym)}${statusNote(row)}`,
            formatSigned(num(row.total)),
            formatSigned(num(row.scheduled)),
            formatSigned(num(row.overtime)),
          ])}
        />
      </Card>
    </section>
  );
}
